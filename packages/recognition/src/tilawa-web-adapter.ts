import type { RuntimeEvent } from "@ruyah/protocol";
import type { Tilawa, TilawaSession } from "@tilawa/core";
import type { RecognitionAdapter, RecognitionLoadProgress } from "./adapter.js";
import { normalizeTilawaEvent } from "./tilawa-normalizer.js";

export interface TilawaWebAdapterOptions {
  readonly tier?: "lite" | "full" | "auto";
  readonly providers?: Array<"webgpu" | "wasm">;
  readonly assetBase?: string;
  readonly wasmPaths?: string;
  /** Maximum automatic worker restarts on unexpected runtime crash (default 2). */
  readonly maxWorkerRestarts?: number;
}

const MAX_FALLBACK_PENDING = 16;

/**
 * Browser / Standalone XR adapter running Tilawa v2 inside a dedicated Web Worker
 * so ONNX inference never blocks the XR rendering thread.
 *
 * Crash resilience:
 * - Cleans up dead worker references on error so retries never hit zombie workers.
 * - Automatically restarts the worker (up to `maxWorkerRestarts`) on transient runtime crashes,
 *   emitting `TrackingLost("worker_restarting")` rather than halting the session.
 * - Gracefully falls back to in-thread WASM execution if the host browser blocks or fails
 *   loading nested module Workers.
 */
export class TilawaWebWorkerAdapter implements RecognitionAdapter {
  readonly mode = "web-worker" as const;
  private worker: Worker | null = null;
  private fallbackEngine: Tilawa | null = null;
  private fallbackSession: TilawaSession | null = null;
  private fallbackQueue: Array<{ samples: Float32Array; sampleRate: number }> = [];
  private fallbackProcessing = false;
  private fallbackPaused = false;
  private readonly listeners = new Set<(event: RuntimeEvent) => void>();
  private seq = 0;
  private sessionActive = false;
  private disposed = false;
  private restartCount = 0;
  private restarting = false;
  private lastProgressCb?: (progress: RecognitionLoadProgress) => void;

  constructor(private readonly options: TilawaWebAdapterOptions = {}) {}

