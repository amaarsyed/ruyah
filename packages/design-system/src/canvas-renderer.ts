import type { PresentationState } from "@ruyah/protocol";
import {
  measureRtlWordSpan,
  selectArabicLineWindow,
  wrapLatinText,
  type WrappedArabicLine,
} from "./arabic-layout.js";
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
 * Draws Ruyah's sharp monochrome architectural frame matching the pixel logo & Home screen:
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
): void {
  if (totalWords <= 0) return;
  const x = FRAME_PAD + 2;
  const y = height - FRAME_PAD - 6;
  const maxW = width - (FRAME_PAD + 2) * 2;
  const ratio =
    activeWordIndex !== null
      ? Math.max(0.06, Math.min(1, activeWordIndex / totalWords))
      : 0.06;

  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(x, y, maxW, 4);
  ctx.fillStyle = RUYAH_PALETTE.activeWord;
  ctx.fillRect(x, y, Math.round(maxW * ratio), 4);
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

    // Monochrome frosted-white highlight band + crisp white underline (does not shift Arabic glyphs)
    ctx.fillStyle = RUYAH_PALETTE.activeWordGlow;
    ctx.fillRect(
      activeSpan.leftX - 18,
      y - fontPx * 0.62,
      activeSpan.width + 36,
      fontPx * 1.24,
    );

    ctx.fillStyle = RUYAH_PALETTE.activeUnderline;
    ctx.fillRect(activeSpan.leftX - 18, y + fontPx * 0.62 - 4, activeSpan.width + 36, 4);
  }

  // Draw complete RTL shaped line first so Amiri Quran ligatures & diacritics stay 100% intact.
  // Soften non-active words slightly when tracking an active word so the spotlight pops in monochrome.
  ctx.fillStyle = hasActive ? RUYAH_PALETTE.inactiveWord : baseColor;
  ctx.fillText(line.text, centerX, y);

  // Overdraw the active word in 100% luminous pure white clipped to its measured horizontal band
  if (hasActive && activeSpan && localIdx >= 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(activeSpan.leftX - 8, y - fontPx * 0.95, activeSpan.width + 16, fontPx * 1.9);
    ctx.clip();
    ctx.fillStyle = RUYAH_PALETTE.activeWord;
    ctx.fillText(line.text, centerX, y);
    ctx.restore();
  }

  ctx.restore();
}

