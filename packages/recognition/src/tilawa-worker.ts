import type { RuntimeEvent } from "@ruyah/protocol";
import type { Tilawa, TilawaSession } from "@tilawa/core";
import { cacheStorage, createTilawa } from "@tilawa/core/web";
import type { RecognitionLoadProgress } from "./adapter.js";
import { normalizeTilawaEvent } from "./tilawa-normalizer.js";

type WorkerInMessage =
  | {
      type: "init";
      tier: "lite" | "full" | "auto";
      providers: Array<"webgpu" | "wasm">;
      assetBase?: string;
      wasmPaths?: string;
    }
  | { type: "start" }
  | { type: "audio"; samples: Float32Array; sampleRate: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "dispose" };

type WorkerOutMessage =
  | { type: "progress"; progress: RecognitionLoadProgress }
  | { type: "initialized" }
  | { type: "event"; event: RuntimeEvent }
  | { type: "error"; message: string; recoverable: boolean };

const MAX_PENDING_AUDIO_CHUNKS = 24;

let tilawa: Tilawa | null = null;
let session: TilawaSession | null = null;
let sessionGeneration = 0;
let paused = false;
let sequence = 0;
let processing = false;
let disposed = false;
const pendingQueue: Array<{ samples: Float32Array; sampleRate: number }> = [];

function post(msg: WorkerOutMessage): void {
  if (disposed) return;
  self.postMessage(msg);
}

function nextSeq(): number {
  return ++sequence;
}

function isBenignSessionEndError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === "SessionEndedError" ||
    err.message.includes("session ended") ||
    err.message.includes("was disposed") ||
    err.message.includes("after the session")
  );
}

/**
 * Sanitizes incoming PCM frames so NaN/Infinity or malformed buffers from
 * constrained headset microphones can never crash Fbank or ONNX Runtime.
 */
function sanitizeSamples(samples: Float32Array): Float32Array | null {
  if (!(samples instanceof Float32Array) || samples.length === 0) return null;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]!;
    if (!Number.isFinite(v)) {
      samples[i] = 0;
    } else if (v > 1) {
      samples[i] = 1;
    } else if (v < -1) {
      samples[i] = -1;
    }
  }
  return samples;
}

function createSafeStorage() {
  if (typeof caches === "undefined") return undefined;
  try {
    const base = cacheStorage();
    return {
      async get(k: string) {
        try {
          return await base.get(k);
        } catch {
          return null;
        }
      },
      async put(k: string, b: Uint8Array) {
        try {
          await base.put(k, b);
        } catch {
          // Ignore quota or private-browsing Cache API errors gracefully
        }
      },
      async delete(k: string) {
        try {
          await base.delete(k);
        } catch {
          // Ignore
        }
      },
      async keys() {
        try {
          return await base.keys();
        } catch {
          return [];
        }
      },
    };
  } catch {
    return undefined;
  }
}

// Guard the worker thread so uncaught async rejections or transient microtask errors
// are reported cleanly instead of killing the worker silently.
self.addEventListener("error", (ev: ErrorEvent) => {
  ev.preventDefault();
  post({
    type: "error",
    message: ev.message || "Unhandled Tilawa worker error",
    recoverable: true,
  });
});

self.addEventListener("unhandledrejection", (ev: PromiseRejectionEvent) => {
  ev.preventDefault();
  if (isBenignSessionEndError(ev.reason)) return;
  const message =
    ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? "Unhandled rejection");
  post({
    type: "error",
    message,
    recoverable: true,
  });
});

