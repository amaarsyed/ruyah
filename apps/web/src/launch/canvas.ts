/**
 * Canvas presenter: draws 320x180 frames from ./ruyah.ts onto a canvas,
 * scaled with imageSmoothingEnabled = false (6x → 1920x1080 by default).
 */
import {
  type Bits,
  GRID_W,
  GRID_H,
  OUTPUT_W,
  OUTPUT_H,
  finalBits,
  introBits,
  liveBits,
  loopBits,
  timelineBits,
} from "./ruyah";

export interface RuyahRenderer {
  /** Draw a raw 320x180 frame. */
  present(bits: Bits): void;
  /** 10 s master timeline (video). */
  renderAt(t: number): void;
  /** Introductory reveal, t in [0, 4.5). */
  introAt(t: number): void;
  /** Seamless loading loop, tau = seconds since the loop started. */
  loopAt(tau: number): void;
  /** Exact static mark. */
  finalFrame(): void;
  /** Intro → loop → static mark from the instant initialization completes. */
  renderLive(t: number, initDoneAt: number | null): void;
}

const WHITE = 0xffffffff,
  BLACK = 0xff000000,
  TRANSPARENT = 0x00000000; // little-endian RGBA

export interface RuyahRendererOptions {
  /** When true (default), background pixels have alpha = 0 for VR passthrough & transparent overlays. */
  readonly transparent?: boolean;
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  outW: number = OUTPUT_W,
  outH: number = OUTPUT_H,
  options: RuyahRendererOptions = {},
): RuyahRenderer {
  const bgPixel = (options.transparent ?? true) ? TRANSPARENT : BLACK;
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  const grid = document.createElement("canvas");
  grid.width = GRID_W;
  grid.height = GRID_H;
  const gctx = grid.getContext("2d");
  if (!ctx || !gctx) throw new Error("Ruyah: 2D canvas context unavailable");
  const image = gctx.createImageData(GRID_W, GRID_H);
  const px32 = new Uint32Array(image.data.buffer);

  const present = (bits: Bits): void => {
    for (let i = 0; i < bits.length; i++) px32[i] = bits[i] ? WHITE : bgPixel;
    gctx.putImageData(image, 0, 0);
    ctx.clearRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(grid, 0, 0, outW, outH);
  };

  return {
    present,
    renderAt: (t) => present(timelineBits(t)),
    introAt: (t) => present(introBits(t)),
    loopAt: (tau) => present(loopBits(tau)),
    finalFrame: () => present(finalBits()),
    renderLive: (t, initDoneAt) => present(liveBits(t, initDoneAt)),
  };
}

export interface ReferenceCheck {
  /** Intersection-over-union of the rebuilt mark and the reference artwork. */
  iou: number;
  /** [x, y, w, h] of the mark on the 320x180 grid. */
  logoBox: [number, number, number, number];
  /** [x, y, w, h] of the artwork in the reference image's pixels. */
  referenceBox: [number, number, number, number];
}

/** QA: compare the rebuilt mark with the supplied reference logo image. */
export async function referenceCheck(img: HTMLImageElement): Promise<ReferenceCheck> {
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const x = c.getContext("2d");
  if (!x) throw new Error("Ruyah: 2D canvas context unavailable");
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const on = (i: number): boolean => d[i * 4]! > 128;

  let x0 = c.width,
    x1 = -1,
    y0 = c.height,
    y1 = -1;
  for (let y = 0; y < c.height; y++)
    for (let xx = 0; xx < c.width; xx++)
      if (on(y * c.width + xx)) {
        x0 = Math.min(x0, xx);
        x1 = Math.max(x1, xx);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }

  const logo = finalBits();
  let lx0 = GRID_W,
    lx1 = -1,
    ly0 = GRID_H,
    ly1 = -1;
  for (let y = 0; y < GRID_H; y++)
    for (let xx = 0; xx < GRID_W; xx++)
      if (logo[y * GRID_W + xx]) {
        lx0 = Math.min(lx0, xx);
        lx1 = Math.max(lx1, xx);
        ly0 = Math.min(ly0, y);
        ly1 = Math.max(ly1, y);
      }

  const lw = lx1 - lx0 + 1,
    lh = ly1 - ly0 + 1,
    rw = x1 - x0 + 1,
    rh = y1 - y0 + 1;
  let inter = 0,
    uni = 0;
  for (let y = 0; y < rh; y++)
    for (let xx = 0; xx < rw; xx++) {
      const a = on((y0 + y) * c.width + x0 + xx);
      const b =
        logo[(ly0 + Math.floor((y * lh) / rh)) * GRID_W + lx0 + Math.floor((xx * lw) / rw)] === 1;
      if (a && b) inter++;
      if (a || b) uni++;
    }
  return { iou: inter / uni, logoBox: [lx0, ly0, lw, lh], referenceBox: [x0, y0, rw, rh] };
}