function drawCalmWaitingState(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: PresentationState,
): void {
  drawMonochromeFrame(
    ctx,
    width,
    height,
    RUYAH_PALETTE.surfaceAmbient,
    RUYAH_PALETTE.hairlineBorder,
  );

  const hearingVoice = state.audioActivityDbfs > -55;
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

  // Voice-reactive crisp white square indicator
  const levelNorm = Math.max(0, Math.min(1, (state.audioActivityDbfs + 60) / 45));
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

  ctx.font = `500 30px ${RUYAH_TYPOGRAPHY.monoFontFamily}`;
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
 */
export function renderPresentationToCanvas(
  canvas: HTMLCanvasElement,
  state: PresentationState,
): void {
  const dims = getCanvasDimensionsForMode(state.mode);
  if (canvas.width !== dims.width || canvas.height !== dims.height) {
    canvas.width = dims.width;
    canvas.height = dims.height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, dims.width, dims.height);

  const current = state.currentAyah;
  if (!current) {
    drawCalmWaitingState(ctx, dims.width, dims.height, state);
    return;
  }

  const surfaceFill =
    state.mode === "ambient" ? RUYAH_PALETTE.surfaceAmbient : RUYAH_PALETTE.surfaceCharcoal;
  drawMonochromeFrame(ctx, dims.width, dims.height, surfaceFill, RUYAH_PALETTE.hairlineBorder);

  const centerX = dims.width / 2;
  const contentWidth = dims.width - 160;
  const showArabic = state.displayPreference !== "translation-only";
  const showTranslation = state.displayPreference !== "arabic-only";

  // Top monochrome architectural metadata bar + hairline divider
  const headerBarBottom = 104;
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
  ctx.fillRect(FRAME_PAD + 2, FRAME_PAD + 2, dims.width - (FRAME_PAD + 2) * 2, headerBarBottom - FRAME_PAD);
  ctx.fillStyle = RUYAH_PALETTE.subtleDivider;
  ctx.fillRect(FRAME_PAD + 2, headerBarBottom, dims.width - (FRAME_PAD + 2) * 2, 2);

  // Left square status pip + SURAH NAME · SURAH:AYAH
  ctx.fillStyle = RUYAH_PALETTE.activeWord;
  ctx.fillRect(58, 56, 10, 10);

  ctx.direction = "ltr";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${RUYAH_TYPOGRAPHY.metadataPx}px ${RUYAH_TYPOGRAPHY.monoFontFamily}`;
  ctx.fillStyle = RUYAH_PALETTE.activeWord;
  ctx.textAlign = "left";
  const headerLeft = `SURAH ${current.surahNameTransliteration.toUpperCase()} · ${current.surahId}:${current.ayahId}`;
  ctx.fillText(headerLeft, 84, 62);

  if (state.isHoldingLastConfirmed || state.runtimeState === "RESYNCHRONIZING") {
    ctx.textAlign = "right";
    ctx.fillStyle = RUYAH_PALETTE.secondaryText;
    ctx.font = `500 22px ${RUYAH_TYPOGRAPHY.monoFontFamily}`;
    ctx.fillText("HOLDING VERIFIED AYAH · LISTENING…", dims.width - 62, 62);
  } else {
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.font = `400 34px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    ctx.fillStyle = RUYAH_PALETTE.primaryText;
    ctx.fillText(current.surahNameArabic, dims.width - 62, 60);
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
        );
      });
      nextY = startY + win.visibleLines.length * lineGap + 18;
    }

    if (showTranslation) {
      ctx.save();
      ctx.direction = "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `400 ${RUYAH_TYPOGRAPHY.translationAmbientPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      ctx.fillStyle = RUYAH_PALETTE.secondaryText;
      const transLines = wrapLatinText(
        current.translationText,
        contentWidth - 40,
        (t) => ctx.measureText(t).width,
        showArabic ? 2 : 4,
      );
      const transStartY = showArabic ? Math.max(nextY, 495) : 310;
      transLines.forEach((line, i) => {
        ctx.fillText(line, centerX, transStartY + i * 48);
      });
      ctx.restore();
    }

    drawProgressHairline(ctx, dims.width, dims.height, state.activeWordIndex, current.words.length);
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
      ctx.fillStyle = RUYAH_PALETTE.mutedAyahText;
      const prevWin = selectArabicLineWindow(
        state.previousAyah.words,
        state.previousAyah.words.length,
        contentWidth,
        1,
        (t) => ctx.measureText(t).width,
      );
      if (prevWin.visibleLines[0]) {
        ctx.fillText(prevWin.visibleLines[0].text, centerX, 205);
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
        );
      });
    }

    if (showTranslation) {
      ctx.save();
      ctx.direction = "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `400 36px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      ctx.fillStyle = RUYAH_PALETTE.secondaryText;
      const lines = wrapLatinText(
        current.translationText,
        contentWidth - 40,
        (t) => ctx.measureText(t).width,
        2,
      );
      lines.forEach((line, i) => ctx.fillText(line, centerX, 720 + i * 48));
      ctx.restore();
    }

    // 3. Upcoming ayah (dimmed off-white preview at bottom)
    if (state.nextAyah && showArabic) {
      ctx.save();
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `400 ${RUYAH_TYPOGRAPHY.arabicSurroundingPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
      ctx.fillStyle = RUYAH_PALETTE.mutedAyahText;
      const nextWin = selectArabicLineWindow(
        state.nextAyah.words,
        1,
        contentWidth,
        1,
        (t) => ctx.measureText(t).width,
      );
      if (nextWin.visibleLines[0]) {
        ctx.fillText(nextWin.visibleLines[0].text, centerX, 925);
      }
      ctx.restore();
    }

    drawProgressHairline(ctx, dims.width, dims.height, state.activeWordIndex, current.words.length);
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
      );
    });
  }

  if (showTranslation) {
    ctx.save();
    ctx.direction = "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `400 ${RUYAH_TYPOGRAPHY.translationPrimaryPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
    ctx.fillStyle = RUYAH_PALETTE.activeWord;
    const lines = wrapLatinText(
      current.translationText,
      contentWidth - 40,
      (t) => ctx.measureText(t).width,
      showArabic ? 4 : 6,
    );
    const startY = showArabic ? 515 : 310;
    lines.forEach((line, i) => ctx.fillText(line, centerX, startY + i * 62));

    // Monospace translator attribution footer
    ctx.font = `500 20px ${RUYAH_TYPOGRAPHY.monoFontFamily}`;
    ctx.fillStyle = RUYAH_PALETTE.secondaryText;
    ctx.fillText(current.translatorAttribution.toUpperCase(), centerX, dims.height - 64);
    ctx.restore();
  }

  drawProgressHairline(ctx, dims.width, dims.height, state.activeWordIndex, current.words.length);
}
