import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  angularDegToMeters,
  measureRtlWordSpan,
  selectArabicLineWindow,
  wrapLatinText,
} from "../../packages/design-system/src/index.js";
import { DEFAULT_COMFORT_SETTINGS } from "../../packages/protocol/src/index.js";
import { createNodeQuranResolver } from "../../packages/quran/src/node-loader.js";
import {
  computeComfortPose,
  exceedsAnchoringDeadzone,
} from "../../packages/spatial/src/anchoring.js";

const ASSETS_QURAN_DIR = path.resolve(process.cwd(), "assets/quran");

describe("Spatial Design System, RTL Arabic Wrapping & Anchoring Math", () => {
  const quran = createNodeQuranResolver(ASSETS_QURAN_DIR);
  const mockMeasure = (text: string) => text.length * 18;

  it("computes physically accurate angular width at virtual distance", () => {
    // 2 * 1.75 * tan(15 deg) ~= 0.9378 m
    const width = angularDegToMeters(30, 1.75);
    expect(width).toBeCloseTo(0.9378, 3);
  });

  it("wraps long ayahs (2:255 & 2:282) and keeps active word centered in the visible window", () => {
    const kursiy = quran.getAyahView(2, 255, "en-saheeh")!;
    const dayn = quran.getAyahView(2, 282, "en-saheeh")!;

    for (const targetWord of [1, Math.floor(dayn.words.length / 2), dayn.words.length]) {
      const win = selectArabicLineWindow(dayn.words, targetWord, 1200, 3, mockMeasure);
      expect(win.visibleLines.length).toBeLessThanOrEqual(3);
      const activeLine = win.visibleLines[win.activeLineIndex];
      expect(activeLine).toBeDefined();
      expect(targetWord).toBeGreaterThanOrEqual(activeLine!.startWordIndex);
      expect(targetWord).toBeLessThanOrEqual(activeLine!.endWordIndex);
    }

    // RTL word span moves strictly right-to-left as word index increases
    const lineWords = kursiy.words.slice(0, 4);
    const w0 = measureRtlWordSpan(lineWords, 0, 960, mockMeasure);
    const w1 = measureRtlWordSpan(lineWords, 1, 960, mockMeasure);
    const w2 = measureRtlWordSpan(lineWords, 2, 960, mockMeasure);
    expect(w0.centerX).toBeGreaterThan(w1.centerX);
    expect(w1.centerX).toBeGreaterThan(w2.centerX);

    const wrappedTrans = wrapLatinText(kursiy.translationText, 900, (t) => t.length * 10, 3);
    expect(wrappedTrans.length).toBeLessThanOrEqual(3);
  });

  it("places panel below gaze at configured distance and respects angular deadzone", () => {
    const headPos = new THREE.Vector3(0, 1.6, 0);
    const headQuat = new THREE.Quaternion();
    const pose = computeComfortPose(headPos, headQuat, DEFAULT_COMFORT_SETTINGS);

    // Distance from head to panel matches distanceM (1.75 m) and sits below eye level (-12 deg)
    expect(pose.position.distanceTo(headPos)).toBeCloseTo(DEFAULT_COMFORT_SETTINGS.distanceM, 4);
    expect(pose.position.y).toBeLessThan(headPos.y);
    expect(pose.position.z).toBeLessThan(0);

    // Small 5 deg head yaw stays inside 12 deg deadzone (no jitter)
    const smallTurn = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      (5 * Math.PI) / 180,
    );
    expect(exceedsAnchoringDeadzone(headPos, smallTurn, pose.position)).toBe(false);

    // Large 25 deg head yaw exceeds deadzone -> triggers smooth follow
    const largeTurn = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      (25 * Math.PI) / 180,
    );
    expect(exceedsAnchoringDeadzone(headPos, largeTurn, pose.position)).toBe(true);
  });
});
