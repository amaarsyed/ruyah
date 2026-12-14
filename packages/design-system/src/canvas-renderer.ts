import type { PresentationState, SpatialSurfaceStyle } from "@ruyah/protocol";
import {
  measureRtlWordSpan,
  selectArabicLineWindow,
  wrapLatinText,
  type WrappedArabicLine,
} from "./arabic-layout.js";
import { analyzeWordTajweed, TAJWEED_LEGEND } from "./tajweed.js";
import { RUYAH_PALETTE, RUYAH_TYPOGRAPHY } from "./tokens.js";

export interface SpatialCanvasDimensions {
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: number;
}

export function getCanvasDimensionsForMode(mode: PresentationState["mode"]): SpatialCanvasDimensions {
  switch (mode) {
    case "ambient":
      return { width: 1920, height: 680, aspectRatio: 1920 / 680 };
    case "follow-along":
      return { width: 1920, height: 1080, aspectRatio: 16 / 9 };
    case "translation":
      return { width: 1920, height: 920, aspectRatio: 1920 / 920 };
  }
}

const FRAME_PAD = 18;
const CORNER_PIP = 10;

/**
 * Dual-pass optical drop shadow for frameless transparent AR/VR subtitles:
 * Pass 1 creates soft ambient depth against bright walls/windows;
 * Pass 2 creates a tight crisp contour so fine Arabic harakat stay razor-sharp.
 */
function drawOpticalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillStyle: string,
  useOpticalShadow: boolean,
): void {
  if (!useOpticalShadow) {
    ctx.fillStyle = fillStyle;
    ctx.fillText(text, x, y);
    return;
  }

  ctx.save();
  ctx.fillStyle = fillStyle;

  ctx.shadowColor = RUYAH_PALETTE.textShadowDeep;
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 3;
  ctx.fillText(text, x, y);

  ctx.shadowColor = RUYAH_PALETTE.textShadowTight;
  ctx.shadowBlur = 5;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;
  ctx.fillText(text, x, y);

  ctx.restore();
}

/**
 * Draws an optional edge-less radial mist behind the center text mass
 * for blindingly bright rooms — zero visible corners or container borders.
 */
function drawMistBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(1, height / width);
  const radius = width * 0.48;
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  grad.addColorStop(0, RUYAH_PALETTE.mistCenter);
  grad.addColorStop(0.5, "rgba(0, 0, 0, 0.20)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws Ruyah's sharp monochrome architectural frame (opt-in "framed" style):
 * pure obsidian translucent glass, 0px corners, crisp 2px hairline border, and 4 white corner pips.
 */
function drawMonochromeFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fill: string,
  border: string,
): void {
  const x = FRAME_PAD;
  const y = FRAME_PAD;
  const w = width - FRAME_PAD * 2;
  const h = height - FRAME_PAD * 2;

  ctx.save();
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

  // 4 signature white pixel corner pips
  ctx.fillStyle = RUYAH_PALETTE.activeWord;
  ctx.fillRect(x - 1, y - 1, CORNER_PIP, CORNER_PIP);
  ctx.fillRect(x + w - CORNER_PIP + 1, y - 1, CORNER_PIP, CORNER_PIP);
  ctx.fillRect(x - 1, y + h - CORNER_PIP + 1, CORNER_PIP, CORNER_PIP);
  ctx.fillRect(x + w - CORNER_PIP + 1, y + h - CORNER_PIP + 1, CORNER_PIP, CORNER_PIP);
  ctx.restore();
}

