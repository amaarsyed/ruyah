import type { RuntimeEvent } from "@ruyah/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TilawaWebWorkerAdapter } from "../../packages/recognition/src/tilawa-web-adapter.js";

class MockResilientWorker {
  static instances: MockResilientWorker[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  readonly posted: unknown[] = [];
  terminated = false;

  constructor() {
    MockResilientWorker.instances.push(this);
  }

  postMessage(msg: unknown): void {
    this.posted.push(msg);
    const data = msg as { type?: string };
    if (data.type === "init") {
      queueMicrotask(() => {
        if (!this.terminated) {
          this.onmessage?.({ data: { type: "initialized" } } as MessageEvent);
        }
      });
    }
  }

  terminate(): void {
    this.terminated = true;
  }

  simulateCrash(message = "Simulated WASM OOM"): void {
    this.onerror?.({
      message,
      filename: "tilawa-worker.js",
      lineno: 54,
      preventDefault: vi.fn(),
    } as unknown as ErrorEvent);
  }
}

describe("TilawaWebWorkerAdapter — Crash Recovery & Resilience", () => {
  const originalWorker = globalThis.Worker;

  afterEach(() => {
    MockResilientWorker.instances = [];
    globalThis.Worker = originalWorker;
  });

  it("automatically restarts the worker on runtime crash and resumes active session", async () => {
    globalThis.Worker = MockResilientWorker as unknown as typeof Worker;

    const adapter = new TilawaWebWorkerAdapter({ maxWorkerRestarts: 2 });
    const events: RuntimeEvent[] = [];
    adapter.subscribe((ev) => events.push(ev));

    await adapter.initialize();
    await adapter.startSession();
    expect(MockResilientWorker.instances).toHaveLength(1);

    // Simulate an unexpected worker crash mid-session
    const firstWorker = MockResilientWorker.instances[0]!;
    firstWorker.simulateCrash("Simulated WASM OOM");

    // Wait for backoff (250ms) + restart
    await new Promise((r) => setTimeout(r, 350));

    expect(firstWorker.terminated).toBe(true);
    expect(MockResilientWorker.instances).toHaveLength(2);

    const secondWorker = MockResilientWorker.instances[1]!;
    const msgTypes = secondWorker.posted.map((m) => (m as { type: string }).type);
    expect(msgTypes).toContain("init");
    expect(msgTypes).toContain("start");

    // Emitted calm TrackingLost("worker_restarting") instead of fatal RuntimeError
    expect(events.some((e) => e.type === "TrackingLost" && e.reason === "worker_restarting")).toBe(
      true,
    );
    expect(events.some((e) => e.type === "RuntimeError")).toBe(false);

    await adapter.dispose();
    expect(secondWorker.terminated).toBe(true);
  });
});
