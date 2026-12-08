import type { RuntimeEvent } from "@ruyah/protocol";
import type { RecognitionAdapter } from "./adapter.js";

/**
 * Programmatic fixture adapter for deterministic unit & stress testing.
 */
export class SyntheticFixtureAdapter implements RecognitionAdapter {
  readonly mode = "synthetic" as const;
  private readonly listeners = new Set<(event: RuntimeEvent) => void>();
  private seq = 0;

  async initialize(): Promise<void> {
    this.emit({
      type: "ModelInitialized",
      sequence: ++this.seq,
      timestampMs: 0,
      modelVersion: "synthetic-fixture",
      referenceVersion: "ref-v3",
      tier: "lite",
      executionProvider: "synthetic",
      initDurationMs: 1,
    });
  }

  async startSession(): Promise<void> {}
  pushAudio(): void {}
  pause(): void {
    this.emit({ type: "SessionPaused", sequence: ++this.seq, timestampMs: Date.now() });
  }
  resume(): void {
    this.emit({ type: "SessionResumed", sequence: ++this.seq, timestampMs: Date.now() });
  }
  async stopSession(): Promise<void> {}
  async dispose(): Promise<void> {
    this.listeners.clear();
  }

  emit(event: RuntimeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
