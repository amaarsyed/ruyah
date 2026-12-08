import type { RuntimeEvent } from "@ruyah/protocol";
import type { EngineEvent } from "@tilawa/core";

export interface TilawaNormalizerContext {
  nextSequence: () => number;
  nowMs: () => number;
  initDurationMs?: number;
  fromCache?: boolean;
  inferenceDurationMs?: number;
}

/**
 * Pure normalization boundary translating @tilawa/core v1 EngineEvents into
 * Ruyah domain RuntimeEvents.
 *
 * Guarantees:
 * - Never fabricates confidence scores (only passes finite confidence from Tilawa).
 * - Never leaks raw model strings as Qur'an text (only emits coordinates).
 * - Safely ignores memorization checker events (out of scope for Ruyah).
 */
export function normalizeTilawaEvent(
  event: EngineEvent,
  ctx: TilawaNormalizerContext,
): RuntimeEvent | null {
  const timestampMs = ctx.nowMs();

  if (event.type === "capabilities") {
    const tier =
      event.tier === "lite" || event.tier === "full" ? event.tier : ("unknown" as const);
    return {
      type: "ModelInitialized",
      sequence: ctx.nextSequence(),
      timestampMs,
      modelVersion: event.modelVersion,
      modelRelease: event.modelRelease,
      modelSha256: event.modelSha256,
      referenceVersion: event.referenceVersion,
      tier,
      executionProvider: event.backend ?? "unknown",
      initDurationMs: ctx.initDurationMs ?? 0,
      fromCache: ctx.fromCache,
    };
  }

  if (event.type === "position") {
    if (event.state === "lost") {
      return {
        type: "TrackingLost",
        sequence: ctx.nextSequence(),
        timestampMs,
        reason: "recognizer_lost",
      };
    }

    const top = event.observed[0];
    if (!top) {
      return null;
    }

    const seq = ctx.nextSequence();
    const confidence =
      typeof top.confidence === "number" && Number.isFinite(top.confidence)
        ? Math.min(1, Math.max(0, top.confidence))
        : undefined;

    return {
      type: "PositionObserved",
      sequence: seq,
      timestampMs,
      trackerState: event.state,
      inferenceDurationMs: ctx.inferenceDurationMs,
      prefix: top.prefix,
      position: {
        surahId: top.word.surah,
        ayahId: top.word.ayah,
        wordIndex: Number.isInteger(top.word.word) && top.word.word >= 1 ? top.word.word : null,
        observedAtMs: event.timeMs,
        sequence: seq,
        ...(confidence !== undefined ? { confidence } : {}),
      },
    };
  }

  // Checker events (memorization mistake grading) are intentionally ignored in Ruyah.
  return null;
}
