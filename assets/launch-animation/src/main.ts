/**
 * Browser entry for ruyah.html: exposes window.renderAt / window.Ruyah and,
 * unless ?capture is in the URL, a preview driver.
 *
 *   ruyah.html          10 s master timeline, looping
 *   ruyah.html?live     intro → loading loop; click / any key = "init complete"
 *   ruyah.html?capture  no driver; frames are driven by renderAt(t) only
 */
import * as core from './ruyah.ts';
import { type ReferenceCheck, type RuyahRenderer, createRenderer, referenceCheck } from './canvas.ts';

export interface RuyahApi extends RuyahRenderer {
  readonly WIDTH: number;
  readonly HEIGHT: number;
  readonly SCALE: number;
  readonly STEP_FPS: number;
  readonly BPM: number;
  readonly DURATION: number;
  readonly INTRO_END: number;
  readonly LOOP_PERIOD: number;
  readonly TIMELINE_LOOP_END: number;
  readonly SEED: number;
  /** Raw 320x180 frame of the master timeline (for tests). */
  bitsAt(t: number): core.Bits;
  /** Raw 320x180 frame of the live sequence (for tests). */
  liveBitsAt(t: number, initDoneAt: number | null): core.Bits;
  /** Compare the rebuilt mark with the embedded reference logo. */
  referenceCheck(): Promise<ReferenceCheck>;
  /** Seeded PRNG; unused by the choreography. */
  random(): number;
}

declare global {
  interface Window {
    renderAt(t: number): void;
    Ruyah: RuyahApi;
  }
}

const canvas = document.getElementById('ruyah');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Ruyah: #ruyah canvas not found');
const renderer = createRenderer(canvas);

window.renderAt = renderer.renderAt;
window.Ruyah = Object.freeze({
  ...renderer,
  WIDTH: core.GRID_W,
  HEIGHT: core.GRID_H,
  SCALE: core.SCALE,
  STEP_FPS: core.STEP_FPS,
  BPM: core.BPM,
  DURATION: core.DURATION,
  INTRO_END: core.INTRO_END,
  LOOP_PERIOD: core.LOOP_PERIOD,
  TIMELINE_LOOP_END: core.TIMELINE_LOOP_END,
  SEED: core.SEED,
  bitsAt: core.timelineBits,
  liveBitsAt: core.liveBits,
  referenceCheck: () => {
    const img = document.getElementById('ruyah-reference');
    if (!(img instanceof HTMLImageElement)) return Promise.reject(new Error('reference image missing'));
    return referenceCheck(img);
  },
  random: core.mulberry32(core.SEED),
});

// Preview driver: only reads the clock and calls the pure render functions;
// no animation state accumulates.
const params = new URLSearchParams(location.search);
renderer.renderAt(0);
if (!params.has('capture')) {
  const origin = performance.now();
  const live = params.has('live');
  let initDoneAt: number | null = null; // an input event, not an animation counter
  if (live) {
    const done = (): void => {
      if (initDoneAt === null) initDoneAt = (performance.now() - origin) / 1000;
    };
    addEventListener('keydown', done);
    addEventListener('pointerdown', done);
  }
  const tick = (now: number): void => {
    const t = (now - origin) / 1000;
    if (live) renderer.renderLive(t, initDoneAt);
    else renderer.renderAt(t % core.DURATION);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
