import type { SpatialComfortSettings } from "@ruyah/protocol";

export const RUYAH_PALETTE = {
  /** Pure luminous white-ish primary text for maximum VR contrast */
  primaryText: "#F5F5F2",
  /** Slightly softened off-white for non-active words so the active word pops in monochrome */
  inactiveWord: "rgba(245, 245, 242, 0.68)",
  /** Pure crisp white for the currently recited word */
  activeWord: "#FFFFFF",
  /** Subtle frosted white highlight band behind the active word (framed mode / voice halo) */
  activeWordGlow: "rgba(255, 255, 255, 0.16)",
  /** Subtle luminous white optical glow behind active word in frameless mode */
  activeWordOpticalGlow: "rgba(255, 255, 255, 0.45)",
  /** Crisp pure white accent line & corner pips */
  activeUnderline: "#FFFFFF",
  secondaryText: "#A6ABB2",
  /** Higher-contrast silver-white for frameless transparent passthrough translation */
  framelessSecondaryText: "rgba(238, 240, 242, 0.88)",
  mutedAyahText: "rgba(245, 245, 242, 0.34)",
  /** Slightly brighter muted ayah text for legibility over transparent passthrough */
  framelessMutedAyahText: "rgba(245, 245, 242, 0.48)",
  /** Dual-pass optical shadows that keep transparent floating typography legible over bright walls */
  textShadowDeep: "rgba(0, 0, 0, 0.90)",
  textShadowTight: "rgba(0, 0, 0, 0.96)",
  /** Optional edge-less radial mist tint for sunlit passthrough rooms */
  mistCenter: "rgba(0, 0, 0, 0.44)",
  surfaceCharcoal: "rgba(4, 4, 6, 0.86)",
  surfaceAmbient: "rgba(0, 0, 0, 0.76)",
  surfaceDeep: "#000000",
  accentSage: "#D8DCE0",
  hairlineBorder: "rgba(255, 255, 255, 0.24)",
  subtleDivider: "rgba(255, 255, 255, 0.12)",
  warningAmber: "#D6A85C",
} as const;

export const RUYAH_TYPOGRAPHY = {
  arabicFontFamily: '"Amiri Quran", "Scheherazade New", "Traditional Arabic", serif',
  latinFontFamily:
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", system-ui, sans-serif',
  monoFontFamily: '"SF Mono", ui-monospace, Menlo, Monaco, monospace',
  arabicBasePx: 92,
  arabicSurroundingPx: 50,
  translationAmbientPx: 38,
  translationPrimaryPx: 48,
  metadataPx: 25,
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
