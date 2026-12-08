import type { RuntimeEvent } from "@ruyah/protocol";

export interface LatencyPercentiles {
  readonly count: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
}

export interface TelemetrySnapshot {
  readonly executionProvider: string | null;
  readonly modelVersion: string | null;
  readonly modelInitDurationMs: number | null;
  readonly audioQueueDepth: number;
  readonly droppedAudioFrames: number;
  readonly totalEvents: number;
  readonly inferenceLatency: LatencyPercentiles;
  readonly processingLatency: LatencyPercentiles;
  readonly xrFrameTimeP95Ms: number;
  readonly xrEstimatedFps: number;
  readonly xrDroppedFrames: number;
  readonly heapUsedMb: number | null;
}

export function computePercentiles(samples: readonly number[]): LatencyPercentiles {
  if (samples.length === 0) {
    return { count: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const pick = (p: number) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number((sorted[idx] ?? 0).toFixed(3));
  };
  return {
    count: sorted.length,
    p50Ms: pick(50),
    p95Ms: pick(95),
    p99Ms: pick(99),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(3)),
  };
}

class BoundedNumberRing {
  private readonly items: number[] = [];
  constructor(private readonly capacity: number) {}
  push(value: number): void {
    if (!Number.isFinite(value) || value < 0) return;
    if (this.items.length >= this.capacity) {
      this.items.shift();
    }
    this.items.push(value);
  }
  values(): readonly number[] {
    return this.items;
  }
  clear(): void {
    this.items.length = 0;
  }
}

export class TelemetryCollector {
  private readonly inferenceSamples = new BoundedNumberRing(512);
  private readonly processingSamples = new BoundedNumberRing(512);
  private readonly frameDeltaSamples = new BoundedNumberRing(240);
  private readonly recordedEvents: RuntimeEvent[] = [];
  private readonly maxRecordedEvents: number;

  private executionProvider: string | null = null;
  private modelVersion: string | null = null;
  private modelInitDurationMs: number | null = null;
  private audioQueueDepth = 0;
  private droppedAudioFrames = 0;
  private totalEvents = 0;
  private xrDroppedFrames = 0;

  constructor(maxRecordedEvents = 500) {
    this.maxRecordedEvents = maxRecordedEvents;
  }

  recordEvent(event: RuntimeEvent, processingDurationMs?: number): void {
    this.totalEvents++;
    if (this.recordedEvents.length >= this.maxRecordedEvents) {
      this.recordedEvents.shift();
    }
    this.recordedEvents.push(event);

    if (processingDurationMs !== undefined) {
      this.processingSamples.push(processingDurationMs);
    }

    if (event.type === "ModelInitialized") {
      this.executionProvider = event.executionProvider;
      this.modelVersion = event.modelVersion;
      this.modelInitDurationMs = event.initDurationMs;
    } else if (event.type === "AudioFrameReceived") {
      this.audioQueueDepth = event.queueDepth;
      this.droppedAudioFrames = event.droppedFrames;
    } else if (event.type === "PositionObserved" && event.inferenceDurationMs !== undefined) {
      this.inferenceSamples.push(event.inferenceDurationMs);
    }
  }

  /**
   * Records a rendered WebXR / R3F frame delta in milliseconds.
   * Frames slower than `dropThresholdMs` (default 18 ms ≈ 55 fps floor for 72 Hz Quest) are counted as dropped.
   */
  recordXrFrame(deltaMs: number, dropThresholdMs = 18): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    this.frameDeltaSamples.push(deltaMs);
    if (deltaMs > dropThresholdMs) {
      this.xrDroppedFrames++;
    }
  }

  getSnapshot(): TelemetrySnapshot {
    const frames = this.frameDeltaSamples.values();
    const frameStats = computePercentiles(frames);
    const avgFrameMs =
      frames.length > 0 ? frames.reduce((acc, v) => acc + v, 0) / frames.length : 0;

    let heapUsedMb: number | null = null;
    if (typeof process !== "undefined" && typeof process.memoryUsage === "function") {
      heapUsedMb = Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2));
    } else if (
      typeof performance !== "undefined" &&
      "memory" in performance &&
      typeof (performance as { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize ===
        "number"
    ) {
      const bytes = (performance as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize;
      heapUsedMb = Number((bytes / (1024 * 1024)).toFixed(2));
    }

    return {
      executionProvider: this.executionProvider,
      modelVersion: this.modelVersion,
      modelInitDurationMs: this.modelInitDurationMs,
      audioQueueDepth: this.audioQueueDepth,
      droppedAudioFrames: this.droppedAudioFrames,
      totalEvents: this.totalEvents,
      inferenceLatency: computePercentiles(this.inferenceSamples.values()),
      processingLatency: computePercentiles(this.processingSamples.values()),
      xrFrameTimeP95Ms: frameStats.p95Ms,
      xrEstimatedFps: avgFrameMs > 0 ? Math.round(1000 / avgFrameMs) : 0,
      xrDroppedFrames: this.xrDroppedFrames,
      heapUsedMb,
    };
  }

  exportTraceJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        snapshot: this.getSnapshot(),
        events: this.recordedEvents,
      },
      null,
      2,
    );
  }

  reset(): void {
    this.inferenceSamples.clear();
    this.processingSamples.clear();
    this.frameDeltaSamples.clear();
    this.recordedEvents.length = 0;
    this.audioQueueDepth = 0;
    this.droppedAudioFrames = 0;
    this.totalEvents = 0;
    this.xrDroppedFrames = 0;
  }
}
