import type { PositionObserved, RuntimeEvent } from "@ruyah/protocol";
import type { RecordedSessionTrace } from "@ruyah/recognition";

function obs(
  sequence: number,
  t: number,
  surahId: number,
  ayahId: number,
  wordIndex: number,
  confidence = 0.92,
  trackerState: "acquiring" | "locked" | "ambiguous" = "locked",
): PositionObserved {
  return {
    type: "PositionObserved",
    sequence,
    timestampMs: t,
    trackerState,
    inferenceDurationMs: 42,
    position: {
      surahId,
      ayahId,
      wordIndex,
      observedAtMs: t,
      sequence,
      confidence,
    },
  };
}

function buildAyahEvents(
  startSeq: number,
  startMs: number,
  surahId: number,
  ayahId: number,
  wordCount: number,
  msPerWord = 520,
): { events: RuntimeEvent[]; nextSeq: number; nextMs: number } {
  const events: RuntimeEvent[] = [];
  let seq = startSeq;
  let t = startMs;
  for (let w = 1; w <= wordCount; w++) {
    events.push(obs(seq++, t, surahId, ayahId, w, 0.91));
    t += msPerWord;
  }
  return { events, nextSeq: seq, nextMs: t + 380 };
}

/**
 * Verified QUL / Quran Foundation millisecond word segments for Mishary Rashid Alafasy
 * reciting Surah Al-Fatihah (1:1–1:7, `/audio/al-fatihah-alafasy.mp3`, 46.5s).
 * Tuple format: [ayahId, wordIndex, startMs]
 */
const QUL_FATIHA_WORD_SEGMENTS: ReadonlyArray<readonly [number, number, number]> = [
  // 1:1 (0..6090ms)
  [1, 1, 0],
  [1, 2, 580],
  [1, 3, 1409],
  [1, 4, 2502],
  // 1:2 (6025..11550ms)
  [2, 1, 6025],
  [2, 2, 7025],
  [2, 3, 7885],
  [2, 4, 8515],
  // 1:3 (11615..16180ms)
  [3, 1, 11615],
  [3, 2, 12855],
  // 1:4 (16245..20830ms)
  [4, 1, 16245],
  [4, 2, 17065],
  [4, 3, 17665],
  // 1:5 (20885..27520ms)
  [5, 1, 20885],
  [5, 2, 21875],
  [5, 3, 22645],
  [5, 4, 23765],
  // 1:6 (27585..33110ms)
  [6, 1, 27585],
  [6, 2, 28325],
  [6, 3, 29225],
  // 1:7 (33185..46360ms)
  [7, 1, 33185],
  [7, 2, 33935],
  [7, 3, 34855],
  [7, 4, 35875],
  [7, 5, 36805],
  [7, 6, 37395],
  [7, 7, 38565],
  [7, 8, 39565],
  [7, 9, 39855],
];

function createFatihaTrace(): RecordedSessionTrace {
  const events: RuntimeEvent[] = [
    {
      type: "ModelInitialized",
      sequence: 1,
      timestampMs: 0,
      modelVersion: "tilawa-v3-lite-c16-l256-int8 (QUL word segments)",
      referenceVersion: "ref-v3",
      tier: "lite",
      executionProvider: "recorded-playback",
      initDurationMs: 0,
      fromCache: true,
    },
  ];
  let seq = 2;
  for (const [ayahId, wordIndex, startMs] of QUL_FATIHA_WORD_SEGMENTS) {
    events.push(obs(seq++, startMs, 1, ayahId, wordIndex, 0.94, "locked"));
  }
  return {
    id: "demo-fatiha",
    name: "Surah Al-Fatihah (1:1–7 · Mishary Alafasy Audio)",
    description: "Audible recitation synced to verified QUL millisecond word segments",
    audioUrl: "/audio/al-fatihah-alafasy.mp3",
    reciterName: "Mishary Rashid Alafasy",
    events,
  };
}

function createIkhlasTransitionTrace(): RecordedSessionTrace {
  const events: RuntimeEvent[] = [
    {
      type: "ModelInitialized",
      sequence: 1,
      timestampMs: 0,
      modelVersion: "tilawa-v2-lite-c16-l128-int8 (recorded demo)",
      referenceVersion: "ref-v3",
      tier: "lite",
      executionProvider: "recorded-playback",
      initDurationMs: 0,
      fromCache: true,
    },
  ];
  const segments: Array<[number, number, number]> = [
    [112, 1, 4],
    [112, 2, 2],
    [112, 3, 5],
    [112, 4, 5],
    [113, 1, 4],
    [113, 2, 4],
  ];
  let seq = 2;
  let t = 400;
  for (const [s, a, wc] of segments) {
    const built = buildAyahEvents(seq, t, s, a, wc, 480);
    events.push(...built.events);
    seq = built.nextSeq;
    t = built.nextMs;
  }
  return {
    id: "demo-ikhlas-falaq",
    name: "Al-Ikhlas → Al-Falaq (Surah Transition)",
    description: "Demonstrates seamless surah boundary transition and Bismillah header",
    events,
  };
}

function createKursiResilienceTrace(): RecordedSessionTrace {
  const events: RuntimeEvent[] = [
    {
      type: "ModelInitialized",
      sequence: 1,
      timestampMs: 0,
      modelVersion: "tilawa-v2-lite-c16-l128-int8 (recorded demo)",
      referenceVersion: "ref-v3",
      tier: "lite",
      executionProvider: "recorded-playback",
      initDurationMs: 0,
      fromCache: true,
    },
  ];
  const part1 = buildAyahEvents(2, 400, 2, 255, 16, 460);
  events.push(...part1.events);
  let seq = part1.nextSeq;
  let t = part1.nextMs;

  // Inject single spurious jump to 36:1 (reconciler holds 2:255 calmly!)
  events.push(obs(seq++, t, 36, 1, 1, 0.78, "locked"));
  t += 550;

  // Continue Ayat al-Kursi words 17..35 cleanly
  for (let w = 17; w <= 35; w++) {
    events.push(obs(seq++, t, 2, 255, w, 0.93, "locked"));
    t += 440;
  }

  return {
    id: "demo-kursi-resilience",
    name: "Ayat al-Kursi (2:255 · Mid-Surah + Long Ayah)",
    description: "Mid-surah entry, multi-line scrolling window, and spurious-jump resilience",
    events,
  };
}

export const DEMO_TRACES: readonly RecordedSessionTrace[] = [
  createFatihaTrace(),
  createIkhlasTransitionTrace(),
  createKursiResilienceTrace(),
];
