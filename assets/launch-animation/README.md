# Ruyah launch animation

10 s, 1920×1080, 24 FPS startup logo reveal. Pure black and white, rendered on a
320×180 pixel grid and scaled 6× with no smoothing. Motion steps at 12 FPS on a 120 BPM grid.

| Time | Phase |
| --- | --- |
| 0–1.5 s | Wordmark reveal |
| 1.5–3 s | Contraction |
| 3–4.5 s | Transformation into the logo (pixels rearrange) |
| 4.5–9 s | Loading loop with mascot blinks (4 s period) |
| 9–10 s | Final still hold |

`window.renderAt(t)` is a pure function of time (seeded, no timers). The intro and loop are
separate, so the app can leave the loop at any moment (`liveBits(t, initDoneAt)`).

## Use

- `src/ruyah.ts` – DOM-free core (`introBits`, `loopBits`, `finalBits`, `timelineBits`, `liveBits`).
- `src/canvas.ts` – `createRenderer(canvas)` draws a frame at 6× scale.
- `ruyah.html` – self-contained build with the reference logo embedded.
- `ruyah.mp4` – exported video.

```bash
npm install
npm run typecheck   # strict TypeScript
npm run build       # regenerate ruyah.html
npm run contact     # build, QA checks, contact sheet
npm run render      # build, QA checks, export + verify ruyah.mp4
```

Needs Node 22+ (runs `.ts` directly), Playwright Chromium and ffmpeg (via `ffmpeg-static`).
This folder is intentionally outside the pnpm workspace and uses its own `package-lock.json`.
