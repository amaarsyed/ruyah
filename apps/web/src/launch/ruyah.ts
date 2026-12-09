/**
 * RUYAH — boot sequence / loading mark. Pure, DOM-free frame generator.
 *
 * Every function here is a pure function of time: the same t always yields
 * the same pixels. No timers, no mutable animation state.
 *
 * Frames are 320x180 grids (`Bits`, 1 byte per pixel, 1 = white) meant to be
 * scaled 6x to 1920x1080 with nearest-neighbour sampling. Motion is stepped at
 * 12 FPS on an implied 120 BPM grid (one beat = 0.5 s).
 *
 * Timeline:
 *   0.00 – 1.50  wordmark builds centre-out at 6 px cells, then rests
 *   1.50 – 3.00  two beat-locked contraction pulses, 6 → 5 → 4 px cells
 *   3.00 – 4.25  columns squeeze into the mark, sort vertically, lock
 *   4.50 →       seamless 4 s loading loop (mascot blinks)
 *   exit         static mark, immediately
 */

export const GRID_W = 320;
export const GRID_H = 180;
export const SCALE = 6;
export const OUTPUT_W = GRID_W * SCALE; // 1920
export const OUTPUT_H = GRID_H * SCALE; // 1080
export const STEP_FPS = 12;
export const BPM = 120;
export const INTRO_END = 4.5;
export const LOOP_PERIOD = 4.0;
export const TIMELINE_LOOP_END = 9.0;
export const DURATION = 10.0;
export const SEED = 0x52555941; // "RUYA"

/** A 320x180 frame, row-major, 1 byte per grid pixel: 1 = #FFFFFF, 0 = #000000. */
export type Bits = Uint8Array;
type Mask = Uint8Array; // 4x4 cell mask

const W = GRID_W,
  H = GRID_H;
const CX = 160,
  CY = 90; // optical centre of the canvas

/** Integer 12 FPS step index for a time in seconds (epsilon guards float error). */
const stepOf = (t: number): number => Math.floor(t * STEP_FPS + 1e-9);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Cubic in-out: deliberate acceleration, controlled deceleration, no overshoot. */
const easeInOut = (p: number): number =>
  p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
const snap = (v: number): number => Math.floor(v + 0.5);

/**
 * Seeded PRNG (mulberry32). The choreography is fully deterministic and draws
 * no random numbers; any future variation must come from here.
 */
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Glyphs, traced from the reference artwork. 1 cell = 1 grid unit.
// The R is the exact R of the reference logo; U, Y, A, H are traced from the
// reference wordmark, which uses the same 10-row, 3-cell-stem system.
// ---------------------------------------------------------------------------
type GlyphName = "R" | "U" | "Y" | "A" | "H" | "M";
const GLYPHS: Readonly<Record<GlyphName, readonly string[]>> = {
  R: [
    "#######..",
    "########.",
    "###..###.",
    "###..###.",
    "########.",
    "#######..",
    "#######..",
    "###.####.",
    "###..####",
    "###...###",
  ],
  U: [
    "###..###",
    "###..###",
    "###..###",
    "###..###",
    "###..###",
    "###..###",
    "########",
    "########",
    ".######.",
    ".######.",
  ],
  Y: [
    "###..###",
    "###..###",
    "########",
    "########",
    ".######.",
    ".######.",
    "..####..",
    "..####..",
    "..####..",
    "..####..",
  ],
  A: [
    ".######.",
    "########",
    "###..###",
    "###..###",
    "########",
    "########",
    "########",
    "###..###",
    "###..###",
    "###..###",
  ],
  H: [
    "###..###",
    "###..###",
    "###..###",
    "########",
    "########",
    "########",
    "########",
    "###..###",
    "###..###",
    "###..###",
  ],
  // Square-eyed mascot: 10x10, 2x2 eyes with equal 2-cell margins.
  M: [
    "##########",
    "##########",
    "##..##..##",
    "##..##..##",
    "##########",
    "##########",
    "##########",
    "##########",
    "##########",
    "##########",
  ],
};
const bits = (rows: readonly string[]): number[][] =>
  rows.map((r) => Array.from(r, (c) => (c === "#" ? 1 : 0)));

// Wordmark: R U Y A H, 1-cell letter spacing → 45 x 10 cells.
const WM_COLS = 45,
  WM_ROWS = 10;
