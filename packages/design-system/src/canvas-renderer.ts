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
      return { width: 1920, height: 640, aspectRatio: 3.0 };
    case "follow-along":
      return { width: 1920, height: 1080, aspectRatio: 16 / 9 };
    case "translation":
      return { width: 1920, height: 900, aspectRatio: 1920 / 900 };
  }
}

function drawRoundedSurface(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fill: string,
  border: string,
): void {
  const pad = 20;
  const radius = 42;
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, radius);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawArabicLineWithHighlight(
  ctx: CanvasRenderingContext2D,
  line: WrappedArabicLine,
  centerX: number,
  y: number,
  activeWordIndex: number | null,
  fontPx: number,
  textColor: string,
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

    // Subtle soft emerald glow pill behind active word (does not shift glyphs)
    ctx.fillStyle = RUYAH_PALETTE.activeWordGlow;
    ctx.beginPath();
    ctx.roundRect(
      activeSpan.leftX - 16,
      y - fontPx * 0.62,
      activeSpan.width + 32,
      fontPx * 1.24,
      18,
    );
    ctx.fill();
  }

  // Draw complete RTL shaped line first so ligatures & diacritics remain intact
  ctx.fillStyle = textColor;
  ctx.fillText(line.text, centerX, y);

  // Overdraw active word in soft emerald clipped to its measured horizontal band
  if (hasActive && activeSpan && localIdx >= 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(activeSpan.leftX - 6, y - fontPx * 0.9, activeSpan.width + 12, fontPx * 1.8);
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
  drawRoundedSurface(
    ctx,
    width,
    height,
    RUYAH_PALETTE.surfaceAmbient,
    RUYAH_PALETTE.hairlineBorder,
  );

  const hearingVoice = state.audioActivityDbfs > -55;
  const label =
    state.runtimeState === "INITIALIZING"
      ? "Preparing on-device Qur'an engine…"
      : state.runtimeState === "PAUSED"
        ? "Session paused"
        : state.runtimeState === "ERROR"
          ? state.errorMessage ?? "Recognition error"
          : state.observedPosition !== null
            ? "Recitation heard · Continue reciting to lock surah…"
            : state.runtimeState === "ACQUIRING_POSITION" || hearingVoice
              ? "Hearing your voice · Identifying recitation…"
              : "Listening quietly for recitation…";

  ctx.save();
  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Voice-reactive emerald halo when speech energy is detected
  const levelNorm = Math.max(0, Math.min(1, (state.audioActivityDbfs + 60) / 45));
  if (levelNorm > 0.04 && state.runtimeState !== "ERROR" && state.runtimeState !== "PAUSED") {
    ctx.fillStyle = RUYAH_PALETTE.activeWordGlow;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2 - 44, 14 + levelNorm * 18, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle =
    state.runtimeState === "ERROR"
      ? RUYAH_PALETTE.warningAmber
      : hearingVoice || state.observedPosition !== null
        ? RUYAH_PALETTE.activeWord
        : RUYAH_PALETTE.accentSage;
  ctx.beginPath();
  ctx.arc(width / 2, height / 2 - 44, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `400 34px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
  ctx.fillStyle = RUYAH_PALETTE.primaryText;
  const labelLines = wrapLatinText(label, width - 220, (t) => ctx.measureText(t).width, 2);
  labelLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, height / 2 + 10 + idx * 42);
  });

  const subY = height / 2 + 22 + labelLines.length * 42;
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
  drawRoundedSurface(ctx, dims.width, dims.height, surfaceFill, RUYAH_PALETTE.hairlineBorder);

  const centerX = dims.width / 2;
  const contentWidth = dims.width - 180;
  const showArabic = state.displayPreference !== "translation-only";
  const showTranslation = state.displayPreference !== "arabic-only";

  // Top subtle metadata bar (Surah name + Ayah coordinate + calm holding dot if uncertain)
  ctx.save();
  ctx.direction = "ltr";
  ctx.textBaseline = "middle";
  ctx.font = `500 ${RUYAH_TYPOGRAPHY.metadataPx}px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
  ctx.fillStyle = RUYAH_PALETTE.secondaryText;
  ctx.textAlign = "left";
  const headerLeft = `${current.surahNameTransliteration} · ${current.surahId}:${current.ayahId}`;
  ctx.fillText(headerLeft, 72, 74);

  if (state.isHoldingLastConfirmed || state.runtimeState === "RESYNCHRONIZING") {
    ctx.textAlign = "right";
    ctx.fillStyle = RUYAH_PALETTE.accentSage;
    ctx.fillText("Holding verified ayah · Listening…", dims.width - 72, 74);
  } else {
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.font = `400 28px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    ctx.fillStyle = RUYAH_PALETTE.secondaryText;
    ctx.fillText(current.surahNameArabic, dims.width - 72, 74);
  }
  ctx.restore();

  if (state.mode === "ambient") {
    const arabicFontPx = current.words.length > 26 ? 60 : RUYAH_TYPOGRAPHY.arabicBasePx;
    ctx.font = `400 ${arabicFontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    const measureArabic = (t: string) => ctx.measureText(t).width;

    let nextY = 230;
    if (showArabic) {
      const win = selectArabicLineWindow(
        current.words,
        state.activeWordIndex,
        contentWidth,
        showTranslation ? 2 : 3,
        measureArabic,
      );
      const lineGap = arabicFontPx * 1.55;
      const startY = showTranslation
        ? win.visibleLines.length === 1
          ? 245
          : 195
        : dims.height / 2 - ((win.visibleLines.length - 1) * lineGap) / 2;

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
      nextY = startY + win.visibleLines.length * lineGap + 24;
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
      const transStartY = showArabic ? Math.max(nextY, 445) : 260;
      transLines.forEach((line, i) => {
        ctx.fillText(line, centerX, transStartY + i * 44);
      });
      ctx.restore();
    }
    return;
  }

  if (state.mode === "follow-along") {
    // 1. Previous ayah (muted silver, subtle top band)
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
        ctx.fillText(prevWin.visibleLines[0].text, centerX, 185);
      }
      ctx.restore();
    }

    // 2. Current ayah (primary visual focus)
    const arabicFontPx = current.words.length > 26 ? 62 : 76;
    ctx.font = `400 ${arabicFontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    if (showArabic) {
      const win = selectArabicLineWindow(
        current.words,
        state.activeWordIndex,
        contentWidth,
        3,
        (t) => ctx.measureText(t).width,
      );
      const lineGap = arabicFontPx * 1.48;
      const blockTop = 440 - ((win.visibleLines.length - 1) * lineGap) / 2;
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
      ctx.font = `400 32px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
      ctx.fillStyle = RUYAH_PALETTE.secondaryText;
      const lines = wrapLatinText(
        current.translationText,
        contentWidth - 60,
        (t) => ctx.measureText(t).width,
        2,
      );
      lines.forEach((line, i) => ctx.fillText(line, centerX, 680 + i * 44));
      ctx.restore();
    }

    // 3. Upcoming ayah (soft preview at bottom)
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
        ctx.fillText(nextWin.visibleLines[0].text, centerX, 910);
      }
      ctx.restore();
    }
    return;
  }

  // Translation Mode: verified English translation prominently framed with Arabic above
  if (showArabic) {
    const arabicFontPx = current.words.length > 26 ? 54 : 64;
    ctx.font = `400 ${arabicFontPx}px ${RUYAH_TYPOGRAPHY.arabicFontFamily}`;
    const win = selectArabicLineWindow(
      current.words,
      state.activeWordIndex,
      contentWidth,
      2,
      (t) => ctx.measureText(t).width,
    );
    const lineGap = arabicFontPx * 1.45;
    const startY = win.visibleLines.length === 1 ? 235 : 195;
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
    ctx.fillStyle = RUYAH_PALETTE.primaryText;
    const lines = wrapLatinText(
      current.translationText,
      contentWidth - 40,
      (t) => ctx.measureText(t).width,
      showArabic ? 4 : 6,
    );
    const startY = showArabic ? 480 : 280;
    lines.forEach((line, i) => ctx.fillText(line, centerX, startY + i * 58));

    // Translator attribution footer
    ctx.font = `400 21px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
    ctx.fillStyle = RUYAH_PALETTE.secondaryText;
    ctx.fillText(current.translatorAttribution, centerX, dims.height - 62);
    ctx.restore();
  }
}
