<div align="center">

<br />

<img src="apps/web/public/icons/ruyah-logo.png" alt="Ruyah pixel mark" width="180" />

<br />
<br />

# RUYAH · رؤية

### Tarteel — but Spatial, Offline-First, and Immersive.

*Follow and understand live Qur'an recitation hands-free across Meta Quest Passthrough, Apple Vision Pro, and Desktop.*

<br />

[![Live App](https://img.shields.io/badge/LAUNCH%20LIVE%20APP-ruyah--sigma.vercel.app-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://ruyah-sigma.vercel.app)
[![Ruyah CI](https://img.shields.io/github/actions/workflow/status/amaarsyed/ruyah/ci.yml?branch=main&style=for-the-badge&label=CI&color=111111&logo=github)](https://github.com/amaarsyed/ruyah/actions)
[![TypeScript](https://img.shields.io/badge/100%25%20TypeScript-Strict-111111?style=for-the-badge&logo=typescript&logoColor=white)](#repository-guide)
[![Tilawa v3](https://img.shields.io/badge/Tilawa%20v3-On--Device%20WASM-111111?style=for-the-badge)](https://tilawa.dev)
[![Quran Foundation API](https://img.shields.io/badge/Quran%20Foundation%20API-%40quranjs%2Fapi-111111?style=for-the-badge)](https://quran.foundation)

<br />

[**Try Live Demo**](https://ruyah-sigma.vercel.app) · [**Why Ruyah**](#why-ruyah) · [**Live Previews**](#inside-ruyah) · [**Viewing Modes**](#three-spatial-viewing-modes) · [**Headset Guide**](#try-it-in-30-seconds) · [**Architecture**](#architecture) · [**Quick Start**](#local-development)

<br />

> **Ramadan Global Buildathon Submission Note:**  
> *Had a final exam tomorrow and still shipped this submission — and only had a Meta Quest on hand for hardware prototyping (with visionOS Safari optimizations ready for Apple Vision Pro, and lightweight AR glasses as our long-term vision).* 😅

</div>

---

## Why Ruyah

Ramadan is a time to reconnect yourself with the Qur'an. Yet following live recitations, understanding their meaning in real time, and maintaining a consistent relationship with the Qur'an can be challenging — especially when you have to constantly look down at a phone or jump between apps.

**That's why we built Ruyah (`رؤية`) — Tarteel, but Spatial and Immersive.**

Ruyah brings **canonical Uthmani Arabic text**, **synchronized on-device recitation tracking**, **live word-by-word transliteration & meaning**, and **verified English translations** into one calm, frameless spatial experience suspended right in front of you — so you can stay present with the recitation without ever switching devices.

- **Built for learners & listeners:** Designed for non-Arabic speakers, students of Hifz, new Muslims, and anyone looking to deepen their relationship with the Qur'an — whether listening to a favorite reciter, revising memorized verses, or studying translations at home.
- **Zero-container spatial design:** Inspired by Apple visionOS and cinema subtitles — pure monochrome black-and-white typography with authentic self-hosted `Amiri Quran` calligraphy, Apple SF Pro translations, and dual-pass optical shadows that float transparently in passthrough air with zero distracting borders.
- **Strictly offline-first & privacy-respecting:** On-device microphone recognition runs inside a Web Worker via **Tilawa v3** (`@tilawa/core@2.4.0`, zero audio ever leaves your device or gets recorded), paired with a bundled 6,236-ayah canonical dataset and server-side **Quran Foundation API** (`@quranjs/api`) word-by-word enrichment.
- **Respectful scope:** We intentionally focused on recitation, reflection, listening, and memorization **outside of formal prayer**, respecting differences in Islamic jurisprudence surrounding technology during *salah*.

---

## Inside Ruyah

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/preview-home.png" alt="Ruyah minimal monochrome Home screen with live spatial preview" width="100%" />
      <br />
      <sub><strong>1. Calm Spatial Home</strong> — Borderless monochrome interface, live interactive Uthmani preview, top-right Settings modal, and one-tap VR / Passthrough launch.</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/preview-vr-frameless.png" alt="Frameless transparent 3D VR Follow-Along overlay with authentic Amiri Quran calligraphy" width="100%" />
      <br />
      <sub><strong>2. Frameless 3D VR / Passthrough Overlay</strong> — Strictly upright, zoomed-in, zero container box, pure white active-word underline spotlight, and Apple SF Pro meaning.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/assets/preview-word-by-word.png" alt="Live Quran Foundation API word-by-word transliteration and meaning beneath active Arabic word" width="72%" />
      <br />
      <sub><strong>3. Live Word-by-Word Meaning via Quran Foundation API</strong> — As each word illuminates (<code>رَبِّ</code>), Ruyah whispers its scholar-reviewed pronunciation &amp; meaning (<code>rabbi · the Lord</code>) right above the full verse translation — with instant offline fallback.</sub>
    </td>
  </tr>
</table>

---

## Three Spatial Viewing Modes

Ruyah adapts to how you listen and learn — all three modes consume one shared `PresentationState` and support **Arabic + English**, **Arabic Only**, or **Translation Only**, plus **Transparent**, **Soft Mist**, or **Framed** backdrop styles:

| Mode | Best For | What Appears in Space |
| :--- | :--- | :--- |
| **`01 · Ambient`** | Lightweight AR glasses & minimal passthrough | Only the current ayah, active-word spotlight, word gloss, and optional translation. Minimal visual footprint. |
| **`02 · Follow-Along`** | Deep reading & Hifz revision | Previous ayah, prominent current ayah with pure white active-word underline, upcoming ayah preview, and ayah progress hairline. |
| **`03 · Translation`** | Non-Arabic speakers & reflective listening | Verified English translation prominently centered in Apple SF Pro, with authentic Uthmani Arabic above and translator attribution below. |

<details>
<summary><strong>Explore Spatial Comfort, Accessibility &amp; Anchoring Controls</strong></summary>

<br />

Open the **Settings gear icon** (top-right on Home) to customize and auto-save your spatial setup locally on your headset or browser:

- **VR Backdrop:** `TRANSPARENT` (100% frameless `alpha = 0` air with dual-pass optical shadows — default), `SOFT MIST` (edge-less radial feather for sunlit rooms), or `FRAMED BOX` (obsidian monochrome card with pixel corner pips).
- **Anchoring:** `SOFT HEAD-FOLLOW` (gently tracks head yaw beyond a 12° deadzone and downward gaze pitch so looking down keeps the verse close and upright — zero backward lectern tilt) or `WORLD-LOCKED`.
- **Virtual Distance & Scale:** Tunable `0.85 m – 2.20 m` (default `1.15 m`), vertical offset `-18° .. +8°`, and overlay scale `75% – 140%`.
- **Accessibility:** High-contrast pure monochrome palette, authentic RTL `Amiri Quran` shaping with full diacritics, `Reduced Motion` toggle, ARIA live region announcements, and `>= 48px` eye-gaze/pinch targets. Further accessibility and device compatibility testing is planned.

</details>

---

## Try It in 30 Seconds

**No installation required:** open **[https://ruyah-sigma.vercel.app](https://ruyah-sigma.vercel.app)** directly in any modern browser, Meta Quest Browser, or Apple Vision Pro Safari.

- **Instant Demo (No Mic Needed):** Pick **`02 FOLLOW-ALONG`** → click **`TRY DEMO`** (VR icon) to watch live deterministic Surah Al-Fatihah tracking, word-by-word highlighting, and Quran Foundation glosses immediately.
- **Live Recitation:** Click **`ENTER PASSTHROUGH (AR)`** (Quest), **`FLOATING WINDOW (PASSTHROUGH)`** (Vision Pro), or **`DESKTOP`**, allow microphone access, and recite any ayah continuously for ~2 seconds to lock canonical Uthmani text hands-free.

<details>
<summary><strong>Device-Specific Guides (Meta Quest · Apple Vision Pro · Desktop)</strong></summary>

<br />

### Meta Quest (Quest 3 / 3S / Pro / 2)
1. Open **Meta Quest Browser** and go to **https://ruyah-sigma.vercel.app** (supports PWA installation to your Quest App Library).
2. Tap **`■ ENTER PASSTHROUGH (AR)`** for transparent floating subtitles directly over your real room, or **`IMMERSIVE VR`** for the quiet twilight sanctuary.
3. Keep **`TILAWA V3 LITE · 24MB`** selected in Settings for smooth on-device XR2 performance, or pair with the optional laptop companion (`pnpm dev:companion`).
4. See [docs/QUEST_TESTING.md](docs/QUEST_TESTING.md) for LAN HTTPS / ADB port-forwarding and first-person recording steps.

### Apple Vision Pro (visionOS Safari)
1. Open **Safari** on visionOS and visit **https://ruyah-sigma.vercel.app**.
2. Ruyah automatically detects visionOS capabilities and surfaces:
   - **`■ FLOATING WINDOW (PASSTHROUGH)`** — a frameless spatial window you can resize into a wide cinema subtitle strip (`@media (max-height: 460px)`) and pin anywhere in your room.
   - **`IMMERSIVE SPACE (VR)`** — WebXR `immersive-vr` with **1.35× micro-OLED texture scaling** and a **3D look-and-pinch (`transient-pointer`) control bar** (`Recenter`, `Mode`, `Pause`, `Exit`).
3. Uses a same-origin static AudioWorklet (`/audio/ruyah-capture-worklet.js`), self-hosted `AmiriQuran-Regular.woff2`, and automatic single-threaded WebKit WASM fallback under `COEP: require-corp`.

### Desktop & Hackathon Presentation Mode
- Open **https://ruyah-sigma.vercel.app** and click **`DESKTOP`** for a 1:1 frameless monochrome view.
- Keyboard shortcuts: `M` cycles viewing modes · `R` recenters spatial anchor · `Esc` exits session · **`Shift + D`** (or `?debug=1`) opens the internal ML Telemetry & Runtime Inspector.

</details>

---

## Architecture

Ruyah strictly decouples on-device audio capture, ML recognition, canonical Qur'an resolution, temporal state reconciliation, and spatial rendering — so the exact same intelligence core powers Meta Quest WebXR, Apple Vision Pro, Desktop, and future lightweight AR glasses.

```mermaid
flowchart LR
    Mic["Microphone\n(Static AudioWorklet · Lossless PCM)"] --> Worker["Inference Worker\n(Tilawa v3 · @tilawa/core@2.4.0\n24MB Lite / 65MB Full · WASM)"]
    Demo["Deterministic Replay /\nLAN Companion WS"] --> Orch
    Worker --> Orch["Recitation Runtime Orchestrator\n10-State FSM + Temporal Reconciler\n(Holds Verified Ayah on Uncertainty)"]
    Orch --> Quran["Canonical Qur'an Resolver\n(6,236 Offline Uthmani Ayahs)"]
    Quran --> QF["Quran Foundation API Proxy\n(/api/quran/ayah · @quranjs/api/server\nLive Word-by-Word Gloss · Offline Safe)"]
    QF --> State["Shared PresentationState"]
    State --> XR["WebXR 3D Renderer\n(Quest Passthrough · Vision Pro VR)"]
    State --> Desk["Desktop & Vision Pro\nFloating Window View"]
    State --> A11y["ARIA Live Region &\nShift+D ML Inspector"]
```

<details>
<summary><strong>View Static Architecture Diagram, Runtime Guarantees &amp; Repository Map</strong></summary>

<br />

![Ruyah system architecture](docs/assets/architecture.png)

[Open editable diagram in tldraw](https://www.tldraw.com/f/M-ypEHAsn92okc3oeq-6R) · [Read full Architecture doc](ARCHITECTURE.md)

### Core Engineering Guarantees
- **Never displays raw ASR Arabic:** Recognition only identifies `(surahId, ayahId, wordIndex)`. Displayed Qur'an text always comes immutably from the verified canonical dataset.
- **Temporal State Reconciliation:** Isolates `lastConfirmedPosition` from speculative candidates, rejects out-of-order/stale timestamps, prevents single-frame false verse jumps, and holds the last verified ayah during pauses or uncertainty.
- **100% TypeScript Monorepo:** Strictly enforced ESLint architectural boundaries guarantee zero React/Three.js imports inside audio, recognition, Qur'an, or runtime packages.

### Repository Guide

| Path | Responsibility |
| :--- | :--- |
| [`api/quran/`](api/quran) | Server-side Vercel Functions (`/api/quran/status`, `/api/quran/ayah`) powered by `@quranjs/api/server` (OAuth2 credentials strictly server-side) |
| [`apps/web`](apps/web) | Home screen, Settings modal, Desktop/Vision Pro floating window, WebXR entry, PWA Service Worker (`ruyah-offline-v3`), and Shift+D Inspector |
| [`apps/companion`](apps/companion) | Optional Node.js laptop inference server (`Tilawa v3`) streaming structured recitation events over a reconnectable WebSocket protocol |
| [`packages/audio`](packages/audio) | Lossless native-rate `AudioWorklet` capture, bounded ring buffer, and Safari/visionOS `AudioContext` recovery |
| [`packages/recognition`](packages/recognition) | `Tilawa v3` Web Worker adapter with automatic crash recovery, WebKit single-threaded WASM fallback, companion WS client, and deterministic replay |
| [`packages/runtime`](packages/runtime) | Typed 10-state FSM (`UNINITIALIZED → TRACKING → UNCERTAIN → RESYNCHRONIZING`) and temporal reconciler |
| [`packages/quran`](packages/quran) | Offline canonical Uthmani Hafs resolver (114 surahs, 6,236 ayahs, verified translations, Bismillah & alignment validation) |
| [`packages/spatial`](packages/spatial) | React Three Fiber / WebXR scene, upright gaze-pitch anchoring, transparent 3D launch splash, and 3D look-and-pinch `SpatialControlBar` |
| [`packages/design-system`](packages/design-system) | Frameless optical shadow canvas renderer, RTL Arabic word-span measurement, monochrome tokens, and micro-OLED DPI scaling |
| [`packages/telemetry`](packages/telemetry) & [`packages/evaluation`](packages/evaluation) | P50/P95/P99 latency instrumentation and 14-scenario deterministic evaluation suite |

</details>

---

## Verified Benchmarks & Quality Gates

All quality checks run automatically on every push in [GitHub Actions CI](https://github.com/amaarsyed/ruyah/actions):

| Verification Gate | Result |
| :--- | :--- |
| **TypeScript Build (`pnpm build`)** | 11 / 11 workspace packages compiled (`0` errors, `0` tracked `.js` source files) |
| **Strict Typecheck (`pnpm typecheck`)** | Workspaces + scripts + Vercel `/api/quran/*.ts` (`0` errors) |
| **Lint & Architectural Boundaries (`pnpm lint`)** | `0` errors across all packages, apps, scripts, and API routes |
| **Unit & Integration Tests (`pnpm test`)** | **25 / 25 passed** across 9 test suites (Tilawa v3 contract, audio continuity, worker crash recovery, reconciler, anchoring, frameless canvas, Vision Pro detection, Companion WS, PWA manifest) |
| **Deterministic Evaluation (`pnpm eval:deterministic`)** | **14 / 14 scenarios passed** · `100%` ayah accuracy · `100%` word alignment · `0` false verse transitions · `0` canonical mapping errors |

> Full machine-readable and human-readable reports: [BENCHMARK_REPORT.md](docs/evaluation/BENCHMARK_REPORT.md) · [benchmark-latest.json](docs/evaluation/benchmark-latest.json).

---

## Local Development

Requires **Node.js 22** and **pnpm 10**.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

Open **[http://localhost:8081](http://localhost:8081)** (or run `pnpm dev:https` for LAN HTTPS access from a Meta Quest headset).

<details>
<summary><strong>Optional: Enable Live Quran Foundation API Locally &amp; Companion Server</strong></summary>

<br />

### 1. Server-Side Quran Foundation API (Optional — Works 100% Offline Without It)
Create a gitignored `.env.local` in the repository root with your credentials from the [Quran Foundation Developer Console](https://dev-console.quran.foundation/projects/new):

```bash
QURAN_FOUNDATION_CLIENT_ID=your-client-id
QURAN_FOUNDATION_CLIENT_SECRET=your-client-secret
# Use "prelive" (Surahs 1-2) or "production" (all 114 Surahs)
QURAN_FOUNDATION_ENV=production
```

Vite's dev middleware and Vercel's `/api/quran/*` functions automatically read these server-side without ever exposing the secret to the browser.

### 2. Optional Laptop Companion Server
Offload inference from constrained headsets to a laptop over LAN WebSocket:

```bash
pnpm dev:companion
```

### 3. Verification Commands
```bash
pnpm check                 # Build + typecheck + lint + unit & integration tests
pnpm eval:deterministic    # Run 14-scenario deterministic tracking evaluation
```

</details>

---

## Built With & Acknowledgements

- **[Quran Foundation API](https://quran.foundation) (`@quranjs/api`)** — Scholar-reviewed Uthmani script and live word-by-word transliteration & English meaning via server-side OAuth2.
- **[Tilawa v3](https://tilawa.dev) (`@tilawa/core@2.4.0`)** — On-device Qur'an verse & phoneme recognition engine (`24MB` Lite / `65MB` Full) powering offline recitation tracking.
- **Canonical Qur'an Data & Typography** — Verified Uthmani Hafs text (Tanzil / QUL), Saheeh International & M. M. Pickthall translations, and self-hosted **Amiri Quran** (SIL OFL 1.1) paired with Apple SF Pro. See [dataset provenance & attributions](assets/quran/PROVENANCE.md) and [dataset manifest](assets/quran/dataset-manifest.json).
- **Spatial & Web Stack** — React, TypeScript, Vite, Three.js, React Three Fiber, React Three XR, Zustand, ONNX Runtime Web, and custom Ruyah monochrome pixel-art branding.
- **Hardware & Video Demo** — Prototyped on **Meta Quest** VR/MR passthrough (with Apple Vision Pro visionOS Safari optimizations built in, and lightweight AR glasses as our long-term horizon); demo video produced with **Swift, Core Graphics, and FFmpeg**.

---

<div align="center">
  <sub>Licensed under <a href="LICENSE">MIT</a> · Built for the Ramadan Global Buildathon</sub>
</div>