const WM: Uint8Array[] = Array.from({ length: WM_ROWS }, () => new Uint8Array(WM_COLS));
const LETTER_OF_COL = new Int8Array(WM_COLS).fill(-1);
{
  let x = 0;
  (["R", "U", "Y", "A", "H"] as const).forEach((ch, i) => {
    const g = bits(GLYPHS[ch]);
    const gw = g[0]!.length;
    for (let r = 0; r < WM_ROWS; r++)
      for (let c = 0; c < gw; c++) {
        WM[r]![x + c] = g[r]![c]!;
        LETTER_OF_COL[x + c] = i;
      }
    x += gw + 1;
  });
}

// Open book, traced at single-pixel resolution (53 x 42 px), mirror symmetric
// about its 3 px spine (column 26). d = distance from the spine.
const BOOK_W = 53,
  BOOK_H = 42;
function bookPixel(r: number, c: number): boolean {
  const d = Math.abs(c - 26);
  if (r <= 4) return d >= 9 && d <= 20; // page tops
  if (r <= 9) return d >= 4 && d <= 26; // upper gutter
  if (r <= 27) return d >= 2 && d <= 26; // page body
  if (r <= 31) return (d >= 2 && d <= 8) || (d >= 21 && d <= 26); // page windows
  if (r === 32) return (d >= 2 && d <= 4) || (d >= 9 && d <= 26); // curve step
  if (r <= 34) return d >= 9 && d <= 26; // curve step
  if (r <= 38) return d >= 2 && d <= 20; // lower pages
  return d <= 5; // spine foot
}

// Final logo layout on the grid (4 px per glyph cell).
// Book 53 | gap 9 | R 36 | gap 8 | mascot 40 → 146 px wide, x 87..232.
// R and mascot occupy the 40 px band y 70..109 (centred on y = 90); the book's
// spine foot hangs 2 px below, as in the reference.
const CELL = 4;
const LX = 87,
  LY = 70;
const R_X = LX + 62,
  M_X = LX + 106;
const EYE = 2 * CELL;
const EYE_XS = [M_X + 2 * CELL, M_X + 6 * CELL] as const;
const EYE_Y = LY + 2 * CELL;

/** Bounding box of the static mark on the 320x180 grid. */
export const LOGO_BOX = Object.freeze({ x: LX, y: LY, w: 146, h: BOOK_H });

const LOGO: Bits = new Uint8Array(W * H);
for (let r = 0; r < BOOK_H; r++)
  for (let c = 0; c < BOOK_W; c++) if (bookPixel(r, c)) LOGO[(LY + r) * W + LX + c] = 1;
for (const [gx, name] of [
  [R_X, "R"],
  [M_X, "M"],
] as const) {
  const g = bits(GLYPHS[name]);
  for (let r = 0; r < 10; r++)
    for (let c = 0; c < g[0]!.length; c++)
      if (g[r]![c])
        for (let y = 0; y < CELL; y++)
          for (let x = 0; x < CELL; x++) LOGO[(LY + r * CELL + y) * W + gx + c * CELL + x] = 1;
}

// ---------------------------------------------------------------------------
// Frame buffer helpers
// ---------------------------------------------------------------------------
/** Fill the half-open rectangle [x0,x1) x [y0,y1), clipped to the grid. */
function fillRect(buf: Bits, x0: number, y0: number, x1: number, y1: number): void {
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(W, x1);
  y1 = Math.min(H, y1);
  for (let y = y0; y < y1; y++) buf.fill(1, y * W + x0, y * W + x1);
}
function stampMask(buf: Bits, x: number, y: number, mask: Mask): void {
  for (let j = 0; j < CELL; j++)
    for (let i = 0; i < CELL; i++)
      if (mask[j * CELL + i]) {
        const px = x + i,
          py = y + j;
        if (px >= 0 && px < W && py >= 0 && py < H) buf[py * W + px] = 1;
      }
}

/**
 * Wordmark at cell size s (px), anchored on the canvas centre. Cell edges are
 * snapped independently, so any s gives seamless, pixel-aligned letterforms.
 */
function drawWordmark(buf: Bits, s: number, rowFilter?: (r: number, k: number) => boolean): void {
  for (let r = 0; r < WM_ROWS; r++) {
    const y0 = snap(CY + (r - 5) * s),
      y1 = snap(CY + (r - 4) * s);
    for (let k = 0; k < WM_COLS; k++) {
      if (!WM[r]![k] || (rowFilter && !rowFilter(r, k))) continue;
      fillRect(buf, snap(CX + (k - 22.5) * s), y0, snap(CX + (k - 21.5) * s), y1);
    }
  }
}

