import type { RuntimeEvent } from "@ruyah/protocol";

export type RecognitionAdapterMode =
  | "web-worker"
  | "companion-ws"
  | "recorded-playback"
  | "synthetic";

export interface RecognitionLoadProgress {
  readonly stage: string;
  readonly fraction: number;
  readonly loadedBytes: number;
  readonly totalBytes: number;
  readonly fromCache: boolean;
}

export interface RecognitionAdapter {
  readonly mode: RecognitionAdapterMode;
  initialize(onProgress?: (progress: RecognitionLoadProgress) => void): Promise<void>;
  startSession(): Promise<void>;
  pushAudio(samples: Float32Array, sampleRate: number, capturedAtMs?: number): void;
  pause(): void;
  resume(): void;
  stopSession(): Promise<void>;
  dispose(): Promise<void>;
  subscribe(listener: (event: RuntimeEvent) => void): () => void;
}
