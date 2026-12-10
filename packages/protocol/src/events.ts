import type { RecitationPosition, TrackerObservationState } from "./position.js";

export interface BaseRuntimeEvent {
  readonly sequence: number;
  readonly timestampMs: number;
}

export interface ModelInitialized extends BaseRuntimeEvent {
  readonly type: "ModelInitialized";
  readonly modelVersion: string;
  readonly modelRelease?: string;
  readonly modelSha256?: string;
  readonly referenceVersion: string;
  readonly tier: "lite" | "full" | "unknown";
  readonly executionProvider: string;
  readonly initDurationMs: number;
  readonly fromCache?: boolean;
}

export interface AudioFrameReceived extends BaseRuntimeEvent {
  readonly type: "AudioFrameReceived";
  readonly sampleRate: number;
  readonly sampleCount: number;
  readonly rmsDbfs: number;
  readonly queueDepth: number;
  readonly droppedFrames: number;
}

export interface PositionObserved extends BaseRuntimeEvent {
  readonly type: "PositionObserved";
  readonly position: RecitationPosition;
  readonly trackerState: TrackerObservationState;
  readonly inferenceDurationMs?: number;
  readonly prefix?: "basmala";
}

export interface PositionConfirmed extends BaseRuntimeEvent {
  readonly type: "PositionConfirmed";
  readonly position: RecitationPosition;
  readonly reason: "initial_lock" | "sequential" | "repeat" | "jump_confirmed" | "recovery";
}

export interface TrackingLost extends BaseRuntimeEvent {
  readonly type: "TrackingLost";
  readonly reason:
    | "recognizer_lost"
    | "silence_timeout"
    | "mic_interrupted"
    | "transport_disconnected"
    | "worker_restarting";
}

export interface VerseChanged extends BaseRuntimeEvent {
  readonly type: "VerseChanged";
  readonly previous: RecitationPosition | null;
  readonly current: RecitationPosition;
}

export interface WordAdvanced extends BaseRuntimeEvent {
  readonly type: "WordAdvanced";
  readonly position: RecitationPosition;
}

export interface SessionPaused extends BaseRuntimeEvent {
  readonly type: "SessionPaused";
  readonly reason?: string;
}

export interface SessionResumed extends BaseRuntimeEvent {
  readonly type: "SessionResumed";
}

export interface RuntimeError extends BaseRuntimeEvent {
  readonly type: "RuntimeError";
  readonly code: string;
  readonly message: string;
  readonly recoverable: boolean;
}

export type RuntimeEvent =
  | ModelInitialized
  | AudioFrameReceived
  | PositionObserved
  | PositionConfirmed
  | TrackingLost
  | VerseChanged
  | WordAdvanced
  | SessionPaused
  | SessionResumed
  | RuntimeError;
