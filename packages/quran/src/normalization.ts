const ARABIC_DIACRITICS_REGEX =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640]/g;

/**
 * Normalizes Arabic tokens strictly for index-alignment verification against recognizer
 * references. NEVER used to alter displayed canonical Uthmani Qur'an text.
 */
export function normalizeArabicForAlignment(text: string): string {
  return text
    .replace(ARABIC_DIACRITICS_REGEX, "")
    .replace(/[\u0671\u0622\u0623\u0625]/g, "ا")
    .replace(/\u0629/g, "ه")
    .replace(/\u0649/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}
