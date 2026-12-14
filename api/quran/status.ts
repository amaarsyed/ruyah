export async function GET(): Promise<Response> {
  const clientId = process.env.QURAN_FOUNDATION_CLIENT_ID?.trim();
  const clientSecret = process.env.QURAN_FOUNDATION_CLIENT_SECRET?.trim();
  const configured = Boolean(clientId && clientSecret);
  const rawEnv = process.env.QURAN_FOUNDATION_ENV?.trim().toLowerCase();
  const env = configured ? (rawEnv === "production" ? "production" : "prelive") : "unconfigured";

  return new Response(
    JSON.stringify({
      provider: "quran-foundation",
      sdk: "@quranjs/api",
      configured,
      env,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}
