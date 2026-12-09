#!/usr/bin/env node
/**
 * Ruyah boot sequence: QA + export. Runs directly on Node ≥ 22.18 (built-in
 * TypeScript type stripping), no compile step.
 *
 *   node render.ts --contact          QA + contact sheet (1 frame / second) only
 *   node render.ts                    QA, contact sheet, then ruyah.mp4 (1920x1080, 24 FPS)
 *   node render.ts --out file.mp4 --png-dir frames/
 *
 * Frames are produced by stepping window.renderAt(t) in ruyah.html at
 * t = i / 24 and reading the 1920x1080 canvas back losslessly; they are piped
 * to ffmpeg as PNGs. The MP4 is then decoded and checked against the source.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as core from './src/ruyah.ts';
import type {} from './src/main.ts'; // window.Ruyah / window.renderAt types

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name: string, def: string | null): string | null => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const CONTACT_ONLY = args.includes('--contact');
const OUT = resolve(here, opt('--out', 'ruyah.mp4')!);
const SHEET = resolve(here, opt('--sheet', 'contact-sheet.png')!);
const PNG_DIR = opt('--png-dir', null);
const FPS = 24;
const FRAMES = FPS * core.DURATION;
const W = core.GRID_W, H = core.GRID_H;
const SAFE = { x0: Math.round(W * 0.05), y0: Math.round(H * 0.05), x1: W - Math.round(W * 0.05), y1: H - Math.round(H * 0.05) };

// ffmpeg-static is CommonJS (module.exports = path); its bundled typings
// describe an ES default export, so load it via require and type it here.
const ffmpegStatic = createRequire(import.meta.url)('ffmpeg-static') as string | null;
if (!ffmpegStatic) throw new Error('ffmpeg-static has no binary for this platform');
const ffmpegPath: string = ffmpegStatic;

const url = pathToFileURL(resolve(here, 'ruyah.html')).href + '?capture';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: core.OUTPUT_W, height: core.OUTPUT_H }, deviceScaleFactor: 1 });
const pageErrors: string[] = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => typeof window.renderAt === 'function' && Boolean(window.Ruyah));

const sha = (u8: Uint8Array): string => createHash('sha1').update(u8).digest('hex').slice(0, 12);
// Frames cross the page boundary as '0'/'1' strings (compact and fast to serialise).
const unpack = (s: string): Uint8Array => Uint8Array.from(Buffer.from(s, 'latin1'), (c) => c - 48);
const fail: string[] = [];
const check = (ok: boolean, msg: string): void => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) fail.push(msg);
};

// ---------------------------------------------------------------- QA checks
console.log('— QA —');
const forward = (await page.evaluate((n: number) => {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(window.Ruyah.bitsAt(i / 24).join(''));
  return out;
}, FRAMES)).map(unpack);
const frameHash = forward.map(sha);

// 1. The bundled page renders exactly what the TypeScript core computes in Node.
const nodeHash = Array.from({ length: FRAMES }, (_, i) => sha(core.timelineBits(i / FPS)));
check(nodeHash.every((h, i) => h === frameHash[i]), `ruyah.html matches src/ruyah.ts on all ${FRAMES} frames`);

// 2. Purity: rendering in a seeded shuffled order gives the same frames.
const order = [...Array(FRAMES).keys()];
let seed = 7;
for (let i = order.length - 1; i > 0; i--) {
  seed = (seed * 1103515245 + 12345) >>> 0;
  const j = seed % (i + 1);
  [order[i], order[j]] = [order[j]!, order[i]!];
}
const shuffled = (await page.evaluate((idx: number[]) => idx.map((i) => window.Ruyah.bitsAt(i / 24).join('')), order)).map(unpack);
check(order.every((fi, k) => sha(shuffled[k]!) === frameHash[fi]), `pure function of time: ${FRAMES} frames identical in forward and shuffled order`);

// 3. Motion cadence: content changes only on 12 FPS steps.
check(frameHash.every((h, i) => i % 2 === 0 || h === frameHash[i - 1]), 'motion stepped at 12 FPS (every odd 24 FPS frame repeats its pair)');

// 4. Safe margin + optical centring.
// Centring is measured once the whole wordmark is on screen (t >= 1.1 s). During
// the centre-out build the Y stands alone 3 px right of centre: the R is one
// cell wider than the H, so the Y's true position in the word is off-axis.
const FULL_FROM = Math.ceil(1.1 * FPS);
let worst = 0, outside = 0;
forward.forEach((f, i) => {
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let p = 0; p < f.length; p++)
    if (f[p]) {
      const x = p % W, y = (p / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  if (x1 < 0) return;
  if (x0 < SAFE.x0 || x1 >= SAFE.x1 || y0 < SAFE.y0 || y1 >= SAFE.y1) outside++;
  if (i >= FULL_FROM) worst = Math.max(worst, Math.abs((x0 + x1 + 1) / 2 - W / 2));
});
check(outside === 0, `all content inside the 5% safe margin (x ${SAFE.x0}–${SAFE.x1}, y ${SAFE.y0}–${SAFE.y1})`);
check(worst <= 1, `horizontal centring within ${worst} grid px on every frame from 1.1 s (full word visible)`);

// 5. Lock-in, final hold, loop seam, live exit.
const fin = sha(core.finalBits());
check(sha(core.timelineBits(4.25)) === fin, 'transformation lands exactly on the mark at 4.25 s');
check(frameHash.slice(9 * FPS).every((h) => h === fin), 'final hold 9–10 s is completely still and equals the static mark');
check(sha(core.loopBits(0)) === fin && sha(core.loopBits(core.LOOP_PERIOD - 1 / 12)) === fin
  && sha(core.loopBits(core.LOOP_PERIOD)) === fin, 'loading loop is seamless (open eyes at both ends = static mark)');
check(sha(core.liveBits(5.55, 5.55)) === fin && sha(core.liveBits(5.55, null)) !== fin, 'renderLive exits the loop immediately, even mid-blink');
check(sha(core.liveBits(3.4, 1.0)) === sha(core.timelineBits(3.4)), 'intro is not cut short by early init completion');

// 6. Logo fidelity vs the embedded reference.
const ref = await page.evaluate(() => window.Ruyah.referenceCheck());
check(ref.iou > 0.9, `rebuilt mark vs embedded reference logo: IoU ${ref.iou.toFixed(3)}`);
check(pageErrors.length === 0, `no page errors${pageErrors.length ? ': ' + pageErrors.join('; ') : ''}`);

// ---------------------------------------------------------------- contact sheet
const sheetData = await page.evaluate(({ W, H, SAFE }) => {
  const R = window.Ruyah, S = 2, PAD = 16, CAP = 30, COLS = 5;
  const times = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const rows = Math.ceil(times.length / COLS);
  const c = document.createElement('canvas');
  c.width = PAD + COLS * (W * S + PAD);
  c.height = 44 + rows * (H * S + CAP + PAD);
  const x = c.getContext('2d')!;
  x.fillStyle = '#1c1c1e'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#eee'; x.font = '18px Menlo, monospace';
  x.fillText('RUYAH — contact sheet, 1 frame / second (grid 320x180 at 2x; grey = 5% safe margin, not part of the video)', PAD, 28);
  times.forEach((t, i) => {
    const bits = R.bitsAt(t);
    const ox = PAD + (i % COLS) * (W * S + PAD), oy = 44 + Math.floor(i / COLS) * (H * S + CAP + PAD);
    x.fillStyle = '#000'; x.fillRect(ox, oy, W * S, H * S);
    x.fillStyle = '#fff';
    for (let p = 0; p < bits.length; p++) if (bits[p]) x.fillRect(ox + (p % W) * S, oy + ((p / W) | 0) * S, S, S);
    x.strokeStyle = '#555'; x.lineWidth = 1;
    x.strokeRect(ox + SAFE.x0 * S + 0.5, oy + SAFE.y0 * S + 0.5, (SAFE.x1 - SAFE.x0) * S - 1, (SAFE.y1 - SAFE.y0) * S - 1);
    x.fillStyle = '#ddd'; x.font = '15px Menlo, monospace';
    x.fillText(`${t.toFixed(2)} s`, ox, oy + H * S + 20);
  });
  return c.toDataURL('image/png');
}, { W, H, SAFE });
writeFileSync(SHEET, Buffer.from(sheetData.split(',')[1]!, 'base64'));
console.log(`contact sheet → ${SHEET}`);

if (fail.length) {
  console.error(`\n${fail.length} QA check(s) failed; not exporting.`);
  await browser.close();
  process.exit(1);
}
if (CONTACT_ONLY) {
  await browser.close();
  process.exit(0);
}

// ---------------------------------------------------------------- export
console.log('\n— export —');
if (PNG_DIR) mkdirSync(resolve(here, PNG_DIR), { recursive: true });
const ff = spawn(ffmpegPath, [
  '-y', '-loglevel', 'error',
  '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '10', '-tune', 'animation',
  '-pix_fmt', 'yuv420p', '-color_range', 'tv',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-r', String(FPS), '-movflags', '+faststart', OUT,
], { stdio: ['pipe', 'inherit', 'inherit'] });
const ffDone = new Promise<void>((res, rej) =>
  ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`)))));

for (let i = 0; i < FRAMES; i++) {
  const dataUrl = await page.evaluate((t: number) => {
    window.renderAt(t);
    return (document.getElementById('ruyah') as HTMLCanvasElement).toDataURL('image/png');
  }, i / FPS);
  const png = Buffer.from(dataUrl.split(',')[1]!, 'base64');
  if (PNG_DIR) writeFileSync(resolve(here, PNG_DIR, `frame_${String(i).padStart(4, '0')}.png`), png);
  if (!ff.stdin.write(png)) await new Promise<void>((r) => ff.stdin.once('drain', () => r()));
}
ff.stdin.end();
await ffDone;
await browser.close();
console.log(`video → ${OUT}`);

// ---------------------------------------------------------------- verify the MP4
// Decode, average each 6x6 block back to the 320x180 grid, compare to source.
const decoded = await new Promise<Buffer>((res, rej) => {
  const chunks: Buffer[] = [];
  const p = spawn(ffmpegPath, ['-loglevel', 'error', '-i', OUT, '-vf', `scale=${W}:${H}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'],
    { stdio: ['ignore', 'pipe', 'inherit'] });
  p.stdout.on('data', (d: Buffer) => chunks.push(d));
  p.on('close', (code) => (code === 0 ? res(Buffer.concat(chunks)) : rej(new Error('decode failed'))));
});
const nDecoded = decoded.length / (W * H);
let wrong = 0, maxDev = 0;
for (let i = 0; i < Math.min(nDecoded, FRAMES); i++) {
  const src = forward[i]!;
  for (let p = 0; p < W * H; p++) {
    const v = decoded[i * W * H + p]!;
    if ((v >= 128 ? 1 : 0) !== src[p]) wrong++;
    maxDev = Math.max(maxDev, src[p] ? 255 - v : v);
  }
}
check(nDecoded === FRAMES, `MP4 has ${nDecoded} frames (expected ${FRAMES} = ${core.DURATION} s at ${FPS} FPS)`);
check(wrong === 0, `decoded MP4 matches source grid on every frame (${wrong} mismatched grid pixels)`);
console.log(`      max deviation from pure black/white after encode: ${maxDev}/255 (block average)`);
process.exit(fail.length ? 1 : 0);
