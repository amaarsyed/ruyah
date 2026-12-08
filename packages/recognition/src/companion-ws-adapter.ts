import {
  COMPANION_PROTOCOL_VERSION,
  parseCompanionMessage,
  type CompanionWsMessage,
  type RuntimeEvent,
} from "@ruyah/protocol";
import type { RecognitionAdapter } from "./adapter.js";

export interface CompanionWsAdapterOptions {
  readonly url: string;
  readonly clientId?: string;
  readonly initialBackoffMs?: number;
  readonly maxBackoffMs?: number;
  readonly heartbeatIntervalMs?: number;
  /** Optional custom WebSocket constructor (useful for Node/Vitest tests) */
  readonly WebSocketImpl?: typeof WebSocket;
}

/**
 * Reconnectable WebSocket adapter receiving lightweight structured RuntimeEvents
 * from the local laptop companion process (`apps/companion`).
 */
export class CompanionWsAdapter implements RecognitionAdapter {
  readonly mode = "companion-ws" as const;
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<(event: RuntimeEvent) => void>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private backoffMs: number;
  private lastSequence = 0;
  private localSeq = 0;
  private readonly clientId: string;

  constructor(private readonly options: CompanionWsAdapterOptions) {
    this.backoffMs = options.initialBackoffMs ?? 500;
    this.clientId = options.clientId ?? `ruyah-client-${Math.random().toString(36).slice(2, 8)}`;
  }

  private emit(event: RuntimeEvent): void {
    if (event.sequence > this.lastSequence) {
      this.lastSequence = event.sequence;
    }
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private send(msg: CompanionWsMessage): void {
    if (this.socket && this.socket.readyState === 1) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  async initialize(): Promise<void> {
    this.disposed = false;
    await this.connect();
  }

  private connect(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const WsCtor = this.options.WebSocketImpl ?? globalThis.WebSocket;
      if (!WsCtor) {
        return reject(new Error("WebSocket implementation unavailable"));
      }
      const ws = new WsCtor(this.options.url);
      this.socket = ws;
      let settled = false;

      ws.onopen = () => {
        this.backoffMs = this.options.initialBackoffMs ?? 500;
        this.send({
          protocolVersion: COMPANION_PROTOCOL_VERSION,
          type: "hello",
          clientId: this.clientId,
          lastSequence: this.lastSequence,
        });
        this.startHeartbeat();
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (ev: MessageEvent) => {
        const text = typeof ev.data === "string" ? ev.data : String(ev.data);
        const msg = parseCompanionMessage(text);
        if (!msg) return;
        if (msg.type === "capabilities") {
          this.emit({
            type: "ModelInitialized",
            sequence: ++this.localSeq,
            timestampMs: Date.now(),
            modelVersion: msg.modelVersion,
            referenceVersion: "ref-v3",
            tier: msg.tier,
            executionProvider: `companion:${msg.executionProvider}`,
            initDurationMs: 0,
          });
        } else if (msg.type === "event") {
          this.emit(msg.event);
        }
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        if (!this.disposed) {
          this.emit({
            type: "TrackingLost",
            sequence: ++this.localSeq,
            timestampMs: Date.now(),
            reason: "transport_disconnected",
          });
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error(`Failed to connect to companion server at ${this.options.url}`));
        }
      };
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    const interval = this.options.heartbeatIntervalMs ?? 5_000;
    this.heartbeatTimer = setInterval(() => {
      this.send({
        protocolVersion: COMPANION_PROTOCOL_VERSION,
        type: "heartbeat",
        sentAtMs: Date.now(),
      });
    }, interval);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.options.maxBackoffMs ?? 8_000, this.backoffMs * 2);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect().catch(() => {
        this.scheduleReconnect();
      });
    }, delay);
  }

  async startSession(): Promise<void> {
    this.send({
      protocolVersion: COMPANION_PROTOCOL_VERSION,
      type: "session_control",
      action: "start",
    });
  }

  pushAudio(): void {
    // Companion server runs microphone capture and inference locally on the laptop.
  }

  pause(): void {
    this.send({
      protocolVersion: COMPANION_PROTOCOL_VERSION,
      type: "session_control",
      action: "pause",
    });
  }

  resume(): void {
    this.send({
      protocolVersion: COMPANION_PROTOCOL_VERSION,
      type: "session_control",
      action: "resume",
    });
  }

  async stopSession(): Promise<void> {
    this.send({
      protocolVersion: COMPANION_PROTOCOL_VERSION,
      type: "session_control",
      action: "stop",
    });
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
