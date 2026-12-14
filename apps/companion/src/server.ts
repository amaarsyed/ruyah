import {
  COMPANION_PROTOCOL_VERSION,
  parseCompanionMessage,
  type CompanionWsMessage,
  type RuntimeEvent,
} from "@ruyah/protocol";
import { normalizeTilawaEvent } from "@ruyah/recognition";
import type { Tilawa, TilawaSession } from "@tilawa/core";
import { createTilawa } from "@tilawa/core/node";
import { WebSocketServer, type WebSocket } from "ws";

export interface CompanionServerOptions {
  readonly port?: number;
  readonly host?: string;
  readonly tier?: "lite" | "full" | "auto";
  readonly cacheDir?: string;
  readonly maxReplayBuffer?: number;
}

/**
 * Local laptop companion process running @tilawa/core/node (`onnxruntime-node`)
 * and broadcasting lightweight structured RuntimeEvents over a reconnectable,
 * versioned WebSocket protocol (v1.0.0) to headsets (e.g., Meta Quest).
 */
export class CompanionServer {
  private wss: WebSocketServer | null = null;
  private tilawa: Tilawa | null = null;
  private session: TilawaSession | null = null;
  private readonly replayBuffer: RuntimeEvent[] = [];
  private readonly maxReplayBuffer: number;
  private sequence = 0;
  private modelVersion = "companion-uninitialized";
  private tier: "lite" | "full" | "unknown" = "lite";
  private executionProvider = "onnxruntime-node";

  constructor(private readonly options: CompanionServerOptions = {}) {
    this.maxReplayBuffer = options.maxReplayBuffer ?? 256;
  }

  get address(): { host: string; port: number } | null {
    const addr = this.wss?.address();
    if (!addr || typeof addr === "string") return null;
    return { host: addr.address, port: addr.port };
  }

  get clientCount(): number {
    return this.wss?.clients.size ?? 0;
  }

  async initializeTilawa(): Promise<void> {
    const t0 = Date.now();
    this.tilawa = await createTilawa({
      tier: this.options.tier ?? "lite",
      models: "v3",
      telemetry: false,
      ...(this.options.cacheDir ? { cacheDir: this.options.cacheDir } : {}),
    });
    const caps = this.tilawa.capabilities;
    this.modelVersion = caps.modelVersion;
    this.tier = caps.tier === "lite" || caps.tier === "full" ? caps.tier : "unknown";
    this.executionProvider = caps.backend ?? "onnxruntime-node";

    const initEvent = normalizeTilawaEvent(caps, {
      nextSequence: () => ++this.sequence,
      nowMs: () => Date.now(),
      initDurationMs: Date.now() - t0,
    });
    if (initEvent) {
      this.broadcastEvent(initEvent);
    }
  }

  startRecitationSession(): void {
    if (!this.tilawa) return;
    if (this.session) {
      this.session.dispose();
    }
    this.session = this.tilawa.startFreeRecitation();
  }

  async pushPcm16k(samples: Float32Array, sampleRate = 16_000): Promise<RuntimeEvent[]> {
    if (!this.session) {
      this.startRecitationSession();
    }
    if (!this.session) return [];
    const t0 = performance.now();
    const rawEvents = await this.session.pushAudio(samples, sampleRate);
    const inferMs = performance.now() - t0;
    const emitted: RuntimeEvent[] = [];
    for (const raw of rawEvents) {
      const normalized = normalizeTilawaEvent(raw, {
        nextSequence: () => ++this.sequence,
        nowMs: () => Date.now(),
        inferenceDurationMs: inferMs,
      });
      if (normalized) {
        this.broadcastEvent(normalized);
        emitted.push(normalized);
      }
    }
    return emitted;
  }

  broadcastEvent(event: RuntimeEvent): void {
    if (this.replayBuffer.length >= this.maxReplayBuffer) {
      this.replayBuffer.shift();
    }
    this.replayBuffer.push(event);
    const msg: CompanionWsMessage = {
      protocolVersion: COMPANION_PROTOCOL_VERSION,
      type: "event",
      event,
    };
    this.broadcastRaw(msg);
  }

  private broadcastRaw(msg: CompanionWsMessage): void {
    if (!this.wss) return;
    const payload = JSON.stringify(msg);
    for (const client of this.wss.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  private sendTo(ws: WebSocket, msg: CompanionWsMessage): void {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }

  async start(): Promise<{ host: string; port: number }> {
    const port = this.options.port ?? 8787;
    const host = this.options.host ?? "0.0.0.0";

    await new Promise<void>((resolve, reject) => {
      const wss = new WebSocketServer({ port, host });
      this.wss = wss;

      wss.once("listening", () => resolve());
      wss.once("error", (err) => reject(err));

      wss.on("connection", (ws) => {
        this.sendTo(ws, {
          protocolVersion: COMPANION_PROTOCOL_VERSION,
          type: "capabilities",
          serverVersion: "0.1.0",
          modelVersion: this.modelVersion,
          tier: this.tier,
          executionProvider: this.executionProvider,
        });

        ws.on("message", (data) => {
          const msg = parseCompanionMessage(data.toString());
          if (!msg) return;

          if (msg.type === "hello") {
            const since = msg.lastSequence ?? 0;
            for (const buffered of this.replayBuffer) {
              if (buffered.sequence > since) {
                this.sendTo(ws, {
                  protocolVersion: COMPANION_PROTOCOL_VERSION,
                  type: "event",
                  event: buffered,
                });
              }
            }
          } else if (msg.type === "heartbeat") {
            this.sendTo(ws, {
              protocolVersion: COMPANION_PROTOCOL_VERSION,
              type: "pong",
              echoSentAtMs: msg.sentAtMs,
              serverAtMs: Date.now(),
            });
          } else if (msg.type === "session_control") {
            if (msg.action === "start") {
              this.startRecitationSession();
            } else if (msg.action === "stop" && this.session) {
              void this.session.end().catch(() => {});
              this.session.dispose();
              this.session = null;
            }
          }
        });
      });
    });

    return this.address ?? { host, port };
  }

  async stop(): Promise<void> {
    if (this.session) {
      await this.session.end().catch(() => {});
      this.session.dispose();
      this.session = null;
    }
    if (this.tilawa) {
      await this.tilawa.dispose().catch(() => {});
      this.tilawa = null;
    }
    if (this.wss) {
      const server = this.wss;
      this.wss = null;
      await new Promise<void>((resolve) => {
        for (const client of server.clients) client.close();
        server.close(() => resolve());
      });
    }
  }
}