  private emit(event: RuntimeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private terminateWorker(): void {
    if (!this.worker) return;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.onmessageerror = null;
    try {
      this.worker.terminate();
    } catch {
      // Ignore already-terminated worker
    }
    this.worker = null;
  }

  private async handleUnexpectedWorkerCrash(reason: string): Promise<void> {
    if (this.disposed || this.restarting) return;
    this.terminateWorker();

    const maxRestarts = this.options.maxWorkerRestarts ?? 2;
    if (this.restartCount < maxRestarts) {
      this.restarting = true;
      this.restartCount++;
      this.emit({
        type: "TrackingLost",
        sequence: ++this.seq,
        timestampMs: Date.now(),
        reason: "worker_restarting",
      });

      const backoffMs = 250 * this.restartCount;
      await new Promise((r) => setTimeout(r, backoffMs));
      if (this.disposed) {
        this.restarting = false;
        return;
      }

      try {
        await this.spawnAndInitWorker(this.lastProgressCb);
        if (this.sessionActive && this.worker && !this.disposed) {
          this.worker.postMessage({ type: "start" });
        }
        this.restarting = false;
        return;
      } catch {
        this.terminateWorker();
        // Fall through to in-thread fallback below
      }
      this.restarting = false;
    }

    // Last-resort fallback: keep recitation working in-thread rather than crashing the session
    try {
      await this.initInThreadFallback(this.lastProgressCb);
      if (this.sessionActive && !this.disposed) {
        this.startFallbackSession();
      }
      return;
    } catch (fallbackErr) {
      const msg =
        fallbackErr instanceof Error
          ? `${reason} (fallback failed: ${fallbackErr.message})`
          : reason;
      this.emit({
        type: "RuntimeError",
        sequence: ++this.seq,
        timestampMs: Date.now(),
        code: "TILAWA_WORKER_CRASH",
        message: msg,
        recoverable: true,
      });
    }
  }

  private async spawnAndInitWorker(
    onProgress?: (progress: RecognitionLoadProgress) => void,
  ): Promise<void> {
    if (typeof Worker === "undefined") {
      throw new Error("Web Workers are unavailable in this runtime");
    }

    const worker = new Worker(new URL("./tilawa-worker.js", import.meta.url), {
      type: "module",
    });
    this.worker = worker;

    await new Promise<void>((resolve, reject) => {
      let settled = false;

      const finishResolve = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const finishReject = (err: Error) => {
        if (settled) return;
        settled = true;
        this.terminateWorker();
        reject(err);
      };

      worker.onmessage = (ev: MessageEvent) => {
        if (this.worker !== worker || this.disposed) return;
        const data = ev.data as
          | { type: "progress"; progress: RecognitionLoadProgress }
          | { type: "initialized" }
          | { type: "event"; event: RuntimeEvent }
          | { type: "error"; message: string; recoverable: boolean };

        if (data.type === "progress") {
          onProgress?.(data.progress);
        } else if (data.type === "event") {
          // Always stamp main-thread Date.now() so worker and main-thread inactivity clocks match
          this.emit({ ...data.event, timestampMs: Date.now() });
        } else if (data.type === "initialized") {
          finishResolve();
        } else if (data.type === "error") {
          if (!settled && !data.recoverable) {
            finishReject(new Error(data.message));
            return;
          }
          // Transient inference error during active session: emit TrackingLost rather than fatal crash
          if (data.recoverable && this.sessionActive) {
            this.emit({
              type: "TrackingLost",
              sequence: ++this.seq,
              timestampMs: Date.now(),
              reason: "recognizer_lost",
            });
            return;
          }
          this.emit({
            type: "RuntimeError",
            sequence: ++this.seq,
            timestampMs: Date.now(),
            code: "TILAWA_WORKER_ERROR",
            message: data.message,
            recoverable: data.recoverable,
          });
        }
      };

      worker.onerror = (err: ErrorEvent) => {
        err.preventDefault?.();
        if (this.worker !== worker || this.disposed) return;
        const details = [err.message, err.filename ? `${err.filename}:${err.lineno}` : ""]
          .filter(Boolean)
          .join(" ");
        const msg = details || "Tilawa worker crashed";

        if (!settled) {
          finishReject(new Error(msg));
        } else {
          void this.handleUnexpectedWorkerCrash(msg);
        }
      };

      worker.onmessageerror = () => {
        if (this.worker !== worker || this.disposed) return;
        if (!settled) {
          finishReject(new Error("Tilawa worker message serialization error"));
        } else {
          void this.handleUnexpectedWorkerCrash("Tilawa worker message error");
        }
      };

      worker.postMessage({
        type: "init",
        tier: this.options.tier ?? "lite",
        // WASM SIMD by default: matches @tilawa/core/web upstream (#39 WebGPU JSEP Slice bug)
        providers: this.options.providers ?? ["wasm"],
        ...(this.options.wasmPaths ? { wasmPaths: this.options.wasmPaths } : {}),
        ...(this.options.assetBase ? { assetBase: this.options.assetBase } : {}),
      });
    });
  }

  private async initInThreadFallback(
    onProgress?: (progress: RecognitionLoadProgress) => void,
  ): Promise<void> {
    if (this.fallbackEngine) return;
    const { cacheStorage, createTilawa } = await import("@tilawa/core/web");
    const initStart = performance.now();
    let sawFromCache = false;
    const defaultWasmUrl =
      typeof globalThis !== "undefined" && globalThis.location?.origin
        ? new URL("/ort/ort-wasm-simd-threaded.jsep.wasm", globalThis.location.origin).href
        : undefined;
    const resolvedWasmPaths = (
      this.options.wasmPaths
        ? this.options.wasmPaths
        : defaultWasmUrl
          ? { wasm: defaultWasmUrl }
          : ""
    ) as unknown as string;

    this.fallbackEngine = await createTilawa({
      tier: this.options.tier ?? "lite",
      models: "v3",
      telemetry: false,
      providers: this.options.providers ?? ["wasm"],
      wasmPaths: resolvedWasmPaths,
      ...(typeof caches !== "undefined" ? { storage: cacheStorage() } : {}),
      ...(this.options.assetBase ? { assetBase: this.options.assetBase } : {}),
      onProgress: (p) => {
        if (p.fromCache) sawFromCache = true;
        onProgress?.({
          stage: p.stage,
          fraction: p.fraction,
          loadedBytes: p.loaded,
          totalBytes: p.total,
          fromCache: p.fromCache,
        });
      },
    });
    const normalized = normalizeTilawaEvent(this.fallbackEngine.capabilities, {
      nextSequence: () => ++this.seq,
      nowMs: () => Date.now(),
      initDurationMs: performance.now() - initStart,
      fromCache: sawFromCache,
    });
    if (normalized) {
      this.emit(normalized);
    }
  }

  private startFallbackSession(): void {
    if (!this.fallbackEngine) return;
    if (this.fallbackSession) {
      this.fallbackSession.dispose();
    }
    this.fallbackPaused = false;
    this.fallbackQueue.length = 0;
    this.fallbackSession = this.fallbackEngine.startFreeRecitation();
  }

  private async drainFallbackQueue(): Promise<void> {
    if (this.fallbackProcessing || !this.fallbackSession || this.fallbackPaused || this.disposed) {
      return;
    }
    this.fallbackProcessing = true;
    const active = this.fallbackSession;
    try {
      while (
        this.fallbackQueue.length > 0 &&
        this.fallbackSession === active &&
        !this.fallbackPaused &&
        !this.disposed
      ) {
        const next = this.fallbackQueue.shift();
        if (!next) break;
        const t0 = performance.now();
        const events = await active.pushAudio(next.samples, next.sampleRate);
        if (this.fallbackSession !== active || this.disposed) break;
        const inferMs = performance.now() - t0;
        for (const ev of events) {
          const normalized = normalizeTilawaEvent(ev, {
            nextSequence: () => ++this.seq,
            nowMs: () => Date.now(),
            inferenceDurationMs: inferMs,
          });
          if (normalized) this.emit(normalized);
        }
      }
    } catch {
      // Hold calm state on transient fallback error
    } finally {
      this.fallbackProcessing = false;
    }
  }

  async initialize(onProgress?: (progress: RecognitionLoadProgress) => void): Promise<void> {
    if (this.worker || this.fallbackEngine) return;
    this.disposed = false;
    this.restartCount = 0;
    this.lastProgressCb = onProgress;

    try {
      await this.spawnAndInitWorker(onProgress);
    } catch {
      if (this.disposed) return;
      // Seamless fallback to in-thread WASM if module worker failed to start
      this.terminateWorker();
      await this.initInThreadFallback(onProgress);
    }
  }

  async startSession(): Promise<void> {
    this.sessionActive = true;
    if (this.worker) {
      this.worker.postMessage({ type: "start" });
    } else if (this.fallbackEngine) {
      this.startFallbackSession();
    }
  }

  pushAudio(samples: Float32Array, sampleRate: number): void {
    if (this.disposed || this.restarting || samples.length === 0) return;
    if (this.worker) {
      const copy = new Float32Array(samples);
      try {
        this.worker.postMessage({ type: "audio", samples: copy, sampleRate }, [copy.buffer]);
      } catch {
        // Worker may be mid-restart; frame safely dropped under backpressure
      }
    } else if (this.fallbackSession && !this.fallbackPaused) {
      if (this.fallbackQueue.length >= MAX_FALLBACK_PENDING) {
        this.fallbackQueue.shift();
      }
      this.fallbackQueue.push({ samples: new Float32Array(samples), sampleRate });
      void this.drainFallbackQueue();
    }
  }

  pause(): void {
    if (this.worker) {
      this.worker.postMessage({ type: "pause" });
    } else if (this.fallbackEngine) {
      this.fallbackPaused = true;
      this.fallbackQueue.length = 0;
      this.emit({ type: "SessionPaused", sequence: ++this.seq, timestampMs: Date.now() });
    }
  }

  resume(): void {
    if (this.worker) {
      this.worker.postMessage({ type: "resume" });
    } else if (this.fallbackEngine) {
      this.fallbackPaused = false;
      this.emit({ type: "SessionResumed", sequence: ++this.seq, timestampMs: Date.now() });
    }
  }

  async stopSession(): Promise<void> {
    this.sessionActive = false;
    if (this.worker) {
      this.worker.postMessage({ type: "stop" });
    }
    if (this.fallbackSession) {
      const prev = this.fallbackSession;
      this.fallbackSession = null;
      this.fallbackQueue.length = 0;
      await prev.end().catch(() => {});
      prev.dispose();
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.sessionActive = false;
    if (this.worker) {
      try {
        this.worker.postMessage({ type: "dispose" });
      } catch {
        // Ignore
      }
      this.terminateWorker();
    }
    if (this.fallbackSession) {
      this.fallbackSession.dispose();
      this.fallbackSession = null;
    }
    if (this.fallbackEngine) {
      await this.fallbackEngine.dispose().catch(() => {});
      this.fallbackEngine = null;
    }
    this.fallbackQueue.length = 0;
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
