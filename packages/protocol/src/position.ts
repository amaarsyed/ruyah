export interface CanonicalAyahRef {
  /** 1-based surah number (1..114) */
  readonly surahId: number;
  /** 1-based ayah number within the surah */
  readonly ayahId: number;
}

export interface RecitationPosition extends CanonicalAyahRef {
  /** 1-based word index within the ayah, or null when word-level alignment is unavailable */
  readonly wordIndex: number | null;
  /** Monotonic session or engine observation clock in milliseconds */
  readonly observedAtMs: number;
  /** Monotonically increasing event sequence number */
  readonly sequence: number;
  /** Real confidence from the recognizer when available; never fabricated */
  readonly confidence?: number;
}

export type TrackerObservationState = "acquiring" | "locked" | "ambiguous" | "lost";

export function isSameAyah(
  a: CanonicalAyahRef | null | undefined,
  b: CanonicalAyahRef | null | undefined,
): boolean {
  if (!a || !b) return false;
  return a.surahId === b.surahId && a.ayahId === b.ayahId;
}

export function isSamePosition(
  a: RecitationPosition | null | undefined,
  b: RecitationPosition | null | undefined,
): boolean {
  if (!a || !b) return false;
  return a.surahId === b.surahId && a.ayahId === b.ayahId && a.wordIndex === b.wordIndex;
}
