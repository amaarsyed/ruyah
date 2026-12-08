export interface WrappedArabicLine {
  readonly words: readonly string[];
  /** 1-based global word index of the first word on this line */
  readonly startWordIndex: number;
  /** 1-based global word index of the last word on this line */
  readonly endWordIndex: number;
  readonly text: string;
}

export interface ArabicLineWindow {
  readonly allLines: readonly WrappedArabicLine[];
  readonly visibleLines: readonly WrappedArabicLine[];
  readonly activeLineIndex: number;
  readonly clippedBefore: boolean;
  readonly clippedAfter: boolean;
}

export type TextWidthMeasurer = (text: string) => number;

/**
 * Wraps Uthmani Arabic word tokens into visually balanced RTL lines without
 * ever breaking inside a word or mutating diacritics.
 */
export function wrapArabicWords(
  words: readonly string[],
  maxLineWidthPx: number,
  measureWidth: TextWidthMeasurer,
): WrappedArabicLine[] {
  if (words.length === 0) return [];
  const lines: WrappedArabicLine[] = [];
  let currentWords: string[] = [];
  let startIndex = 1;

  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const candidate = currentWords.length === 0 ? word : `${currentWords.join(" ")} ${word}`;
    if (currentWords.length > 0 && measureWidth(candidate) > maxLineWidthPx) {
      lines.push({
        words: currentWords,
        startWordIndex: startIndex,
        endWordIndex: startIndex + currentWords.length - 1,
        text: currentWords.join(" "),
      });
      currentWords = [word];
      startIndex = i + 1;
    } else {
      currentWords.push(word);
    }
  }

  if (currentWords.length > 0) {
    lines.push({
      words: currentWords,
      startWordIndex: startIndex,
      endWordIndex: startIndex + currentWords.length - 1,
      text: currentWords.join(" "),
    });
  }
  return lines;
}

/**
 * Selects a calm focused window of at most `maxVisibleLines` centered around
 * the active word so long ayahs (e.g., 2:255 or 2:282) remain crisp and
 * unobstructed in the user's spatial field of view.
 */
export function selectArabicLineWindow(
  words: readonly string[],
  activeWordIndex: number | null,
  maxLineWidthPx: number,
  maxVisibleLines: number,
  measureWidth: TextWidthMeasurer,
): ArabicLineWindow {
  const allLines = wrapArabicWords(words, maxLineWidthPx, measureWidth);
  if (allLines.length === 0) {
    return {
      allLines: [],
      visibleLines: [],
      activeLineIndex: -1,
      clippedBefore: false,
      clippedAfter: false,
    };
  }

  let activeLineIndex = 0;
  if (activeWordIndex !== null) {
    const found = allLines.findIndex(
      (line) => activeWordIndex >= line.startWordIndex && activeWordIndex <= line.endWordIndex,
    );
    if (found >= 0) activeLineIndex = found;
  }

  if (allLines.length <= maxVisibleLines) {
    return {
      allLines,
      visibleLines: allLines,
      activeLineIndex,
      clippedBefore: false,
      clippedAfter: false,
    };
  }

  const half = Math.floor(maxVisibleLines / 2);
  let start = Math.max(0, activeLineIndex - half);
  if (start + maxVisibleLines > allLines.length) {
    start = Math.max(0, allLines.length - maxVisibleLines);
  }
  const end = start + maxVisibleLines;

  return {
    allLines,
    visibleLines: allLines.slice(start, end),
    activeLineIndex: activeLineIndex - start,
    clippedBefore: start > 0,
    clippedAfter: end < allLines.length,
  };
}

/**
 * Wraps LTR English translation text into clean lines within maxLineWidthPx.
 */
export function wrapLatinText(
  text: string,
  maxLineWidthPx: number,
  measureWidth: TextWidthMeasurer,
  maxLines = 4,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measureWidth(candidate) > maxLineWidthPx) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (current && lines.length === maxLines) {
    const last = lines[maxLines - 1] ?? "";
    lines[maxLines - 1] = `${last.replace(/[.,;:\s]+$/, "")}…`;
  }
  return lines;
}

/**
 * Computes the horizontal span (leftX, width, centerX) of a single word inside
 * a center-aligned RTL Arabic line using full-line prefix subtraction so native
 * Arabic shaping and kerning are preserved.
 */
export function measureRtlWordSpan(
  lineWords: readonly string[],
  localWordIndex0: number,
  lineCenterX: number,
  measureWidth: TextWidthMeasurer,
): { leftX: number; width: number; centerX: number } {
  const fullLine = lineWords.join(" ");
  const fullWidth = measureWidth(fullLine);
  const rightEdge = lineCenterX + fullWidth / 2;

  const prefixWords = lineWords.slice(0, localWordIndex0);
  const prefixText = prefixWords.length > 0 ? `${prefixWords.join(" ")} ` : "";
  const activeWord = lineWords[localWordIndex0] ?? "";

  const prefixWidth = prefixText ? measureWidth(prefixText) : 0;
  const wordWidth = measureWidth(activeWord);
  const rightOfWord = rightEdge - prefixWidth;
  const leftX = rightOfWord - wordWidth;
  return {
    leftX,
    width: wordWidth,
    centerX: leftX + wordWidth / 2,
  };
}
