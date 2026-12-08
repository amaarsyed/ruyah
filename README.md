# Ruyah

Ruyah is an offline-first companion for following live Qur’an recitation on Meta Quest or in a desktop browser. It tracks the recitation locally and shows the corresponding Uthmani Arabic, with optional word highlighting and an English translation.

On Quest, you can read in mixed-reality passthrough or in an immersive VR space. Choose **Ambient**, **Follow-Along**, or **Translation** to change what appears while you listen.

## Demo

<!-- Add the demo GIF at docs/assets/ruyah-demo.gif, then move the image line out of this comment.
![Ruyah demo](docs/assets/ruyah-demo.gif)
-->

## Quick start

Use Node.js 22 (the version used in CI) and pnpm 10.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open [https://localhost:8081](https://localhost:8081). For a quick tour, select **Demo Replay (No Mic)** and enter the desktop view. Try Al-Fatiha, Al-Ikhlas → Al-Falaq, or Ayat al-Kursi (2:255). For live recitation, select **On-Device Mic (Tilawa v2)** and allow microphone access.

On Meta Quest, open the HTTPS app in Quest Browser using your computer’s LAN address or ADB port forwarding. See the [Meta Quest setup and recording guide](docs/QUEST_TESTING.md) for steps.

## Architecture

![Ruyah architecture. The microphone via Tilawa, the laptop companion via WebSocket, and demo replay feed recognition events into the runtime. The runtime reads Qur’an text and translations and publishes a shared presentation state for Quest and desktop.](docs/assets/architecture.png)

[Open the editable diagram in tldraw](https://www.tldraw.com/f/M-ypEHAsn92okc3oeq-6R)

1. **Recognize recitation.** The browser resamples microphone audio to 16 kHz mono and runs Tilawa in a Web Worker. Tilawa uses WebGPU with a WASM fallback. Demo replay and the optional laptop companion provide recognition events through the same adapter interface.
2. **Resolve the text.** The runtime checks each reported position and holds the last confirmed ayah when tracking is uncertain. It looks up the Arabic text and selected translation in the bundled canonical dataset.
3. **Render a shared state.** The runtime publishes one `PresentationState` for the Quest WebXR overlay, the desktop view, and the accessible live region.

See [Architecture](ARCHITECTURE.md) for runtime states and the companion protocol.

## Repository guide

| Path                                                                                                                     | Role                                                             |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| [`apps/web`](apps/web)                                                                                                   | Onboarding, desktop view, and WebXR entry point                  |
| [`packages/audio`](packages/audio) and [`packages/recognition`](packages/recognition)                                    | Mic capture, Tilawa worker, and recognition adapters             |
| [`packages/runtime`](packages/runtime), [`packages/quran`](packages/quran), and [`packages/protocol`](packages/protocol) | Recitation tracking, canonical text lookup, and shared contracts |
| [`packages/spatial`](packages/spatial) and [`packages/design-system`](packages/design-system)                            | WebXR rendering, anchoring, and Arabic layout                    |
| [`apps/companion`](apps/companion)                                                                                       | Optional Node.js inference and LAN WebSocket server              |

The companion server starts with `pnpm dev:companion` after a build and listens on port `8787` by default. The CLI starts the server and inference session. Live laptop audio requires a PCM source feeding `pushPcm16k`.

## Development

- `pnpm check` builds the workspace and runs type checks, lint, and tests.
- `pnpm eval:deterministic` runs the recorded-event evaluation suite. Results are available in the [benchmark report](docs/evaluation/BENCHMARK_REPORT.md) and [JSON output](docs/evaluation/benchmark-latest.json).
- Press **Shift+D** or append `?debug=1` in the app to open the developer inspector.

## Data and licensing

Ruyah uses Tanzil’s Uthmani Hafs text, Saheeh International and M. M. Pickthall translations, and the [Tilawa recognition engine](https://tilawa.dev/). See the [dataset provenance and attributions](assets/quran/PROVENANCE.md), the [dataset manifest](assets/quran/dataset-manifest.json), and the [source code license](LICENSE).

Ruyah is designed for listening, learning, and recitation gatherings. It makes no religious rulings regarding use during congregational prayer.
