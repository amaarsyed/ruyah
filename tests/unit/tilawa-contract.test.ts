import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  EVENT_SCHEMA_VERSION,
  MODEL_REGISTRY,
  SDK_VERSION,
} from "../../packages/recognition/src/index.js";

const require = createRequire(import.meta.url);

describe("Tilawa v3 (@tilawa/core@2.4.0) upstream contract verification", () => {
  it("exports versioned v1 event schema and v3 model registry with lite and full tiers", () => {
    expect(EVENT_SCHEMA_VERSION).toBe(1);
    expect(typeof SDK_VERSION).toBe("string");
    expect(MODEL_REGISTRY.tiers.length).toBeGreaterThanOrEqual(2);
    const tierNames = MODEL_REGISTRY.tiers.map((t) => t.tier);
    expect(tierNames).toContain("lite");
    expect(tierNames).toContain("full");
    expect(MODEL_REGISTRY.tiers.some((t) => t.id.includes("v3"))).toBe(true);
  });

  it("ships ref-v3.json with 114 surahs and 6,236 canonical Uthmani ayahs", () => {
    const refPath = path.resolve(
      path.dirname(require.resolve("@tilawa/core/package.json")),
      "assets/ref-v3.json",
    );
    const raw = JSON.parse(fs.readFileSync(refPath, "utf8")) as {
      version: string;
      ayahs: Array<{ s: number; a: number; w: string[] }>;
    };
    expect(raw.version).toBe("ref-v3");
    expect(raw.ayahs).toHaveLength(6236);
    const surahs = new Set(raw.ayahs.map((a) => a.s));
    expect(surahs.size).toBe(114);
    // Verify 1:1 Bismillah has 4 Uthmani words
    expect(raw.ayahs[0]).toMatchObject({ s: 1, a: 1 });
    expect(raw.ayahs[0]?.w).toHaveLength(4);
    // Verify 2:1 Alif-Lam-Meem does not shift word index with Bismillah
    const baqarah1 = raw.ayahs.find((a) => a.s === 2 && a.a === 1);
    expect(baqarah1?.w).toHaveLength(1);
  });
});
