import type { RuntimeEvent } from "@ruyah/protocol";
import type { RecognitionAdapter } from "./adapter.js";

export interface RecordedSessionTrace {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Optional same-origin recitation MP3 synchronized with event timestamps (e.g. QUL segments) */
  readonly audioUrl?: string;
  readonly reciterName?: string;
  readonly events: readonly RuntimeEvent[];
}

/**
 * Deterministic recorded-event playback adapter.
 * Allows UI, XR, and evaluation development without a live microphone,
 * including real-time playback, variable speed, pause, and single-event stepping.
 */
export class RecordedPlaybackAdapter implements RecognitionAdapter {
  readonly mode = "recorded-playback" as const;
  private readonly listeners = new Set<(event: RuntimeEvent) => void>();
  private cursor = 0;
  private playing = false;
  private speed = 1.0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private trace: RecordedSessionTrace;

  constructor(trace: RecordedSessionTrace) {
    this.trace = trace;
  }

  get currentCursor(): number {
    return this.cursor;
  }

  get totalEvents(): number {
    return this.trace.events.length;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  loadTrace(trace: RecordedSessionTrace): void {
    this.clearTimer();
    this.playing = false;
    this.cursor = 0;
    this.trace = trace;
  }

  setSpeed(multiplier: number): void {
    this.speed = Math.max(0.1, Math.min(20, multiplier));
  }

  private emit(event: RuntimeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  async initialize(): Promise<void> {
    this.cursor = 0;
    const first = this.trace.events[0];
    if (first?.type === "ModelInitialized") {
      this.cursor = 1;
      this.emit(first);
    } else {
      this.emit({
        type: "ModelInitialized",
        sequence: 0,
        timestampMs: 0,
        modelVersion: "recorded-playback",
        referenceVersion: "ref-v3",
        tier: "lite",
        executionProvider: "recorded-playback",
        initDurationMs: 0,
        fromCache: true,
      });
    }
  }

  async startSession(): Promise<void> {
    this.playing = true;
    this.scheduleNext();
  }

  /** Synchronously emits the next single event (for developer inspector stepping & tests). */
  step(): RuntimeEvent | null {
    const event = this.trace.events[this.cursor];
    if (!event) {
      this.playing = false;
      return null;
    }
    this.cursor++;
    this.emit(event);
    return event;
  }

  /** Synchronously replays all remaining events deterministically (ideal for evaluation runs). */
  runAllSync(): number {
    this.clearTimer();
    this.playing = false;
    let count = 0;
    while (this.cursor < this.trace.events.length) {
      this.step();
      count++;
    }
    return count;
  }

  seek(index: number): void {
    this.clearTimer();
    this.cursor = Math.max(0, Math.min(this.trace.events.length, Math.trunc(index)));
  }

  private scheduleNext(): void {
    this.clearTimer();
    if (!this.playing) return;
    const next = this.trace.events[this.cursor];
    if (!next) {
      this.playing = false;
      return;
    }
    const prev = this.cursor > 0 ? this.trace.events[this.cursor - 1] : undefined;
    const rawDelta = prev ? Math.max(0, next.timestampMs - prev.timestampMs) : 50;
    const delayMs = Math.round(rawDelta / this.speed);
    this.timer = setTimeout(() => {
      this.step();
      if (this.playing) this.scheduleNext();
    }, delayMs);
  }

  pushAudio(): void {
    // Recorded playback ignores live audio frames.
  }

  pause(): void {
    this.playing = false;
    this.clearTimer();
    this.emit({
      type: "SessionPaused",
      sequence: this.cursor + 10_000,
      timestampMs: Date.now(),
      reason: "user_paused",
    });
  }

  resume(): void {
    if (this.playing) return;
    this.playing = true;
    this.emit({
      type: "SessionResumed",
      sequence: this.cursor + 10_001,
      timestampMs: Date.now(),
    });
    this.scheduleNext();
  }

  async stopSession(): Promise<void> {
    this.playing = false;
    this.clearTimer();
  }

  async dispose(): Promise<void> {
    this.playing = false;
    this.clearTimer();
    this.listeners.clear();
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