function drawProgressHairline(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activeWordIndex: number | null,
  totalWords: number,
  isFrameless: boolean,
): void {
  if (totalWords <= 0) return;
  const ratio =
    activeWordIndex !== null
      ? Math.max(0.06, Math.min(1, activeWordIndex / totalWords))
      : 0.06;

  ctx.save();
  if (isFrameless) {
    // Minimal floating centered progress needle — zero full-width container bar
    const maxW = 320;
    const x = Math.round((width - maxW) / 2);
    const y = height - 40;
    ctx.shadowColor = RUYAH_PALETTE.textShadowDeep;
    ctx.shadowBlur = 10;
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.fillRect(x, y, maxW, 3);
    ctx.fillStyle = RUYAH_PALETTE.activeWord;
    ctx.fillRect(x, y, Math.round(maxW * ratio), 3);
  } else {
    const x = FRAME_PAD + 2;
    const y = height - FRAME_PAD - 6;
    const maxW = width - (FRAME_PAD + 2) * 2;
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(x, y, maxW, 4);
    ctx.fillStyle = RUYAH_PALETTE.activeWord;
    ctx.fillRect(x, y, Math.round(maxW * ratio), 4);
  }
  ctx.restore();
}

function drawArabicLineWithHighlight(
  ctx: CanvasRenderingContext2D,
  line: WrappedArabicLine,
  centerX: number,
  y: number,
  activeWordIndex: number | null,
  fontPx: number,
  baseColor: string,
  isFrameless: boolean,
  showTajweed: boolean,
  showWordUnderline: boolean,
): void {
  ctx.save();
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `400 ${fontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;

  const measure = (t: string) => ctx.measureText(t).width;

  const hasActive =
    activeWordIndex !== null &&
    activeWordIndex >= line.startWordIndex &&
    activeWordIndex <= line.endWordIndex;

  let activeSpan: { leftX: number; width: number; centerX: number } | null = null;
  let localIdx = -1;

  if (hasActive && activeWordIndex !== null) {
    localIdx = activeWordIndex - line.startWordIndex;
    activeSpan = measureRtlWordSpan(line.words, localIdx, centerX, measure);

    if (!isFrameless) {
      // Framed mode: subtle frosted highlight band behind active word
      ctx.fillStyle = RUYAH_PALETTE.activeWordGlow;
      ctx.fillRect(
        activeSpan.leftX - 18,
        y - fontPx * 0.62,
        activeSpan.width + 36,
        fontPx * 1.24,
      );
    }

    if (showWordUnderline) {
      ctx.save();
      if (isFrameless) {
        ctx.shadowColor = RUYAH_PALETTE.textShadowTight;
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 2;
      }
      ctx.fillStyle = RUYAH_PALETTE.activeUnderline;
      const padX = isFrameless ? 8 : 18;
      ctx.fillRect(
        activeSpan.leftX - padX,
        y + fontPx * 0.62 - 4,
        activeSpan.width + padX * 2,
        4,
      );
      ctx.restore();
    }
  }

  // Draw complete RTL shaped line first so Amiri Quran ligatures & diacritics stay 100% intact.
  drawOpticalText(
    ctx,
    line.text,
    centerX,
    y,
    hasActive ? RUYAH_PALETTE.inactiveWord : baseColor,
    isFrameless,
  );

  // Optional Tajweed word-level rule coloring via clipped overdraw (preserves 100% Arabic shaping)
  if (showTajweed) {
    for (let i = 0; i < line.words.length; i++) {
      const word = line.words[i];
      if (!word) continue;
      const tj = analyzeWordTajweed(word);
      if (!tj) continue;
      const span = measureRtlWordSpan(line.words, i, centerX, measure);
      ctx.save();
      ctx.beginPath();
      ctx.rect(span.leftX - 6, y - fontPx * 0.95, span.width + 12, fontPx * 1.9);
      ctx.clip();
      drawOpticalText(ctx, line.text, centerX, y, tj.color, isFrameless);
      ctx.restore();
    }
  }

  // Overdraw active word in luminous highlight clipped to its measured horizontal band
  if (hasActive && activeSpan && localIdx >= 0) {
    const activeWordText = line.words[localIdx] ?? "";
    const activeTj = showTajweed ? analyzeWordTajweed(activeWordText) : null;
    const activeFill = activeTj ? activeTj.color : RUYAH_PALETTE.activeWord;
    ctx.save();
    ctx.beginPath();
    ctx.rect(activeSpan.leftX - 8, y - fontPx * 0.95, activeSpan.width + 16, fontPx * 1.9);
    ctx.clip();
    if (isFrameless) {
      ctx.shadowColor = RUYAH_PALETTE.textShadowTight;
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = activeFill;
      ctx.fillText(line.text, centerX, y);

      ctx.shadowColor = RUYAH_PALETTE.activeWordOpticalGlow;
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 0;
      ctx.fillText(line.text, centerX, y);
    } else {
      ctx.fillStyle = activeFill;
      ctx.fillText(line.text, centerX, y);
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawCalmWaitingState(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: PresentationState,
  surfaceStyle: SpatialSurfaceStyle,
): void {
  const isFrameless = surfaceStyle !== "framed";
  const hearingVoice = state.audioActivityDbfs > -55;
  const levelNorm = Math.max(0, Math.min(1, (state.audioActivityDbfs + 60) / 45));

  if (isFrameless) {
    // Containerless AR/VR presence: zero box, zero border, zero instructional wall of text.
    const isQuietIdle =
      state.runtimeState === "LISTENING" && !hearingVoice && state.observedPosition === null;

    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const pipY = isQuietIdle ? height / 2 : height / 2 - 28;
    const pipSize = isQuietIdle ? 10 : 14;

    if (levelNorm > 0.04 && state.runtimeState !== "ERROR" && state.runtimeState !== "PAUSED") {
      const haloSize = pipSize + 10 + Math.round(levelNorm * 24);
      ctx.fillStyle = RUYAH_PALETTE.activeWordGlow;
      ctx.fillRect(width / 2 - haloSize / 2, pipY - haloSize / 2, haloSize, haloSize);
    }

    ctx.save();
    ctx.shadowColor = RUYAH_PALETTE.textShadowTight;
    ctx.shadowBlur = 14;
    ctx.fillStyle =
      state.runtimeState === "ERROR"
        ? RUYAH_PALETTE.warningAmber
        : isQuietIdle
          ? "rgba(255, 255, 255, 0.55)"
          : RUYAH_PALETTE.activeWord;
    ctx.fillRect(width / 2 - pipSize / 2, pipY - pipSize / 2, pipSize, pipSize);
    ctx.restore();

    if (!isQuietIdle) {
      const whisper =
        state.runtimeState === "INITIALIZING"
          ? "Preparing on-device engine…"
          : state.runtimeState === "PAUSED"
            ? "Paused"
            : state.runtimeState === "ERROR"
              ? state.errorMessage ?? "Recognition error"
              : state.observedPosition !== null
                ? "Continue reciting to lock surah…"
                : "Hearing voice · Identifying…";

      ctx.font = `500 30px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      const lines = wrapLatinText(whisper, width - 260, (t) => ctx.measureText(t).width, 2);
      lines.forEach((line, idx) => {
        drawOpticalText(
          ctx,
          line,
          width / 2,
          height / 2 + 24 + idx * 40,
          state.runtimeState === "ERROR" ? RUYAH_PALETTE.warningAmber : RUYAH_PALETTE.activeWord,
          true,
        );
      });
    }

    ctx.restore();
    return;
  }

  // Framed opt-in waiting card
  drawMonochromeFrame(
    ctx,
    width,
    height,
    RUYAH_PALETTE.surfaceAmbient,
    RUYAH_PALETTE.hairlineBorder,
  );

  const label =
    state.runtimeState === "INITIALIZING"
      ? "PREPARING ON-DEVICE QUR'AN ENGINE…"
      : state.runtimeState === "PAUSED"
        ? "SESSION PAUSED"
        : state.runtimeState === "ERROR"
          ? state.errorMessage ?? "RECOGNITION ERROR"
          : state.observedPosition !== null
            ? "RECITATION HEARD · CONTINUE RECITING TO LOCK SURAH…"
            : state.runtimeState === "ACQUIRING_POSITION" || hearingVoice
              ? "HEARING YOUR VOICE · IDENTIFYING RECITATION…"
              : "LISTENING QUIETLY FOR RECITATION…";

  ctx.save();
  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const pipY = height / 2 - 56;
  if (levelNorm > 0.04 && state.runtimeState !== "ERROR" && state.runtimeState !== "PAUSED") {
    const haloSize = 22 + Math.round(levelNorm * 28);
    ctx.fillStyle = RUYAH_PALETTE.activeWordGlow;
    ctx.fillRect(width / 2 - haloSize / 2, pipY - haloSize / 2, haloSize, haloSize);
  }

  ctx.fillStyle =
    state.runtimeState === "ERROR"
      ? RUYAH_PALETTE.warningAmber
      : hearingVoice || state.observedPosition !== null
        ? RUYAH_PALETTE.activeWord
        : RUYAH_PALETTE.secondaryText;
  ctx.fillRect(width / 2 - 8, pipY - 8, 16, 16);

  ctx.font = `500 32px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
  ctx.fillStyle = RUYAH_PALETTE.activeWord;
  const labelLines = wrapLatinText(label, width - 220, (t) => ctx.measureText(t).width, 2);
  labelLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, height / 2 + 12 + idx * 42);
  });

  const subY = height / 2 + 28 + labelLines.length * 42;
  ctx.font = `400 22px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
  ctx.fillStyle = RUYAH_PALETTE.secondaryText;
  ctx.fillText(
    state.observedPosition !== null
      ? "Shared openings (like Bismillāh) lock onto the surah as you recite into the next verse"
      : "Hands-free · Recite any ayah continuously for ~2 seconds to lock canonical Uthmani text",
    width / 2,
    subY,
  );
  ctx.restore();
}

