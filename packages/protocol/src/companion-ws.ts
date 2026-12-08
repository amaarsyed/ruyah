import type { RuntimeEvent } from "./events.js";

export const COMPANION_PROTOCOL_VERSION = "1.0.0" as const;

export interface CompanionHelloMessage {
  readonly protocolVersion: typeof COMPANION_PROTOCOL_VERSION;
  readonly type: "hello";
  readonly clientId: string;
  readonly lastSequence?: number;
}

export interface CompanionCapabilitiesMessage {
  readonly protocolVersion: typeof COMPANION_PROTOCOL_VERSION;
  readonly type: "capabilities";
  readonly serverVersion: string;
  readonly modelVersion: string;
  readonly tier: "lite" | "full" | "unknown";
  readonly executionProvider: string;
}

export interface CompanionEventMessage {
  readonly protocolVersion: typeof COMPANION_PROTOCOL_VERSION;
  readonly type: "event";
  readonly event: RuntimeEvent;
}

export interface CompanionHeartbeatMessage {
  readonly protocolVersion: typeof COMPANION_PROTOCOL_VERSION;
  readonly type: "heartbeat";
  readonly sentAtMs: number;
}

export interface CompanionPongMessage {
  readonly protocolVersion: typeof COMPANION_PROTOCOL_VERSION;
  readonly type: "pong";
  readonly echoSentAtMs: number;
  readonly serverAtMs: number;
}

export interface CompanionSessionControlMessage {
  readonly protocolVersion: typeof COMPANION_PROTOCOL_VERSION;
  readonly type: "session_control";
  readonly action: "start" | "pause" | "resume" | "stop";
}

export type CompanionWsMessage =
  | CompanionHelloMessage
  | CompanionCapabilitiesMessage
  | CompanionEventMessage
  | CompanionHeartbeatMessage
  | CompanionPongMessage
  | CompanionSessionControlMessage;

export function parseCompanionMessage(raw: string): CompanionWsMessage | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const msg = parsed as Record<string, unknown>;
    if (msg.protocolVersion !== COMPANION_PROTOCOL_VERSION) return null;
    if (typeof msg.type !== "string") return null;
    switch (msg.type) {
      case "hello":
      case "capabilities":
      case "event":
      case "heartbeat":
      case "pong":
      case "session_control":
        return msg as unknown as CompanionWsMessage;
      default:
        return null;
    }
  } catch {
    return null;
  }
}
