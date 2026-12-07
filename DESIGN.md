# Ruyah Spatial Design System (`DESIGN.md`)

## Visual Ethos

**Apple visionOS × Tarteel × Cinematic Optical Subtitles.**
Calm, intimate, unobtrusive, premium, and spatially native. Arabic typography is the primary visual element; everything else recedes.

### Anti-Patterns Avoided
No floating mobile app chrome, no SaaS dashboards, no neon gradients, no gaming HUDs, no decorative AI indicators, no persistent buttons during live recitation.

## Restrained Palette

| Token | Value | Usage |
| :--- | :--- | :--- |
| `primaryText` | `#F5F1E8` (Warm Ivory) | Canonical Uthmani Arabic text |
| `activeWord` | `#4EC99A` (Soft Emerald) | Active word highlight during live recitation |
| `secondaryText` | `#A8B0B8` (Muted Silver) | Surrounding ayahs, surah reference, translation metadata |
| `surface` | `rgba(18, 20, 24, 0.76)` (Translucent Charcoal) | Subtle backing plane for legibility over passthrough/VR |
| `accent` | `#7B9E89` (Desaturated Sage) | Subtle listening indicator & calm focus rings |

## Authentic Arabic Typography & Shaping

- **Arabic Font**: **Amiri Quran** (SIL OFL 1.1) — authentic Uthmani glyph set, full diacritics, waqf marks, and ligatures; self-hosted offline.
- **Latin Font**: **Inter** (SIL OFL 1.1) — neutral, crisp English translation legibility.
- **WebXR Rendering Strategy**: Browser-native HarfBuzz/CoreText shaping via high-DPI `CanvasTexture` (`direction = "rtl"`), never generic MSDF Three.js text, ensuring zero broken ligatures or displaced tashkeel.

## Three Presentation Modes (Shared `PresentationState`)

1. **Ambient Mode**: Primary AR glasses / passthrough experience — current ayah, active emerald word, optional translation, minimal footprint, zero chrome.
2. **Follow-Along Mode**: Immersive reading — previous ayah (muted), current ayah (emphasized + emerald word), upcoming ayah (soft preview), smooth continuous transitions.
3. **Translation Mode**: Non-Arabic listener focus — prominent verified English translation with Uthmani Arabic above, supporting `both`, `arabic-only`, and `translation-only` preferences.

## Tunable Spatial Ergonomic Hypotheses

- **Virtual Distance**: `1.75 m` (tunable `1.2 – 2.5 m`)
- **Vertical Offset**: `-12°` below natural gaze (tunable `-20° to 0°`)
- **Angular Width**: `30°` (tunable `20° – 42°`)
- **Transitions**: `200 ms` gentle fade/glide (`0 ms` in reduced-motion mode)
- **Anchoring**: Soft head-follow with angular deadzone (`±12°` yaw / `±8°` pitch) and critically damped slerp, or world-locked placement with instant recenter.
