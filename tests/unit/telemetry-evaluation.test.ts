import path from "node:path";
import { describe, expect, it } from "vitest";
import { runFullEvaluationSuite } from "../../packages/evaluation/src/index.js";
import { createNodeQuranResolver } from "../../packages/quran/src/node-loader.js";
import { TelemetryCollector, computePercentiles } from "../../packages/telemetry/src/index.js";

const ASSETS_QURAN_DIR = path.resolve(process.cwd(), "assets/quran");

describe("Telemetry Collector & 14-Scenario Deterministic Evaluation Suite", () => {
  it("computes accurate P50/P95/P99 latency percentiles and XR dropped frames", () => {
    const p = computePercentiles([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(p.p50Ms).toBe(50);
    expect(p.p95Ms).toBe(100);
    expect(p.maxMs).toBe(100);

    const collector = new TelemetryCollector(32);
    collector.recordXrFrame(11.1); // 90Hz OK
    collector.recordXrFrame(13.8); // 72Hz OK
    collector.recordXrFrame(24.0); // Dropped
    const snap = collector.getSnapshot();
    expect(snap.xrDroppedFrames).toBe(1);
    expect(snap.xrEstimatedFps).toBeGreaterThan(50);
  });

  it("passes all 14 deterministic evaluation scenarios with 100% ayah accuracy and 0 false transitions", async () => {
    const quran = createNodeQuranResolver(ASSETS_QURAN_DIR);
    const report = await runFullEvaluationSuite(quran);

    expect(report.scenariosTotal).toBe(14);
    expect(report.scenariosPassed).toBe(14);
    expect(report.ayahAccuracyPct).toBe(100);
    expect(report.wordAlignmentAccuracyPct).toBe(100);
    expect(report.totalFalseVerseTransitions).toBe(0);
    expect(report.totalCanonicalMappingErrors).toBe(0);
  });
});
