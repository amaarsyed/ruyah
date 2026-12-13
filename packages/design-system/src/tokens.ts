import type { SpatialComfortSettings } from "@ruyah/protocol";

export const RUYAH_PALETTE = {
  primaryText: "#F5F1E8",
  activeWord: "#4EC99A",
  activeWordGlow: "rgba(78, 201, 154, 0.22)",
  secondaryText: "#A8B0B8",
  mutedAyahText: "rgba(245, 241, 232, 0.42)",
  surfaceCharcoal: "rgba(18, 20, 24, 0.78)",
  surfaceAmbient: "rgba(14, 16, 20, 0.62)",
  surfaceDeep: "#0D0F12",
  accentSage: "#7B9E89",
  hairlineBorder: "rgba(245, 241, 232, 0.10)",
  warningAmber: "#D6A85C",
} as const;

export const RUYAH_TYPOGRAPHY = {
  arabicFontFamily: '"Amiri Quran", "Scheherazade New", "Traditional Arabic", serif',
  latinFontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  arabicBasePx: 74,
  arabicSurroundingPx: 44,
  translationAmbientPx: 32,
  translationPrimaryPx: 42,
  metadataPx: 24,
} as const;

export const RUYAH_MOTION = {
  transitionMs: 200,
  reducedMotionMs: 0,
  anchoringDamping: 5.5,
  deadzoneYawDeg: 12,
  deadzonePitchDeg: 8,
} as const;

export const RUYAH_SPATIAL_LIMITS = {
  distanceM: { min: 0.85, max: 2.2, default: 1.15 },
  verticalOffsetDeg: { min: -18, max: 8, default: -4 },
  angularWidthDeg: { min: 26, max: 54, default: 42 },
  scale: { min: 0.75, max: 1.4, default: 1.0 },
} as const;

/**
 * Converts a visual angular span (degrees) at a virtual distance (metres)
 * into physical plane width (metres): width = 2 * d * tan(theta / 2).
 */
export function angularDegToMeters(angularDeg: number, distanceM: number): number {
  const rad = (angularDeg * Math.PI) / 180;
  return 2 * distanceM * Math.tan(rad / 2);
}

export function computeSpatialPanelSize(
  settings: SpatialComfortSettings,
  aspectRatio: number,
): { widthM: number; heightM: number } {
  const baseWidth = angularDegToMeters(settings.angularWidthDeg, settings.distanceM);
  const widthM = baseWidth * settings.scale;
  const heightM = widthM / aspectRatio;
  return { widthM, heightM };
}
