import type { CanonicalAyahRef, PositionObserved, RuntimeEvent } from "@ruyah/protocol";

export interface EvaluationScenario {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly events: readonly RuntimeEvent[];
  readonly expectedFinalAyah: CanonicalAyahRef;
  readonly expectedFinalWord: number | null;
  readonly allowedAyahSequence: readonly CanonicalAyahRef[];
  readonly expectRejectedEvents?: number;
  readonly expectFinalState?: "TRACKING" | "UNCERTAIN" | "RESYNCHRONIZING";
}

function pos(
  seq: number,
  t: number,
  surahId: number,
  ayahId: number,
  wordIndex: number,
  confidence = 0.91,
  trackerState: "acquiring" | "locked" | "ambiguous" = "locked",
): PositionObserved {
  return {
    type: "PositionObserved",
    sequence: seq,
    timestampMs: t,
    trackerState,
    inferenceDurationMs: 38,
    position: { surahId, ayahId, wordIndex, observedAtMs: t, sequence: seq, confidence },
  };
}

function modelInit(): RuntimeEvent {
  return {
    type: "ModelInitialized",
    sequence: 1,
    timestampMs: 0,
    modelVersion: "deterministic-eval-fixture",
    referenceVersion: "ref-v3",
    tier: "lite",
    executionProvider: "deterministic-playback",
    initDurationMs: 1,
    fromCache: true,
  };
}

