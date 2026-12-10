import path from "node:path";
import { describe, expect, it } from "vitest";
import type { PositionObserved, RuntimeEvent } from "../../packages/protocol/src/index.js";
import { createNodeQuranResolver } from "../../packages/quran/src/node-loader.js";
import {
  RecordedPlaybackAdapter,
  SyntheticFixtureAdapter,
  normalizeTilawaEvent,
  type PositionEvent,
} from "../../packages/recognition/src/index.js";
import {
  RecitationRuntimeOrchestrator,
  RuntimeStateMachine,
} from "../../packages/runtime/src/index.js";

const ASSETS_QURAN_DIR = path.resolve(process.cwd(), "assets/quran");

function makeObs(
  seq: number,
  timeMs: number,
  surahId: number,
  ayahId: number,
  wordIndex: number | null,
  trackerState: "acquiring" | "locked" | "ambiguous" = "locked",
  confidence?: number,
): PositionObserved {
  return {
    type: "PositionObserved",
    sequence: seq,
    timestampMs: timeMs,
    trackerState,
    position: {
      surahId,
      ayahId,
      wordIndex,
      observedAtMs: timeMs,
      sequence: seq,
      ...(confidence !== undefined ? { confidence } : {}),
    },
  };
}

describe("Runtime State Machine, Tilawa Normalizer & Temporal Reconciliation", () => {
  const quran = createNodeQuranResolver(ASSETS_QURAN_DIR);

  it("enforces explicit 10-state FSM transitions", () => {
    const fsm = new RuntimeStateMachine();
    expect(fsm.state).toBe("UNINITIALIZED");
    expect(fsm.transition("TRACKING", "illegal_skip", 10)).toBe(false);
    expect(fsm.transition("INITIALIZING", "init", 20)).toBe(true);
    expect(fsm.transition("READY", "done", 30)).toBe(true);
    expect(fsm.transition("LISTENING", "start", 40)).toBe(true);
    expect(fsm.transition("ACQUIRING_POSITION", "speech", 50)).toBe(true);
    expect(fsm.transition("TRACKING", "locked", 60)).toBe(true);
    expect(fsm.transition("UNCERTAIN", "ambiguous", 70)).toBe(true);
    expect(fsm.transition("RESYNCHRONIZING", "lost", 80)).toBe(true);
    expect(fsm.transition("PAUSED", "pause", 90)).toBe(true);
    expect(fsm.transition("LISTENING", "resume", 100)).toBe(true);
    expect(fsm.transition("ERROR", "fault", 110)).toBe(true);
    expect(fsm.transition("READY", "reset", 120)).toBe(true);
  });

  it("normalizes Tilawa v1 position events without fabricating confidence", () => {
    let seq = 0;
    const rawPos: PositionEvent = {
      type: "position",
      v: 1,
      timeMs: 1200,
      referenceVersion: "ref-v3",
      expected: null,
      state: "locked",
      observed: [
        {
          word: { surah: 1, ayah: 1, word: 2 },
          span: { start: { surah: 1, ayah: 1, word: 1 }, end: { surah: 1, ayah: 1, word: 2 } },
          confidence: Number.NaN,
          cost: 0,
          per: 0,
        },
      ],
    };
    const ev = normalizeTilawaEvent(rawPos, { nextSequence: () => ++seq, nowMs: () => 1250 });
    expect(ev?.type).toBe("PositionObserved");
    if (ev?.type === "PositionObserved") {
      expect(ev.position.surahId).toBe(1);
      expect(ev.position.ayahId).toBe(1);
      expect(ev.position.wordIndex).toBe(2);
      expect("confidence" in ev.position).toBe(false);
    }
  });

  it("holds last confirmed ayah against spurious jumps, out-of-order events, and silence, then recovers", async () => {
    const adapter = new SyntheticFixtureAdapter();
    const orch = new RecitationRuntimeOrchestrator({ quran, adapter });
    await orch.initialize();
    await orch.startListening();

    // Acquire and lock onto Al-Ikhlas 112:1 word 1 -> word 2
    adapter.emit(makeObs(10, 1000, 112, 1, 1, "acquiring", 0.72));
    expect(orch.state).toBe("ACQUIRING_POSITION");
    expect(orch.getPresentationState().confirmedPosition).toBeNull();

    adapter.emit(makeObs(11, 1300, 112, 1, 2, "locked", 0.91));
    expect(orch.state).toBe("TRACKING");
    expect(orch.getPresentationState().confirmedPosition).toMatchObject({
      surahId: 112,
      ayahId: 1,
      wordIndex: 2,
    });
    expect(orch.getPresentationState().currentAyah?.uthmaniText).toBe("قُلْ هُوَ ٱللَّهُ أَحَدٌ");

    // Out-of-order sequence & stale timestamp rejected
    adapter.emit(makeObs(9, 900, 2, 255, 1, "locked", 0.99));
    adapter.emit(makeObs(12, 800, 2, 255, 1, "locked", 0.99));
    expect(orch.reconciler.rejectedCount).toBe(2);
    expect(orch.getPresentationState().confirmedPosition?.surahId).toBe(112);

    // Single spurious jump to distant surah (2:255) is held — MUST NOT flash wrong Qur'an text
    adapter.emit(makeObs(13, 1600, 2, 255, 1, "locked", 0.8));
    expect(orch.state).toBe("UNCERTAIN");
    expect(orch.getPresentationState().isHoldingLastConfirmed).toBe(true);
    expect(orch.getPresentationState().confirmedPosition?.surahId).toBe(112);
    expect(orch.getPresentationState().confirmedPosition?.ayahId).toBe(1);

    // Reciter continues sequentially to 112:2 -> recovers smoothly
    adapter.emit(makeObs(14, 2100, 112, 2, 1, "locked", 0.92));
    expect(orch.state).toBe("TRACKING");
    expect(orch.getPresentationState().confirmedPosition).toMatchObject({
      surahId: 112,
      ayahId: 2,
      wordIndex: 1,
    });

    // Repeated ayah (112:1) requires confirmation before moving back
    adapter.emit(makeObs(15, 2600, 112, 1, 1, "locked", 0.85));
    expect(orch.getPresentationState().confirmedPosition?.ayahId).toBe(2);
    adapter.emit(makeObs(16, 3000, 112, 1, 2, "locked", 0.88));
    expect(orch.getPresentationState().confirmedPosition?.ayahId).toBe(1);

    // Genuine sustained mid-surah jump to 2:255 (3 consistent observations) commits cleanly
    adapter.emit(makeObs(17, 4000, 2, 255, 1, "locked", 0.82));
    adapter.emit(makeObs(18, 4300, 2, 255, 2, "locked", 0.86));
    expect(orch.getPresentationState().confirmedPosition?.surahId).toBe(112);
    adapter.emit(makeObs(19, 4600, 2, 255, 3, "locked", 0.91));
    expect(orch.state).toBe("TRACKING");
    expect(orch.getPresentationState().confirmedPosition).toMatchObject({
      surahId: 2,
      ayahId: 255,
      wordIndex: 3,
    });

    // Silence timeout holds last confirmed ayah cleanly
    orch.ingestEvent({
      type: "AudioFrameReceived",
      sequence: 20,
      timestampMs: 12_000,
      sampleRate: 16_000,
      sampleCount: 1600,
      rmsDbfs: -95,
      queueDepth: 0,
      droppedFrames: 0,
    });
    expect(orch.state).toBe("UNCERTAIN");
    expect(orch.getPresentationState().currentAyah?.surahId).toBe(2);
    expect(orch.getPresentationState().currentAyah?.ayahId).toBe(255);
  });

  it("supports deterministic recorded-event playback and surah boundary transitions", async () => {
    const events: RuntimeEvent[] = [
      makeObs(1, 500, 112, 4, 1, "locked", 0.9),
      makeObs(2, 900, 112, 4, 4, "locked", 0.92),
      makeObs(3, 1500, 113, 1, 1, "locked", 0.93),
    ];
    const playback = new RecordedPlaybackAdapter({
      id: "surah-transition",
      name: "112 -> 113",
      description: "Surah transition test",
      events,
    });
    const orch = new RecitationRuntimeOrchestrator({ quran, adapter: playback });
    await orch.initialize();
    await orch.startListening();
    playback.runAllSync();

    const state = orch.getPresentationState();
    expect(state.runtimeState).toBe("TRACKING");
    expect(state.confirmedPosition).toMatchObject({ surahId: 113, ayahId: 1, wordIndex: 1 });
    expect(state.currentAyah?.showBismillahHeader).toBe(true);
    expect(state.previousAyah?.surahId).toBe(112);
    expect(state.previousAyah?.ayahId).toBe(4);
  });

  it("locks immediately on Tilawa v2 fit*separation confidence (>= 0.08) after ambiguous Basmala", async () => {
    const adapter = new SyntheticFixtureAdapter();
    const orch = new RecitationRuntimeOrchestrator({ quran, adapter });
    await orch.initialize();
    await orch.startListening();

    // Opening Basmala is shared across 113 surahs -> Tilawa emits state="ambiguous"
    adapter.emit(makeObs(1, 800, 1, 1, 4, "ambiguous", 0.5));
    expect(orch.state).toBe("ACQUIRING_POSITION");
    expect(orch.getPresentationState().confirmedPosition).toBeNull();
    expect(orch.getPresentationState().observedPosition).toMatchObject({ surahId: 1, ayahId: 1 });

    // Continuing into 1:2 locks with realistic Tilawa v2 fit*separation confidence (0.18 >= 0.08)
    adapter.emit(makeObs(2, 1900, 1, 2, 4, "locked", 0.18));
    expect(orch.state).toBe("TRACKING");
    expect(orch.getPresentationState().confirmedPosition).toMatchObject({
      surahId: 1,
      ayahId: 2,
      wordIndex: 4,
    });
    expect(orch.getPresentationState().currentAyah?.surahNameTransliteration).toBe("Al-Fatihah");
  });
});
