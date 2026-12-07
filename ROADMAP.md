# Ruyah Roadmap (`ROADMAP.md`)

**Release Deadline**: December 13, 2026 (`v1.0.0`)

## Phased Milestones & Verification Gates

| Phase | Branch | Target Date | Gate |
| :--- | :--- | :--- | :--- |
| **Phase 1: Foundation & Feasibility** | `phase/1-foundation` | Dec 8, 2026 | `@tilawa/core` verified independently; `@react-three/xr` v6 + HTTPS + Amiri Quran shaping verified; CI operational. |
| **Phase 2: Core Intelligence** | `phase/2-core-intelligence` | Dec 9, 2026 | Live & deterministic playback produce synchronized canonical Uthmani text + verified English translation across all 6,236 ayahs. |
| **Phase 3: Spatial XR & Companion** | `phase/3-spatial-xr-companion` | Dec 10, 2026 | Complete live & replay recitation works inside WebXR (Meta Quest & IWER) with soft head-follow/world-lock anchoring and Companion WS v1 fallback. |
| **Phase 4: Design Engineering** | `phase/4-design-system-modes` | Dec 11, 2026 | All 3 presentation modes (`Ambient`, `Follow-Along`, `Translation`), Quest `immersive-ar` passthrough, optional quiet virtual sanctuary, reduced-motion, and calm 12-step onboarding complete. |
| **Phase 5: Performance & Reliability** | `phase/5-eval-perf-offline` | Dec 12, 2026 | 14-scenario evaluation suite passing, Developer Telemetry Inspector complete, offline caching verified, measured-vs-target benchmark report published, features frozen. |
| **Phase 6: Release** | `phase/6-release-v1` | Dec 13, 2026 | Full regression green, Meta Quest rehearsal & capture guide ready, provenance audit complete, `v1.0.0` tagged on `main`. |

## Scope Control

- **P0 (Required)**: Live Qur'an recognition, automatic ayah identification, immutable verified canonical Uthmani text, word-level emerald highlighting where reliably supported, verified English translation, hands-free VR overlay, deterministic demo fallback.
- **P1 (High Value)**: Meta Quest `immersive-ar` passthrough, standalone headset inference, local laptop companion WS v1 fallback, offline caching, performance telemetry inspector, all 3 presentation modes.
- **P2 (Stretch)**: Additional languages, gaze interactions, optical AR adapters, advanced accessibility controls.
- **Explicitly Out of Scope**: Auth, subscriptions, social features, memorization scoring/grading, AI-generated tafsir/translations, unnecessary cloud backends.