export function buildEvaluationCorpus(): readonly EvaluationScenario[] {
  return [
    // 1. Single ayah recognition
    {
      id: "01-single-ayah",
      name: "Single ayah recognition (Al-Fatiha 1:1)",
      category: "core",
      events: [
        modelInit(),
        pos(2, 300, 1, 1, 1, 0.72, "acquiring"),
        pos(3, 620, 1, 1, 2, 0.91),
        pos(4, 960, 1, 1, 3, 0.93),
        pos(5, 1300, 1, 1, 4, 0.95),
      ],
      expectedFinalAyah: { surahId: 1, ayahId: 1 },
      expectedFinalWord: 4,
      allowedAyahSequence: [{ surahId: 1, ayahId: 1 }],
    },

    // 2. Continuous surah recognition
    {
      id: "02-continuous-surah",
      name: "Continuous surah recognition (Al-Ikhlas 112:1–4)",
      category: "core",
      events: [
        modelInit(),
        pos(2, 400, 112, 1, 1, 0.9),
        pos(3, 850, 112, 1, 4, 0.93),
        pos(4, 1400, 112, 2, 1, 0.91),
        pos(5, 1800, 112, 2, 2, 0.92),
        pos(6, 2300, 112, 3, 1, 0.9),
        pos(7, 2900, 112, 3, 5, 0.92),
        pos(8, 3400, 112, 4, 1, 0.91),
        pos(9, 4100, 112, 4, 5, 0.94),
      ],
      expectedFinalAyah: { surahId: 112, ayahId: 4 },
      expectedFinalWord: 5,
      allowedAyahSequence: [
        { surahId: 112, ayahId: 1 },
        { surahId: 112, ayahId: 2 },
        { surahId: 112, ayahId: 3 },
        { surahId: 112, ayahId: 4 },
      ],
    },

    // 3. Different reciters (lower-confidence voice profile requiring multi-frame acquire)
    {
      id: "03-reciter-variance",
      name: "Reciter acoustic variance (moderate confidence profile)",
      category: "reciters",
      events: [
        modelInit(),
        pos(2, 400, 108, 1, 1, 0.64, "acquiring"),
        pos(3, 820, 108, 1, 2, 0.68, "acquiring"),
        pos(4, 1300, 108, 1, 3, 0.76, "locked"),
        pos(5, 1800, 108, 2, 1, 0.78, "locked"),
        pos(6, 2400, 108, 3, 4, 0.81, "locked"),
      ],
      expectedFinalAyah: { surahId: 108, ayahId: 3 },
      expectedFinalWord: 4,
      allowedAyahSequence: [
        { surahId: 108, ayahId: 1 },
        { surahId: 108, ayahId: 2 },
        { surahId: 108, ayahId: 3 },
      ],
    },

    // 4. Different recitation speeds (fast hadr cadence 140 ms/word)
    {
      id: "04-fast-recitation-speed",
      name: "Fast recitation speed (Hadr cadence)",
      category: "speed",
      events: [
        modelInit(),
        pos(2, 140, 103, 1, 1, 0.9),
        pos(3, 280, 103, 2, 1, 0.91),
        pos(4, 420, 103, 2, 4, 0.92),
        pos(5, 560, 103, 3, 1, 0.91),
        pos(6, 700, 103, 3, 9, 0.93),
      ],
      expectedFinalAyah: { surahId: 103, ayahId: 3 },
      expectedFinalWord: 9,
      allowedAyahSequence: [
        { surahId: 103, ayahId: 1 },
        { surahId: 103, ayahId: 2 },
        { surahId: 103, ayahId: 3 },
      ],
    },

    // 5. Starting mid-surah
    {
      id: "05-mid-surah-entry",
      name: "Mid-surah entry (Al-Baqarah 2:255)",
      category: "navigation",
      events: [
        modelInit(),
        pos(2, 500, 2, 255, 1, 0.78, "acquiring"),
        pos(3, 950, 2, 255, 3, 0.91, "locked"),
        pos(4, 1500, 2, 255, 7, 0.94, "locked"),
      ],
      expectedFinalAyah: { surahId: 2, ayahId: 255 },
      expectedFinalWord: 7,
      allowedAyahSequence: [{ surahId: 2, ayahId: 255 }],
    },

    // 6. Repeated words & repeated ayahs
    {
      id: "06-repeated-words-ayahs",
      name: "Repeated words and repeated ayahs",
      category: "reconciliation",
      events: [
        modelInit(),
        pos(2, 400, 1, 2, 1, 0.91),
        pos(3, 800, 1, 2, 3, 0.92),
        // Repeat word 1 within 1:2
        pos(4, 1200, 1, 2, 1, 0.91),
        pos(5, 1600, 1, 2, 4, 0.92),
        // Advance to 1:3 then repeat 1:2 twice to confirm ayah repeat
        pos(6, 2100, 1, 3, 1, 0.92),
        pos(7, 2600, 1, 2, 1, 0.86),
        pos(8, 3000, 1, 2, 2, 0.89),
      ],
      expectedFinalAyah: { surahId: 1, ayahId: 2 },
      expectedFinalWord: 2,
      allowedAyahSequence: [
        { surahId: 1, ayahId: 2 },
        { surahId: 1, ayahId: 3 },
        { surahId: 1, ayahId: 2 },
      ],
    },

    // 7. Silence holds last confirmed ayah calmly
    {
      id: "07-silence-hold",
      name: "Extended silence holds last verified ayah",
      category: "resilience",
      events: [
        modelInit(),
        pos(2, 500, 1, 4, 1, 0.92),
        pos(3, 900, 1, 4, 3, 0.93),
        {
          type: "AudioFrameReceived",
          sequence: 4,
          timestampMs: 8_000,
          sampleRate: 16_000,
          sampleCount: 1600,
          rmsDbfs: -98,
          queueDepth: 0,
          droppedFrames: 0,
        },
      ],
      expectedFinalAyah: { surahId: 1, ayahId: 4 },
      expectedFinalWord: 3,
      allowedAyahSequence: [{ surahId: 1, ayahId: 4 }],
      expectFinalState: "UNCERTAIN",
    },

    // 8. Background noise & ambiguous bursts
    {
      id: "08-background-noise",
      name: "Background noise / ambiguous bursts do not corrupt display",
      category: "resilience",
      events: [
        modelInit(),
        pos(2, 400, 1, 5, 1, 0.92),
        pos(3, 800, 1, 5, 2, 0.93),
        pos(4, 1200, 55, 13, 1, 0.25, "ambiguous"),
        pos(5, 1600, 18, 1, 1, 0.31, "ambiguous"),
        pos(6, 2100, 1, 5, 4, 0.91, "locked"),
      ],
      expectedFinalAyah: { surahId: 1, ayahId: 5 },
      expectedFinalWord: 4,
      allowedAyahSequence: [{ surahId: 1, ayahId: 5 }],
    },

    // 9. Temporary microphone interruption & recovery
    {
      id: "09-mic-interruption",
      name: "Temporary microphone interruption and clean recovery",
      category: "recovery",
      events: [
        modelInit(),
        pos(2, 400, 1, 6, 1, 0.92),
        { type: "TrackingLost", sequence: 3, timestampMs: 1200, reason: "mic_interrupted" },
        pos(4, 2400, 1, 7, 1, 0.9, "locked"),
        pos(5, 2900, 1, 7, 3, 0.92, "locked"),
      ],
      expectedFinalAyah: { surahId: 1, ayahId: 7 },
      expectedFinalWord: 3,
      allowedAyahSequence: [
        { surahId: 1, ayahId: 6 },
        { surahId: 1, ayahId: 7 },
      ],
    },

    // 10. Companion transport disconnect & recovery
    {
      id: "10-transport-disconnect",
      name: "Companion WebSocket disconnect and recovery",
      category: "recovery",
      events: [
        modelInit(),
        pos(2, 400, 114, 1, 1, 0.92),
        {
          type: "TrackingLost",
          sequence: 3,
          timestampMs: 1500,
          reason: "transport_disconnected",
        },
        pos(4, 3000, 114, 2, 1, 0.91),
        pos(5, 3500, 114, 3, 2, 0.93),
      ],
      expectedFinalAyah: { surahId: 114, ayahId: 3 },
      expectedFinalWord: 2,
      allowedAyahSequence: [
        { surahId: 114, ayahId: 1 },
        { surahId: 114, ayahId: 2 },
        { surahId: 114, ayahId: 3 },
      ],
    },

    // 11. Out-of-order & stale recognition events
    {
      id: "11-out-of-order-stale",
      name: "Out-of-order sequences and stale timestamps rejected",
      category: "reconciliation",
      events: [
        modelInit(),
        pos(10, 1000, 112, 1, 1, 0.92),
        pos(11, 1400, 112, 1, 3, 0.93),
        // Out-of-order sequence
        pos(9, 1500, 2, 1, 1, 0.99),
        // Stale timestamp (> 150ms older)
        pos(12, 900, 3, 1, 1, 0.99),
        pos(13, 1800, 112, 1, 4, 0.94),
      ],
      expectedFinalAyah: { surahId: 112, ayahId: 1 },
      expectedFinalWord: 4,
      allowedAyahSequence: [{ surahId: 112, ayahId: 1 }],
      expectRejectedEvents: 2,
    },

    // 12. Incorrect transient position observations prevented
    {
      id: "12-spurious-jump-rejection",
      name: "Spurious distant-surah predictions never flash incorrect Qur'an text",
      category: "safety",
      events: [
        modelInit(),
        pos(2, 400, 36, 1, 1, 0.92),
        pos(3, 800, 36, 2, 1, 0.91),
        // Two conflicting spurious jumps (neither reaches 3 confirmations)
        pos(4, 1100, 99, 1, 1, 0.85),
        pos(5, 1400, 88, 1, 1, 0.85),
        pos(6, 1800, 36, 3, 1, 0.93),
      ],
      expectedFinalAyah: { surahId: 36, ayahId: 3 },
      expectedFinalWord: 1,
      allowedAyahSequence: [
        { surahId: 36, ayahId: 1 },
        { surahId: 36, ayahId: 2 },
        { surahId: 36, ayahId: 3 },
      ],
    },

    // 13. Long ayah progression (Ayat al-Dayn 2:282)
    {
      id: "13-long-ayah-282",
      name: "Longest ayah in Qur'an (Al-Baqarah 2:282)",
      category: "typography-runtime",
      events: [
        modelInit(),
        pos(2, 400, 2, 282, 1, 0.92),
        pos(3, 1200, 2, 282, 30, 0.92),
        pos(4, 2400, 2, 282, 75, 0.93),
        pos(5, 3600, 2, 282, 120, 0.94),
      ],
      expectedFinalAyah: { surahId: 2, ayahId: 282 },
      expectedFinalWord: 120,
      allowedAyahSequence: [{ surahId: 2, ayahId: 282 }],
    },

    // 14. Surah transitions (including Surah 8 -> Surah 9 without Bismillah)
    {
      id: "14-surah-transition-8-to-9",
      name: "Surah transition 8:75 → 9:1 (no Bismillah header)",
      category: "navigation",
      events: [
        modelInit(),
        pos(2, 400, 8, 75, 1, 0.92),
        pos(3, 900, 8, 75, 20, 0.93),
        pos(4, 1500, 9, 1, 1, 0.92),
        pos(5, 2000, 9, 1, 5, 0.94),
      ],
      expectedFinalAyah: { surahId: 9, ayahId: 1 },
      expectedFinalWord: 5,
      allowedAyahSequence: [
        { surahId: 8, ayahId: 75 },
        { surahId: 9, ayahId: 1 },
      ],
    },
  ];
}
