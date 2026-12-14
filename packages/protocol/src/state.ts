import type { RecitationPosition } from "./position.js";

export type RuntimeState =
  | "UNINITIALIZED"
  | "INITIALIZING"
  | "READY"
  | "LISTENING"
  | "ACQUIRING_POSITION"
  | "TRACKING"
  | "UNCERTAIN"
  | "RESYNCHRONIZING"
  | "PAUSED"
  | "ERROR";

export type PresentationMode = "ambient" | "follow-along" | "translation";

export type DisplayPreference = "both" | "arabic-only" | "translation-only";

export type TranslationId = "en-saheeh" | "en-pickthall";

export type AnchoringMode = "soft-follow" | "world-locked";

export type SpatialSurfaceStyle = "frameless" | "mist" | "framed";

export interface SpatialComfortSettings {
  readonly anchoringMode: AnchoringMode;
  /** Frameless transparent air (default), soft radial mist, or framed box */
  readonly surfaceStyle: SpatialSurfaceStyle;
  /** Optional QUL-aligned Tajweed rule color cues (false = pure monochrome) */
  readonly showTajweed: boolean;
  /** Optional underline beneath the active Arabic word (false by default for cleaner diacritics) */
  readonly showWordUnderline: boolean;
  /** Virtual panel distance in metres (default 1.15 m, range 0.85..2.2) */
  readonly distanceM: number;
  /** Vertical angle relative to gaze in degrees (default -4 deg, range -18..8) */
  readonly verticalOffsetDeg: number;
  /** Angular width of panel in degrees (default 42 deg, range 26..54) */
  readonly angularWidthDeg: number;
  /** Visual scale multiplier (default 1.0, range 0.75..1.4) */
  readonly scale: number;
  readonly reducedMotion: boolean;
}

export interface WordInsight {
  readonly position: number;
  readonly translation: string | null;
  readonly transliteration: string | null;
}

export interface CanonicalAyahView {
  readonly surahId: number;
  readonly ayahId: number;
  readonly surahNameArabic: string;
  readonly surahNameTransliteration: string;
  readonly surahNameEnglish: string;
  readonly showBismillahHeader: boolean;
  readonly uthmaniText: string;
  readonly words: readonly string[];
  readonly translationText: string;
  readonly translationId: TranslationId;
  readonly translatorAttribution: string;
  /** Optional scholar-reviewed word-by-word meaning & transliteration from Quran Foundation API */
  readonly wordInsights?: readonly WordInsight[];
}

export interface PresentationState {
  readonly runtimeState: RuntimeState;
  readonly mode: PresentationMode;
  readonly displayPreference: DisplayPreference;
  readonly translationId: TranslationId;
  readonly confirmedPosition: RecitationPosition | null;
  readonly observedPosition: RecitationPosition | null;
  readonly previousAyah: CanonicalAyahView | null;
  readonly currentAyah: CanonicalAyahView | null;
  readonly nextAyah: CanonicalAyahView | null;
  /** 1-based active word index within currentAyah, or null */
  readonly activeWordIndex: number | null;
  /** True when runtime holds last confirmed ayah during temporary uncertainty */
  readonly isHoldingLastConfirmed: boolean;
  readonly audioActivityDbfs: number;
  readonly executionProvider: string | null;
  readonly modelVersion: string | null;
  readonly errorMessage: string | null;
  readonly updatedAtMs: number;
}

export const DEFAULT_COMFORT_SETTINGS: SpatialComfortSettings = {
  anchoringMode: "soft-follow",
  surfaceStyle: "frameless",
  showTajweed: false,
  showWordUnderline: false,
  distanceM: 1.15,
  verticalOffsetDeg: -4,
  angularWidthDeg: 42,
  scale: 1.0,
  reducedMotion: false,
};
