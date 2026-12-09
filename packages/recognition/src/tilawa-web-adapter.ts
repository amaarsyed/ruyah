import type { RuntimeEvent } from "@ruyah/protocol";
import type { RecognitionAdapter, RecognitionLoadProgress } from "./adapter.js";

export interface TilawaWebAdapterOptions {
  readonly tier?: "lite" | "full" | "auto";
  readonly providers?: Array<"webgpu" | "wasm">;
  readonly assetBase?: string;
  readonly wasmPaths?: string;
}

/**
 * Browser / Standalone XR adapter running Tilawa v2 strictly inside a dedicated
 * Web Worker so ONNX inference never blocks the XR rendering thread.
 */
export class TilawaWebWorkerAdapter implements RecognitionAdapter {
  readonly mode = "web-worker" as const;
  private worker: Worker | null = null;
  private readonly listeners = new Set<(event: RuntimeEvent) => void>();
  private seq = 0;

  constructor(private readonly options: TilawaWebAdapterOptions = {}) {}

  private emit(event: RuntimeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  async initialize(onProgress?: (progress: RecognitionLoadProgress) => void): Promise<void> {
    if (this.worker) return;
    if (typeof Worker === "undefined") {
      throw new Error("Web Workers are unavailable in this runtime");
    }

    this.worker = new Worker(new URL("./tilawa-worker.js", import.meta.url), {
      type: "module",
    });

    await new Promise<void>((resolve, reject) => {
      if (!this.worker) return reject(new Error("Worker failed to start"));

      const onMsg = (ev: MessageEvent) => {
        const data = ev.data as
          | { type: "progress"; progress: RecognitionLoadProgress }
          | { type: "initialized" }
          | { type: "event"; event: RuntimeEvent }
          | { type: "error"; message: string; recoverable: boolean };

        if (data.type === "progress") {
          onProgress?.(data.progress);
        } else if (data.type === "event") {
          this.emit(data.event);
        } else if (data.type === "initialized") {
          resolve();
        } else if (data.type === "error") {
          this.emit({
            type: "RuntimeError",
            sequence: ++this.seq,
            timestampMs: performance.now(),
            code: "TILAWA_WORKER_ERROR",
            message: data.message,
            recoverable: data.recoverable,
          });
          if (!data.recoverable) {
            reject(new Error(data.message));
          }
        }
      };

      this.worker.onmessage = onMsg;
      this.worker.onerror = (err) => {
        const msg = err.message || "Tilawa worker crashed";
        this.emit({
          type: "RuntimeError",
          sequence: ++this.seq,
          timestampMs: performance.now(),
          code: "TILAWA_WORKER_CRASH",
          message: msg,
          recoverable: false,
        });
        reject(new Error(msg));
      };

      this.worker.postMessage({
        type: "init",
        tier: this.options.tier ?? "lite",
        // WASM SIMD by default: matches @tilawa/core/web upstream (#39 WebGPU JSEP Slice bug)
        providers: this.options.providers ?? ["wasm"],
        wasmPaths: this.options.wasmPaths ?? "",
        ...(this.options.assetBase ? { assetBase: this.options.assetBase } : {}),
      });
    });
  }

  async startSession(): Promise<void> {
    this.worker?.postMessage({ type: "start" });
  }

  pushAudio(samples: Float32Array, sampleRate: number): void {
    if (!this.worker) return;
    const copy = new Float32Array(samples);
    this.worker.postMessage({ type: "audio", samples: copy, sampleRate }, [copy.buffer]);
  }

  pause(): void {
    this.worker?.postMessage({ type: "pause" });
  }

  resume(): void {
    this.worker?.postMessage({ type: "resume" });
  }

  async stopSession(): Promise<void> {
    this.worker?.postMessage({ type: "stop" });
  }

  async dispose(): Promise<void> {
    if (!this.worker) return;
    this.worker.postMessage({ type: "dispose" });
    this.worker.terminate();
    this.worker = null;
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