// ---------------------------------------------------------------------------
// Phase 1 (0 – 1.5 s): wordmark build at 6 px cells. Each letter grows from
// its two centre rows outward, one cell row per side per step, decelerating.
// Letters start centre-out on half-beat offsets.
// ---------------------------------------------------------------------------
const BUILD_CELL = 6;
const LETTER_START_STEP = [6, 3, 0, 3, 6] as const; // R U Y A H, in 12 FPS steps
const BUILD_STEPS = [1, 2, 3, 5, 7] as const; // steps at which rows ±1..±5 appear
function buildRows(step: number, letter: number): number {
  const f = step - LETTER_START_STEP[letter]!;
  let n = 0;
  for (const s of BUILD_STEPS) if (f >= s) n++;
  return n;
}

// Phase 2 (1.5 – 3.0 s): two beat-locked contraction pulses, 6 → 5 → 4 px.
// Each pulse eases in and out and lands on a whole-pixel cell on the beat.
function contractionCell(tq: number): number {
  return 6 - easeInOut(clamp01((tq - 1.5) / 0.5)) - easeInOut(clamp01((tq - 2.0) / 0.5));
}

// ---------------------------------------------------------------------------
// Phase 3 (3.0 – 4.5 s): transformation.
// The 41 letter columns of the 4 px wordmark map in order onto the logo's 33
// cell columns. Beat 1: columns slide sideways as rigid strips (merging where
// two land on one). Beat 2: within each column, cells slide vertically to
// their target rows, order-preserving (no crossings), centre-out.
// Beat 3: blocks lock and the book's sub-cell detail stamps in.
// ---------------------------------------------------------------------------
const T0 = 3.0;
const WM4_X = CX - 22.5 * CELL; // 4 px wordmark origin x (70); y origin = LY

interface TargetColumn {
  x: number;
  rows: Map<number, Mask>;
}
interface Mover {
  sx: number;
  tx: number;
  sy: number;
  ty: number;
  mask: Mask;
  delaySteps: number;
}

const TARGET_COLS: TargetColumn[] = [];
for (let bx = 0; bx < Math.ceil(BOOK_W / CELL); bx++) {
  const rows = new Map<number, Mask>();
  for (let by = 0; by < Math.ceil(BOOK_H / CELL); by++) {
    const m: Mask = new Uint8Array(CELL * CELL);
    let any = false;
    for (let j = 0; j < CELL; j++)
      for (let i = 0; i < CELL; i++) {
        const r = by * CELL + j,
          c = bx * CELL + i;
        if (r < BOOK_H && c < BOOK_W && bookPixel(r, c)) {
          m[j * CELL + i] = 1;
          any = true;
        }
      }
    if (any) rows.set(by, m);
  }
  TARGET_COLS.push({ x: LX + bx * CELL, rows });
}
const SOLID: Mask = new Uint8Array(CELL * CELL).fill(1);
for (const [gx, name] of [
  [R_X, "R"],
  [M_X, "M"],
] as const) {
  const g = bits(GLYPHS[name]);
  for (let c = 0; c < g[0]!.length; c++) {
    const rows = new Map<number, Mask>();
    for (let r = 0; r < 10; r++) if (g[r]![c]) rows.set(r, SOLID);
    TARGET_COLS.push({ x: gx + c * CELL, rows });
  }
}

const LETTER_COLS: number[] = [];
for (let k = 0; k < WM_COLS; k++) if (WM.some((row) => row[k])) LETTER_COLS.push(k);
const NT = TARGET_COLS.length;
const GROUPS: number[][] = Array.from({ length: NT }, () => []);
LETTER_COLS.forEach((k, i) => GROUPS[Math.floor((i * NT) / LETTER_COLS.length)]!.push(k));

const MOVERS: Mover[] = [];
TARGET_COLS.forEach(({ x: tx, rows }, j) => {
  const T = [...rows.keys()].sort((a, b) => a - b);
  const cells: Array<[sx: number, row: number]> = [];
  for (const k of GROUPS[j]!)
    for (let r = 0; r < WM_ROWS; r++) if (WM[r]![k]) cells.push([WM4_X + k * CELL, r]);
  const S = [...new Set(cells.map((c) => c[1]))].sort((a, b) => a - b);
  // Vertical phase starts centre-out: 0..2 steps of delay.
  const delaySteps = Math.round((Math.abs(tx + CELL / 2 - CX) / 75) * 2);
  const add = (sx: number, r: number, t: number): void => {
    MOVERS.push({ sx, tx, sy: LY + r * CELL, ty: LY + t * CELL, mask: rows.get(t)!, delaySteps });
  };
  if (S.length >= T.length) {
    for (const [sx, r] of cells)
      add(sx, r, T[Math.min(T.length - 1, Math.floor((S.indexOf(r) * T.length) / S.length))]!);
  } else {
    T.forEach((t, jj) => {
      const r = S[Math.floor((jj * S.length) / T.length)]!;
      for (const [sx, rr] of cells) if (rr === r) add(sx, r, t);
    });
  }
});
const LOCK_TIME = T0 + 1.25; // every block has locked by here

