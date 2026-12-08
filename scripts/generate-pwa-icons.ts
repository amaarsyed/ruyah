#!/usr/bin/env node
/**
 * Pure TypeScript zero-dependency PNG generator for Ruyah Meta Quest PWA icons.
 * Renders crisp anti-aliased RGBA icons (192x192, 512x512, maskable 512x512)
 * matching Ruyah's restrained charcoal / warm ivory / soft emerald / sage palette.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../apps/web/public/icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crcBuf]);
}

function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = rowStart + 1 + x * 4;
      raw[dst] = rgba[src]!;
      raw[dst + 1] = rgba[src + 1]!;
      raw[dst + 2] = rgba[src + 2]!;
      raw[dst + 3] = rgba[src + 3]!;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function blend(
  dst: [number, number, number],
  src: [number, number, number],
  alpha: number,
): [number, number, number] {
  const a = clamp01(alpha);
  return [
    dst[0] * (1 - a) + src[0] * a,
    dst[1] * (1 - a) + src[1] * a,
    dst[2] * (1 - a) + src[2] * a,
  ];
}

/**
 * Signed distance to an almond/vesica piscis eye contour formed by two circles
 * centered at (0, +offset) and (0, -offset) of radius R.
 */
function sdEyeContour(nx: number, ny: number, halfWidth: number, halfHeight: number): number {
  const r = (halfWidth * halfWidth + halfHeight * halfHeight) / (2 * halfHeight);
  const cy = r - halfHeight;
  const dTop = Math.hypot(nx, ny + cy) - r;
  const dBot = Math.hypot(nx, ny - cy) - r;
  return Math.max(dTop, dBot);
}

function renderIcon(size: number, maskable: boolean): Buffer {
  const rgba = new Uint8Array(size * size * 4);
  const scale = maskable ? 0.78 : 0.94;
  const px = 2 / size;

  const bgDark: [number, number, number] = [13, 15, 18];
  const bgCenter: [number, number, number] = [23, 28, 36];
  const sage: [number, number, number] = [123, 158, 137];
  const ivory: [number, number, number] = [245, 241, 232];
  const emerald: [number, number, number] = [78, 201, 154];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-1, 1]
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;

      // Background subtle radial gradient
      const bgDist = Math.hypot(nx, ny + 0.16);
      const bgMix = 1 - smoothstep(0, 1.25, bgDist);
      let col = blend(bgDark, bgCenter, bgMix);

      // Scaled motif coordinates
      const mx = nx / scale;
      const my = ny / scale;
      const r = Math.hypot(mx, my);

      // Subtle emerald center glow
      const glow = Math.exp(-r * r * 6.5) * 0.28;
      col = blend(col, emerald, glow);

      // Outer sage optical lens ring
      const outerRingDist = Math.abs(r - 0.72);
      const outerAlpha = (1 - smoothstep(0.008, 0.008 + px * 1.6, outerRingDist)) * 0.32;
      col = blend(col, sage, outerAlpha);

      // Inner faint ivory hairline ring
      const innerRingDist = Math.abs(r - 0.61);
      const innerAlpha = (1 - smoothstep(0.004, 0.004 + px * 1.4, innerRingDist)) * 0.14;
      col = blend(col, ivory, innerAlpha);

      // Warm ivory almond/vision arc (Ruyah)
      const eyeSdf = Math.abs(sdEyeContour(mx, my, 0.54, 0.28));
      const eyeAlpha = 1 - smoothstep(0.024, 0.024 + px * 1.6, eyeSdf);
      col = blend(col, ivory, eyeAlpha);

      // Soft emerald iris ring
      const irisDist = Math.abs(r - 0.18);
      const irisAlpha = 1 - smoothstep(0.022, 0.022 + px * 1.6, irisDist);
      col = blend(col, emerald, irisAlpha);

      // Soft emerald focal center dot
      const pupilAlpha = 1 - smoothstep(0.068, 0.068 + px * 1.6, r);
      col = blend(col, emerald, pupilAlpha);

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(col[0]);
      rgba[idx + 1] = Math.round(col[1]);
      rgba[idx + 2] = Math.round(col[2]);
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

const outputs: Array<[string, number, boolean]> = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
];

for (const [name, size, maskable] of outputs) {
  const png = renderIcon(size, maskable);
  fs.writeFileSync(path.join(OUT_DIR, name), png);
  console.log(`Generated ${name} (${png.byteLength} bytes)`);
}