/**
 * Renders Ruyah's canonical PresentationState onto a high-DPI HTML5 Canvas
 * using native browser Arabic shaping (HarfBuzz / CoreText) for WebXR textures.
 *
 * Defaults to `"frameless"` — 100% transparent floating typography with dual-pass
 * optical shadows and zero container box over real-world passthrough.
 */
function getActiveWordGloss(state: PresentationState, showTajweed: boolean): string | null {
  const ayah = state.currentAyah;
  const idx = state.activeWordIndex;
  if (!ayah || idx === null) return null;
  const parts: string[] = [];
  if (showTajweed) {
    const word = ayah.words[idx - 1];
    const tj = word ? analyzeWordTajweed(word) : null;
    if (tj) parts.push(`${tj.label} (${tj.shortHint})`);
  }
  const insight = ayah.wordInsights?.[idx - 1];
  if (insight?.transliteration) parts.push(insight.transliteration);
  if (insight?.translation) parts.push(insight.translation);
  return parts.length > 0 ? parts.join("  ·  ") : null;
}

function drawTajweedLegend(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number,
  isFrameless: boolean,
): void {
  ctx.save();
  ctx.direction = "ltr";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `500 18px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;

  const gap = 28;
  const dotSize = 8;
  const items = TAJWEED_LEGEND.map((item) => ({
    ...item,
    textW: ctx.measureText(item.label).width,
  }));
  const totalW =
    items.reduce((acc, it) => acc + dotSize + 8 + it.textW, 0) + gap * (items.length - 1);
  let x = (width - totalW) / 2;

  for (const item of items) {
    ctx.fillStyle = item.color;
    ctx.fillRect(x, y - dotSize / 2, dotSize, dotSize);
    drawOpticalText(ctx, item.label, x + dotSize + 8, y, "rgba(245, 245, 242, 0.72)", isFrameless);
    x += dotSize + 8 + item.textW + gap;
  }
  ctx.restore();
}

export function renderPresentationToCanvas(
  canvas: HTMLCanvasElement,
  state: PresentationState,
  surfaceStyle: SpatialSurfaceStyle = "frameless",
  resolutionScale = 1,
  showTajweed = false,
  showWordUnderline = false,
): void {
  const scale = Number.isFinite(resolutionScale)
    ? Math.max(1, Math.min(1.5, resolutionScale))
    : 1;
  const dims = getCanvasDimensionsForMode(state.mode);
  const pixelWidth = Math.round(dims.width * scale);
  const pixelHeight = Math.round(dims.height * scale);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (typeof ctx.setTransform === "function") {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }
  ctx.clearRect(0, 0, dims.width, dims.height);

  const current = state.currentAyah;
  if (!current) {
    drawCalmWaitingState(ctx, dims.width, dims.height, state, surfaceStyle);
    return;
  }

  const isFrameless = surfaceStyle !== "framed";

  if (surfaceStyle === "mist") {
    drawMistBackdrop(ctx, dims.width, dims.height);
  } else if (surfaceStyle === "framed") {
    const surfaceFill =
      state.mode === "ambient" ? RUYAH_PALETTE.surfaceAmbient : RUYAH_PALETTE.surfaceCharcoal;
    drawMonochromeFrame(ctx, dims.width, dims.height, surfaceFill, RUYAH_PALETTE.hairlineBorder);
  }

  const centerX = dims.width / 2;
  const contentWidth = dims.width - 160;
  const showArabic = state.displayPreference !== "translation-only";
  const showTranslation = state.displayPreference !== "arabic-only";
  const secondaryTextColor = isFrameless
    ? RUYAH_PALETTE.framelessSecondaryText
    : RUYAH_PALETTE.secondaryText;
  const mutedAyahColor = isFrameless
    ? RUYAH_PALETTE.framelessMutedAyahText
    : RUYAH_PALETTE.mutedAyahText;

  // Header metadata
  const headerBarBottom = 104;
  ctx.save();
  if (isFrameless) {
    // Weightless centered floating surah tag in Apple SF Pro — zero shaded bar or divider border
    const metaY = 66;
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `500 ${RUYAH_TYPOGRAPHY.metadataPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
    const tag =
      state.isHoldingLastConfirmed || state.runtimeState === "RESYNCHRONIZING"
        ? `▪ ${current.surahNameTransliteration} · ${current.surahId}:${current.ayahId} · Holding verified ayah`
        : `▪ ${current.surahNameTransliteration} · ${current.surahId}:${current.ayahId} · ${current.surahNameArabic}`;
    drawOpticalText(ctx, tag, centerX, metaY, "rgba(255, 255, 255, 0.84)", true);
  } else {
    ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
    ctx.fillRect(
      FRAME_PAD + 2,
      FRAME_PAD + 2,
      dims.width - (FRAME_PAD + 2) * 2,
      headerBarBottom - FRAME_PAD,
    );
    ctx.fillStyle = RUYAH_PALETTE.subtleDivider;
    ctx.fillRect(FRAME_PAD + 2, headerBarBottom, dims.width - (FRAME_PAD + 2) * 2, 2);

    ctx.fillStyle = RUYAH_PALETTE.activeWord;
    ctx.fillRect(58, 56, 10, 10);

    ctx.direction = "ltr";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${RUYAH_TYPOGRAPHY.metadataPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
    ctx.fillStyle = RUYAH_PALETTE.activeWord;
    ctx.textAlign = "left";
    const headerLeft = `Surah ${current.surahNameTransliteration} · ${current.surahId}:${current.ayahId}`;
    ctx.fillText(headerLeft, 84, 62);

    if (state.isHoldingLastConfirmed || state.runtimeState === "RESYNCHRONIZING") {
      ctx.textAlign = "right";
      ctx.fillStyle = RUYAH_PALETTE.secondaryText;
      ctx.font = `500 22px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      ctx.fillText("Holding verified ayah · Listening…", dims.width - 62, 62);
    } else {
      ctx.direction = "rtl";
      ctx.textAlign = "right";
      ctx.font = `400 34px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
      ctx.fillStyle = RUYAH_PALETTE.primaryText;
      ctx.fillText(current.surahNameArabic, dims.width - 62, 60);
    }
  }
  ctx.restore();

  if (state.mode === "ambient") {
    const arabicFontPx = current.words.length > 26 ? 68 : RUYAH_TYPOGRAPHY.arabicBasePx;
    ctx.font = `400 ${arabicFontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    const measureArabic = (t: string) => ctx.measureText(t).width;

    let nextY = 265;
    if (showArabic) {
      const win = selectArabicLineWindow(
        current.words,
        state.activeWordIndex,
        contentWidth,
        showTranslation ? 2 : 3,
        measureArabic,
      );
      const lineGap = arabicFontPx * 1.5;
      const startY = showTranslation
        ? win.visibleLines.length === 1
          ? 295
          : 235
        : headerBarBottom +
          (dims.height - headerBarBottom) / 2 -
          ((win.visibleLines.length - 1) * lineGap) / 2;

      win.visibleLines.forEach((line, idx) => {
        drawArabicLineWithHighlight(
          ctx,
          line,
          centerX,
          startY + idx * lineGap,
          state.activeWordIndex,
          arabicFontPx,
          RUYAH_PALETTE.primaryText,
          isFrameless,
          showTajweed,
          showWordUnderline,
        );
      });
      nextY = startY + win.visibleLines.length * lineGap + 18;
    }

    if (showTranslation) {
      const gloss = getActiveWordGloss(state, showTajweed);
      ctx.save();
      ctx.direction = "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (gloss && showArabic) {
        ctx.font = `500 24px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
        drawOpticalText(ctx, gloss, centerX, Math.max(nextY - 12, 445), "rgba(255, 255, 255, 0.72)", isFrameless);
      }
      ctx.font = `400 ${RUYAH_TYPOGRAPHY.translationAmbientPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      const transLines = wrapLatinText(
        current.translationText,
        contentWidth - 40,
        (t) => ctx.measureText(t).width,
        showArabic ? 2 : 4,
      );
      const transStartY = showArabic ? Math.max(nextY + (gloss ? 22 : 0), 500) : 310;
      transLines.forEach((line, i) => {
        drawOpticalText(ctx, line, centerX, transStartY + i * 48, secondaryTextColor, isFrameless);
      });
      ctx.restore();
    }

    if (showTajweed) {
      drawTajweedLegend(ctx, dims.width, dims.height - 68, isFrameless);
    }

    drawProgressHairline(
      ctx,
      dims.width,
      dims.height,
      state.activeWordIndex,
      current.words.length,
      isFrameless,
    );
    return;
  }

  if (state.mode === "follow-along") {
    // 1. Previous ayah (dimmed off-white top context)
    if (state.previousAyah && showArabic) {
      ctx.save();
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `400 ${RUYAH_TYPOGRAPHY.arabicSurroundingPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
      const prevWin = selectArabicLineWindow(
        state.previousAyah.words,
        state.previousAyah.words.length,
        contentWidth,
        1,
        (t) => ctx.measureText(t).width,
      );
      if (prevWin.visibleLines[0]) {
        drawOpticalText(ctx, prevWin.visibleLines[0].text, centerX, 205, mutedAyahColor, isFrameless);
      }
      ctx.restore();
    }

    // 2. Current ayah (prominent zoomed-in visual hero)
    const arabicFontPx = current.words.length > 26 ? 70 : 94;
    ctx.font = `400 ${arabicFontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    if (showArabic) {
      const win = selectArabicLineWindow(
        current.words,
        state.activeWordIndex,
        contentWidth,
        3,
        (t) => ctx.measureText(t).width,
      );
      const lineGap = arabicFontPx * 1.44;
      const blockTop = 475 - ((win.visibleLines.length - 1) * lineGap) / 2;
      win.visibleLines.forEach((line, idx) => {
        drawArabicLineWithHighlight(
          ctx,
          line,
          centerX,
          blockTop + idx * lineGap,
          state.activeWordIndex,
          arabicFontPx,
          RUYAH_PALETTE.primaryText,
          isFrameless,
          showTajweed,
          showWordUnderline,
        );
      });
    }

    if (showTranslation) {
      const gloss = getActiveWordGloss(state, showTajweed);
      ctx.save();
      ctx.direction = "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (gloss && showArabic) {
        ctx.font = `500 24px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
        drawOpticalText(ctx, gloss, centerX, 656, "rgba(255, 255, 255, 0.72)", isFrameless);
      }
      ctx.font = `400 36px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      const lines = wrapLatinText(
        current.translationText,
        contentWidth - 40,
        (t) => ctx.measureText(t).width,
        2,
      );
      lines.forEach((line, i) => {
        drawOpticalText(ctx, line, centerX, 720 + i * 48, secondaryTextColor, isFrameless);
      });
      ctx.restore();
    }

    // 3. Upcoming ayah (dimmed off-white preview at bottom)
    if (state.nextAyah && showArabic) {
      ctx.save();
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `400 ${RUYAH_TYPOGRAPHY.arabicSurroundingPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
      const nextWin = selectArabicLineWindow(
        state.nextAyah.words,
        1,
        contentWidth,
        1,
        (t) => ctx.measureText(t).width,
      );
      if (nextWin.visibleLines[0]) {
        drawOpticalText(ctx, nextWin.visibleLines[0].text, centerX, 925, mutedAyahColor, isFrameless);
      }
      ctx.restore();
    }

    if (showTajweed) {
      drawTajweedLegend(ctx, dims.width, dims.height - 74, isFrameless);
    }

    drawProgressHairline(
      ctx,
      dims.width,
      dims.height,
      state.activeWordIndex,
      current.words.length,
      isFrameless,
    );
    return;
  }

  // Translation Mode: prominent verified English translation with authentic Arabic above
  if (showArabic) {
    const arabicFontPx = current.words.length > 26 ? 62 : 76;
    ctx.font = `400 ${arabicFontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    const win = selectArabicLineWindow(
      current.words,
      state.activeWordIndex,
      contentWidth,
      2,
      (t) => ctx.measureText(t).width,
    );
    const lineGap = arabicFontPx * 1.44;
    const startY = win.visibleLines.length === 1 ? 265 : 225;
    win.visibleLines.forEach((line, idx) => {
      drawArabicLineWithHighlight(
        ctx,
        line,
        centerX,
        startY + idx * lineGap,
        state.activeWordIndex,
        arabicFontPx,
        RUYAH_PALETTE.primaryText,
        isFrameless,
        showTajweed,
        showWordUnderline,
      );
    });
  }

  if (showTranslation) {
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `400 ${RUYAH_TYPOGRAPHY.translationPrimaryPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
    const lines = wrapLatinText(
      current.translationText,
      contentWidth - 40,
      (t) => ctx.measureText(t).width,
      showArabic ? 4 : 6,
    );
    const startY = showArabic ? 515 : 310;
    lines.forEach((line, i) => {
      drawOpticalText(ctx, line, centerX, startY + i * 62, RUYAH_PALETTE.activeWord, isFrameless);
    });

    // Apple SF Pro translator attribution footer
    ctx.font = `400 22px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
    drawOpticalText(
      ctx,
      current.translatorAttribution,
      centerX,
      dims.height - 76,
      secondaryTextColor,
      isFrameless,
    );
    ctx.restore();
  }

  drawProgressHairline(
    ctx,
    dims.width,
    dims.height,
    state.activeWordIndex,
    current.words.length,
    isFrameless,
  );
}