function drawTransform(buf: Bits, tq: number): void {
  const ph = easeInOut(clamp01((tq - T0) / 0.5));
  for (const m of MOVERS) {
    const d = m.delaySteps / STEP_FPS;
    const pv = easeInOut(clamp01((tq - T0 - 0.5 - d) / 0.5));
    const x = snap(m.sx + (m.tx - m.sx) * ph);
    const y = snap(m.sy + (m.ty - m.sy) * pv);
    const locked = pv >= 1 && tq >= T0 + 1.0 + d + 1 / STEP_FPS;
    if (locked) stampMask(buf, x, y, m.mask);
    else fillRect(buf, x, y, x + CELL, y + CELL);
  }
}

// ---------------------------------------------------------------------------
// Loading loop (period 4 s = 8 beats = 48 steps). The mascot blinks: the lid
// steps down to a 4 px, then 2 px slit, and back. A single blink on beat 3, a
// double blink on beat 7. Both ends of the loop are eyes-open, so it is
// seamless and identical to the static mark between blinks.
// ---------------------------------------------------------------------------
const LOOP_STEPS = LOOP_PERIOD * STEP_FPS; // 48
const BLINK_STARTS = [12, 36, 41] as const; // in loop steps
const BLINK_SHAPE = [4, 2, 4] as const; // visible eye height (px) per step
function eyeHeight(loopStep: number): number {
  for (const b of BLINK_STARTS) {
    const o = loopStep - b;
    if (o >= 0 && o < BLINK_SHAPE.length) return BLINK_SHAPE[o]!;
  }
  return EYE;
}

// ---------------------------------------------------------------------------
// Public frame functions
// ---------------------------------------------------------------------------

/** Introductory reveal, t in [0, INTRO_END). Ends on the exact static mark. */
export function introBits(t: number): Bits {
  const step = stepOf(Math.max(0, t)),
    tq = step / STEP_FPS;
  const buf: Bits = new Uint8Array(W * H);
  if (tq < 1.5) {
    drawWordmark(buf, BUILD_CELL, (r, k) => {
      const n = buildRows(step, LETTER_OF_COL[k]!);
      return n > 0 && r > 4 - n && r < 5 + n;
    });
  } else if (tq < T0) {
    drawWordmark(buf, contractionCell(tq));
  } else if (tq < LOCK_TIME) {
    drawTransform(buf, tq);
  } else {
    buf.set(LOGO);
  }
  return buf;
}

/** Seamless loading loop; tau = seconds since the loop started (any real value). */
export function loopBits(tau: number): Bits {
  const s = ((stepOf(tau) % LOOP_STEPS) + LOOP_STEPS) % LOOP_STEPS;
  const buf = LOGO.slice();
  const h = eyeHeight(s);
  if (h < EYE) for (const ex of EYE_XS) fillRect(buf, ex, EYE_Y, ex + EYE, EYE_Y + EYE - h);
  return buf;
}

/** The exact static brand mark. */
export function finalBits(): Bits {
  return LOGO.slice();
}

/** 10 s master timeline used for the video: intro, loop 4.5–9 s, final hold. */
export function timelineBits(t: number): Bits {
  if (t < INTRO_END) return introBits(t);
  if (t < TIMELINE_LOOP_END) return loopBits(t - INTRO_END);
  return finalBits();
}

/**
 * For the VR app. t = seconds since boot started; initDoneAt = the time
 * initialization completed, or null while still loading. The intro always
 * plays to INTRO_END; after that the loop runs until initDoneAt, and the
 * static mark is shown from that instant on (no wait for a loop boundary).
 */
export function liveBits(t: number, initDoneAt: number | null): Bits {
  if (t < INTRO_END) return introBits(t);
  if (initDoneAt !== null && t >= initDoneAt) return finalBits();
  return loopBits(t - INTRO_END);
}
