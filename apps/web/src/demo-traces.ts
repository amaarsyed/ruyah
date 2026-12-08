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

function createFatihaTrace(): RecordedSessionTrace {
  const wordCounts = [4, 4, 2, 3, 4, 3, 9];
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
  let seq = 2;
  let t = 450;
  for (let ayah = 1; ayah <= wordCounts.length; ayah++) {
    const built = buildAyahEvents(seq, t, 1, ayah, wordCounts[ayah - 1]!, 520);
    events.push(...built.events);
    seq = built.nextSeq;
    t = built.nextMs;
  }
  return {
    id: "demo-fatiha",
    name: "Surah Al-Fatiha (1:1–7)",
    description: "Continuous word-by-word recitation of Surah Al-Fatiha",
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
