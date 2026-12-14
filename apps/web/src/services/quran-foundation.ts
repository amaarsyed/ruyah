import type { WordInsight } from "@ruyah/protocol";

interface QuranFoundationAyahResponse {
  readonly source: "quran-foundation";
  readonly env: "prelive" | "production";
  readonly verseKey: string;
  readonly textUthmani: string | null;
  readonly words: readonly WordInsight[];
}

const MAX_CACHE_ENTRIES = 128;
const wordInsightsCache = new Map<string, readonly WordInsight[] | null>();
const inflightRequests = new Map<string, Promise<readonly WordInsight[] | null>>();

function cacheKey(surahId: number, ayahId: number): string {
  return `${surahId}:${ayahId}`;
}

export function getCachedWordInsights(
  surahId: number,
  ayahId: number,
): readonly WordInsight[] | null | undefined {
  return wordInsightsCache.get(cacheKey(surahId, ayahId));
}

/**
 * Fetches scholar-reviewed word-by-word transliteration & English meaning from our
 * server-side Quran Foundation API proxy (`/api/quran/ayah`).
 *
 * Non-blocking and strictly offline-safe: returns `null` silently when offline or
 * when a verse is outside the Pre-Live Surah 1–2 window, allowing Ruyah's local
 * canonical bundle to render uninterrupted.
 */
export async function fetchWordInsights(
  surahId: number,
  ayahId: number,
): Promise<readonly WordInsight[] | null> {
  if (typeof fetch !== "function") return null;

  const key = cacheKey(surahId, ayahId);
  if (wordInsightsCache.has(key)) {
    return wordInsightsCache.get(key) ?? null;
  }

  const existing = inflightRequests.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(`/api/quran/ayah?key=${encodeURIComponent(key)}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        // Cache negative 404 (e.g. Pre-Live surah > 2) for this session to avoid repeated retries
        if (res.status === 404 || res.status === 503) {
          wordInsightsCache.set(key, null);
        }
        return null;
      }
      const data = (await res.json()) as Partial<QuranFoundationAyahResponse>;
      const words = Array.isArray(data.words) && data.words.length > 0 ? data.words : null;
      if (wordInsightsCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = wordInsightsCache.keys().next().value;
        if (oldest) wordInsightsCache.delete(oldest);
      }
      wordInsightsCache.set(key, words);
      return words;
    } catch {
      // Offline or local dev without API — stay 100% silent and offline-first
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}
