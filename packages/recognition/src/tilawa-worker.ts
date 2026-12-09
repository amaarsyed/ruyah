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
let unsubscribe: (() => void) | null = null;
let paused = false;
let sequence = 0;
let processing = false;
const pendingQueue: Array<{ samples: Float32Array; sampleRate: number }> = [];

function post(msg: WorkerOutMessage): void {
  self.postMessage(msg);
}

function nextSeq(): number {
  return ++sequence;
}

async function drainQueue(): Promise<void> {
  if (processing || !session || paused) return;
  processing = true;
  try {
    while (pendingQueue.length > 0 && session && !paused) {
      const next = pendingQueue.shift();
      if (!next) break;
      const t0 = performance.now();
      const events = await session.pushAudio(next.samples, next.sampleRate);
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
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
      recoverable: true,
    });
  } finally {
    processing = false;
  }
}

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  try {
    switch (msg.type) {
      case "init": {
        const initStart = performance.now();
        let sawFromCache = false;
        // Pass empty string wasmPaths by default so @tilawa/core/web does not override
        // onnxruntime-web's embedded bundle with https://tilawa.dev/v2/runtime/ort/<ortVersion>/
        // (which 404s for onnxruntime-web 1.31.1 and breaks offline/COEP).
        tilawa = await createTilawa({
          tier: msg.tier,
          models: "v2",
          providers: msg.providers,
          wasmPaths: msg.wasmPaths ?? "",
          storage: cacheStorage(),
          ...(msg.assetBase ? { assetBase: msg.assetBase } : {}),
          onProgress: (p) => {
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
        });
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
        if (session) {
          unsubscribe?.();
          await session.end().catch(() => {});
          session.dispose();
        }
        paused = false;
        pendingQueue.length = 0;
        session = tilawa.startFreeRecitation();
        // Events from pushAudio are handled directly in drainQueue to attach exact inferenceDurationMs
        unsubscribe = () => {};
        break;
      }

      case "audio": {
        if (!session || paused) return;
        if (pendingQueue.length >= MAX_PENDING_AUDIO_CHUNKS) {
          // Drop oldest frame under backpressure to keep live latency bounded
          pendingQueue.shift();
        }
        pendingQueue.push({ samples: msg.samples, sampleRate: msg.sampleRate });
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
        pendingQueue.length = 0;
        if (session) {
          unsubscribe?.();
          unsubscribe = null;
          await session.end().catch(() => {});
          session.dispose();
          session = null;
        }
        break;
      }

      case "dispose": {
        pendingQueue.length = 0;
        if (session) {
          unsubscribe?.();
          unsubscribe = null;
          session.dispose();
          session = null;
        }
        if (tilawa) {
          await tilawa.dispose();
          tilawa = null;
        }
        break;
      }
    }
  } catch (err) {
    post({
      type: "error",
      message: err instanceof Error ? err.message : String(err),
      recoverable: msg.type !== "init",
    });
  }
};
