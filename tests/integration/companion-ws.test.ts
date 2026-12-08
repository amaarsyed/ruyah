import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { CompanionServer } from "../../apps/companion/src/server.js";
import type { PositionObserved } from "../../packages/protocol/src/index.js";
import { createNodeQuranResolver } from "../../packages/quran/src/node-loader.js";
import { CompanionWsAdapter } from "../../packages/recognition/src/index.js";
import { RecitationRuntimeOrchestrator } from "../../packages/runtime/src/index.js";

const ASSETS_QURAN_DIR = path.resolve(process.cwd(), "assets/quran");

function waitFor(predicate: () => boolean, timeoutMs = 4_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error("Timed out waiting for condition"));
      setTimeout(tick, 25);
    };
    tick();
  });
}

describe("Companion WS v1 Server ↔ Client Integration & Reconnect Recovery", () => {
  let server: CompanionServer | null = null;
  let adapter: CompanionWsAdapter | null = null;

  afterEach(async () => {
    await adapter?.dispose();
    await server?.stop();
    adapter = null;
    server = null;
  });

  it("streams structured events end-to-end and recovers gracefully after server restart", async () => {
    const quran = createNodeQuranResolver(ASSETS_QURAN_DIR);
    server = new CompanionServer({ port: 0, host: "127.0.0.1" });
    const bound = await server.start();

    adapter = new CompanionWsAdapter({
      url: `ws://127.0.0.1:${bound.port}`,
      initialBackoffMs: 80,
      maxBackoffMs: 250,
      heartbeatIntervalMs: 500,
      WebSocketImpl: WebSocket as unknown as typeof globalThis.WebSocket,
    });

    const orch = new RecitationRuntimeOrchestrator({ quran, adapter });
    await orch.initialize();
    await orch.startListening();

    const makePos = (seq: number, t: number, ayahId: number, wordIndex: number): PositionObserved => ({
      type: "PositionObserved",
      sequence: seq,
      timestampMs: t,
      trackerState: "locked",
      position: { surahId: 1, ayahId, wordIndex, observedAtMs: t, sequence: seq, confidence: 0.92 },
    });

    // Stream initial lock on Al-Fatiha 1:1
    server.broadcastEvent(makePos(1, 500, 1, 1));
    await waitFor(() => orch.getPresentationState().confirmedPosition?.ayahId === 1);
    expect(orch.getPresentationState().runtimeState).toBe("TRACKING");
    expect(orch.getPresentationState().currentAyah?.uthmaniText).toBe(
      "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ",
    );

    // Simulate companion disconnect -> runtime enters RESYNCHRONIZING while holding 1:1
    await server.stop();
    await waitFor(() => orch.getPresentationState().runtimeState === "RESYNCHRONIZING");
    expect(orch.getPresentationState().isHoldingLastConfirmed).toBe(true);
    expect(orch.getPresentationState().currentAyah?.ayahId).toBe(1);

    // Restart companion on same port -> client reconnects automatically and resumes tracking 1:2
    server = new CompanionServer({ port: bound.port, host: "127.0.0.1" });
    await server.start();
    await waitFor(() => (server?.clientCount ?? 0) === 1);

    server.broadcastEvent(makePos(2, 1500, 2, 1));
    await waitFor(() => orch.getPresentationState().confirmedPosition?.ayahId === 2);
    expect(orch.getPresentationState().runtimeState).toBe("TRACKING");
    expect(orch.getPresentationState().currentAyah?.surahId).toBe(1);
    expect(orch.getPresentationState().currentAyah?.ayahId).toBe(2);
  });
});
