import { createServerClient, type ServerClient } from "@quranjs/api/server";

const VERSE_KEY_RE = /^(\d{1,3}):(\d{1,3})$/;

const PRELIVE_SERVICES = {
  gatewayUrl: "https://apis-prelive.quran.foundation",
  oauth2BaseUrl: "https://prelive-oauth2.quran.foundation",
} as const;

let cachedClient: ServerClient | null = null;
let cachedKey = "";

function getClient(): { client: ServerClient; env: "prelive" | "production" } | null {
  const clientId = process.env.QURAN_FOUNDATION_CLIENT_ID?.trim();
  const clientSecret = process.env.QURAN_FOUNDATION_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  const rawEnv = process.env.QURAN_FOUNDATION_ENV?.trim().toLowerCase();
  const env: "prelive" | "production" = rawEnv === "production" ? "production" : "prelive";
  const key = `${env}:${clientId}`;

  if (cachedClient && cachedKey === key) {
    return { client: cachedClient, env };
  }

  cachedClient = createServerClient({
    clientId,
    clientSecret,
    contentScopeMode: "granular",
    ...(env === "prelive" ? { services: PRELIVE_SERVICES } : {}),
  });
  cachedKey = key;
  return { client: cachedClient, env };
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const key = url.searchParams.get("key")?.trim() ?? "";
  const match = VERSE_KEY_RE.exec(key);
  if (!match) {
    return new Response(
      JSON.stringify({ error: "Invalid verse key. Expected format S:A (e.g. 1:2)" }),
      {
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  const surahId = Number(match[1]);
  const ayahId = Number(match[2]);
  if (surahId < 1 || surahId > 114 || ayahId < 1 || ayahId > 286) {
    return new Response(JSON.stringify({ error: "Verse key out of canonical Qur'an range" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const resolved = getClient();
  if (!resolved) {
    return new Response(
      JSON.stringify({ error: "Quran Foundation API credentials not configured on server" }),
      {
        status: 503,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  try {
    const verseKey = `${surahId}:${ayahId}` as Parameters<
      typeof resolved.client.verses.findByKey
    >[0];
    const verse = await resolved.client.verses.findByKey(verseKey, {
      words: true,
      fields: { textUthmani: true },
      wordFields: { textUthmani: true },
    });

    const rawWords = Array.isArray(verse.words) ? verse.words : [];
    const words = rawWords
      .filter((w) => w.charTypeName === "word")
      .map((w, idx) => ({
        position: idx + 1,
        textUthmani: w.textUthmani ?? w.text ?? "",
        translation: w.translation?.text?.trim() || null,
        transliteration: w.transliteration?.text?.trim() || null,
      }));

    return new Response(
      JSON.stringify({
        source: "quran-foundation",
        env: resolved.env,
        verseKey: verse.verseKey,
        textUthmani: verse.textUthmani ?? null,
        words,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("404") ? 404 : 502;
    return new Response(
      JSON.stringify({
        error: "Unable to fetch verse from Quran Foundation API",
        env: resolved.env,
        detail: message,
      }),
      {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }
}
