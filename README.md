# RUYAH — Spatial Qur'an Intelligence

**Offline-first, real-time spatial Qur'an companion for VR (with Meta Quest passthrough MR) and future AR glasses.**

Ruyah helps non-Arabic-speaking Muslims, new Muslims, and Qur'an learners follow and understand live Qur'an recitation hands-free. Inspired by Apple visionOS, Tarteel, and optical subtitle systems, Ruyah pairs on-device streaming recognition (**Tilawa v2**) with an immutable canonical Uthmani Qur'an layer, hold-on-uncertain temporal state reconciliation, and authentic browser-shaped Arabic typography rendered spatially in WebXR.

> **Intended Use**: Designed for listening, learning, and recitation gatherings. Ruyah makes no religious rulings regarding use during congregational prayer.

---

## Architecture

```text
Audio Input (Browser Mic / Quest Mic / Companion / Deterministic Replay)
    ↓
@ruyah/audio         AudioWorklet 16 kHz mono PCM + bounded ring buffers
    ↓
@ruyah/recognition   Dedicated Web Worker (@tilawa/core@2.1.0, WebGPU → WASM)
    ↓
@ruyah/runtime       10-state explicit FSM + TemporalReconciler (hold-on-uncertain)
    ↔ @ruyah/quran   Immutable SHA-256 verified Uthmani text (6,236 ayahs) + translations
    ↓
PresentationState (Single immutable state shared across all renderers)
    ├── @ruyah/spatial        WebXR (@react-three/xr v6) · Ambient / Follow-Along / Translation
    ├── @ruyah/web (Desktop)  Calm desktop companion view & hackathon demo mode
    ├── Accessibility Renderer  ARIA polite live region + reduced-motion support
    └── Developer Inspector     Hidden ML observability dashboard (Shift+D or ?debug=1)
```

### Workspace Packages

| Package | Purpose |
| :--- | :--- |
| `packages/protocol` | Typed domain events, 10-state FSM types, `PresentationState`, Companion WS `v1.0.0` |
| `packages/quran` | Immutable 6,236-ayah Uthmani resolver, Saheeh International & Pickthall translations, SHA-256 & Tilawa `ref-v3.json` alignment validator |
| `packages/audio` | `AudioWorklet` 16 kHz resampler, RMS dBFS meter, bounded SPSC `SharedArrayBuffer` & drop-oldest frame queues |
| `packages/recognition` | Tilawa v2 event normalizer, off-thread Web Worker adapter, Companion WS client, deterministic recorded-event playback, synthetic test fixtures |
| `packages/runtime` | Explicit 10-state FSM, `TemporalReconciler` (repeats, jumps, silence, out-of-order/stale rejection, recovery), `RecitationRuntimeOrchestrator` |
| `packages/design-system` | Spatial tokens, angular dimension math, RTL Uthmani line-wrapping & long-ayah focus windowing (tested to 2:282), Canvas 2D high-DPI Arabic shaper |
| `packages/spatial` | `@react-three/xr` v6 spatial overlay, soft head-follow deadzone & world-lock anchoring, `immersive-ar` passthrough, optional quiet twilight sanctuary |
| `packages/telemetry` | Ring-buffered latency histograms (P50/P95/P99), XR frame timing & dropped frames, trace exporter |
| `packages/evaluation` | 14-scenario deterministic evaluation corpus & JSON/Markdown benchmark report generator |
| `apps/web` | Complete calm onboarding, WebXR spatial app, Desktop Companion view, hidden Developer Inspector, offline Service Worker |
| `apps/companion` | Local laptop Node.js server (`@tilawa/core/node` + `ws`) streaming lightweight structured events to headsets |

---

## Quick Start

### Prerequisites
- Node.js `>= 20` (tested on `v22.23.5`)
- `pnpm >= 10` (tested on `10.34.9`)

### Install & Run Web / Meta Quest App
```bash
pnpm install
pnpm dev
```
The HTTPS WebXR server starts at `https://localhost:8081` (with COOP/COEP headers enabled for `AudioWorklet`, WebXR, and multi-threaded ONNX WASM).

- **Live Microphone Mode**: Choose *On-Device Mic (Tilawa v2)* in onboarding.
- **Deterministic Demo Mode (No Mic Required)**: Choose *Demo Replay (No Mic)* to step through Surah Al-Fatiha, Al-Ikhlas → Al-Falaq, or Ayat al-Kursi (2:255) in XR or Desktop Companion.
- **Developer Telemetry Inspector**: Press `Shift+D` (or open `https://localhost:8081/?debug=1`).

### Run Local Laptop Companion (Optional Headset Fallback)
```bash
pnpm dev:companion
```
Starts the local `@tilawa/core/node` WebSocket `v1.0.0` server on port `8787` and prints your LAN URL (`ws://<laptop-ip>:8787`) for Meta Quest Browser.

See [`docs/QUEST_TESTING.md`](./docs/QUEST_TESTING.md) for Meta Quest passthrough setup, USB ADB forwarding, remote DevTools, and first-person recording instructions.

---

## Verification Commands

```bash
pnpm check                 # Build + Typecheck + ESLint (w/ architectural boundaries) + Vitest
pnpm eval:deterministic    # Run 14-scenario deterministic evaluation suite & write benchmark reports
```

Latest evaluation results are published in [`docs/evaluation/BENCHMARK_REPORT.md`](./docs/evaluation/BENCHMARK_REPORT.md) and [`docs/evaluation/benchmark-latest.json`](./docs/evaluation/benchmark-latest.json).

---

## Provenance, Licensing & Acknowledgements

Full dataset checksums and attributions are recorded in [`assets/quran/PROVENANCE.md`](./assets/quran/PROVENANCE.md) and [`assets/quran/dataset-manifest.json`](./assets/quran/dataset-manifest.json).

- **Recognition Engine**: [Tilawa (tilawa.dev)](https://tilawa.dev/) (`@tilawa/core@2.1.0`, `yazinsai/tilawa`) — Code: MIT License; Pre-trained ONNX model weights: CC BY 4.0 (*Attribution: "Tilawa (tilawa.dev)"*).
- **Canonical Uthmani Text**: Tanzil Uthmani Hafs (CC BY 3.0 verbatim non-modification, https://tanzil.net) via `quran-transcript 0.6.4` (MIT) and `@tilawa/core/assets/ref-v3.json`, verified 1-to-1 across all 6,236 ayahs.
- **Surah Metadata & English Translations**: Quran Foundation / Quran.com API v4 (`Saheeh International` primary non-commercial attribution; `M.M. Pickthall` built-in Public Domain alternative). No LLM-generated translations.
- **Typography**: `Amiri Quran` (SIL OFL 1.1, Khaled Hosny) & `Inter` (SIL OFL 1.1, Rasmus Andersson).
- **WebXR Stack**: React Three Fiber, `@react-three/xr` (`pmndrs/xr`), and Meta Quest WebXR patterns (`meta-quest/webxr-first-steps-react`).
- **Ruyah Source Code**: MIT License (`LICENSE`).