async function drainQueue(): Promise<void> {
  if (processing || !session || paused || disposed) return;
  processing = true;
  const activeSession = session;
  const activeGen = sessionGeneration;
  try {
    while (
      pendingQueue.length > 0 &&
      session === activeSession &&
      sessionGeneration === activeGen &&
      !paused &&
      !disposed
    ) {
      const next = pendingQueue.shift();
      if (!next) break;
      const t0 = performance.now();
      const events = await activeSession.pushAudio(next.samples, next.sampleRate);
      if (session !== activeSession || sessionGeneration !== activeGen || disposed) {
        break;
      }
      const inferMs = performance.now() - t0;
      for (const ev of events) {
        const normalized = normalizeTilawaEvent(ev, {
          nextSequence: nextSeq,
          nowMs: () => performance.now(),
          inferenceDurationMs: inferMs,
        });
        if (normalized) {
          post({ type: "event", event: normalized });
        }
      }
    }
  } catch (err) {
    if (isBenignSessionEndError(err) || sessionGeneration !== activeGen || disposed) {
      return;
    }
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
      recoverable: true,
    });
  } finally {
    processing = false;
    // If more frames arrived while winding down and the session is still live, keep draining
    if (pendingQueue.length > 0 && session && !paused && !disposed) {
      void drainQueue();
    }
  }
}

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  if (!msg || disposed) return;
  try {
    switch (msg.type) {
      case "init": {
        if (tilawa) {
          post({ type: "initialized" });
          return;
        }
        const initStart = performance.now();
        let sawFromCache = false;
        const safeStorage = createSafeStorage();
        // Use onnxruntime-web's WasmFilePaths object `{ wasm }` pointing to our locally synced
        // `/ort/ort-wasm-simd-threaded.jsep.wasm` binary so:
        // 1. `@tilawa/core/web` does not override it with `https://tilawa.dev/v2/runtime/ort/1.31.1/` (404),
        // 2. `onnxruntime-web` keeps its embedded JS module (no external `.mjs` dynamic import), and
        // 3. `.wasm` fetch never breaks from Vite dev `.vite/deps` or worker `import.meta.url` path drift.
        const defaultWasmUrl =
          typeof self !== "undefined" && self.location?.origin
            ? new URL("/ort/ort-wasm-simd-threaded.jsep.wasm", self.location.origin).href
            : undefined;
        const resolvedWasmPaths = (
          msg.wasmPaths
            ? msg.wasmPaths
            : defaultWasmUrl
              ? { wasm: defaultWasmUrl }
              : ""
        ) as unknown as string;

        const createOptions = {
          tier: msg.tier,
          models: "v3" as const,
          telemetry: false as const,
          providers: msg.providers,
          wasmPaths: resolvedWasmPaths,
          ...(safeStorage ? { storage: safeStorage } : {}),
          ...(msg.assetBase ? { assetBase: msg.assetBase } : {}),
          onProgress: (p: {
            stage: RecognitionLoadProgress["stage"];
            fraction: number;
            loaded: number;
            total: number;
            fromCache: boolean;
          }) => {
            if (p.fromCache) sawFromCache = true;
            post({
              type: "progress",
              progress: {
                stage: p.stage,
                fraction: p.fraction,
                loadedBytes: p.loaded,
                totalBytes: p.total,
                fromCache: p.fromCache,
              },
            });
          },
        };

        try {
          tilawa = await createTilawa(createOptions);
        } catch (firstErr) {
          // Safari / visionOS WebKit can reject multi-threaded WASM worker pools under strict
          // cross-origin isolation; gracefully retry single-threaded WASM before failing.
          try {
            tilawa = await createTilawa({
              ...createOptions,
              providers: ["wasm"],
              threads: 1,
            });
          } catch {
            throw firstErr;
          }
        }
        const initDurationMs = performance.now() - initStart;
        const normalized = normalizeTilawaEvent(tilawa.capabilities, {
          nextSequence: nextSeq,
          nowMs: () => performance.now(),
          initDurationMs,
          fromCache: sawFromCache,
        });
        if (normalized) {
          post({ type: "event", event: normalized });
        }
        post({ type: "initialized" });
        break;
      }

      case "start": {
        if (!tilawa) throw new Error("Tilawa engine not initialized");
        sessionGeneration++;
        pendingQueue.length = 0;
        if (session) {
          const prev = session;
          session = null;
          await prev.end().catch(() => {});
          prev.dispose();
        }
        paused = false;
        session = tilawa.startFreeRecitation();
        break;
      }

      case "audio": {
        if (!session || paused) return;
        if (!Number.isFinite(msg.sampleRate) || msg.sampleRate <= 0) return;
        const clean = sanitizeSamples(msg.samples);
        if (!clean) return;
        if (pendingQueue.length >= MAX_PENDING_AUDIO_CHUNKS) {
          // Drop oldest frame under backpressure to keep live latency bounded
          pendingQueue.shift();
        }
        pendingQueue.push({ samples: clean, sampleRate: msg.sampleRate });
        void drainQueue();
        break;
      }

      case "pause": {
        paused = true;
        pendingQueue.length = 0;
        post({
          type: "event",
          event: { type: "SessionPaused", sequence: nextSeq(), timestampMs: performance.now() },
        });
        break;
      }

      case "resume": {
        paused = false;
        post({
          type: "event",
          event: { type: "SessionResumed", sequence: nextSeq(), timestampMs: performance.now() },
        });
        break;
      }

      case "stop": {
        sessionGeneration++;
        pendingQueue.length = 0;
        if (session) {
          const prev = session;
          session = null;
          await prev.end().catch(() => {});
          prev.dispose();
        }
        break;
      }

      case "dispose": {
        disposed = true;
        sessionGeneration++;
        pendingQueue.length = 0;
        if (session) {
          const prev = session;
          session = null;
          prev.dispose();
        }
        if (tilawa) {
          const prevEngine = tilawa;
          tilawa = null;
          await prevEngine.dispose().catch(() => {});
        }
        break;
      }
    }
  } catch (err) {
    if (isBenignSessionEndError(err) || disposed) return;
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
      recoverable: msg.type !== "init",
    });
  }
};
