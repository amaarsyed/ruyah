import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  analyzeWordTajweed,
  angularDegToMeters,
  measureRtlWordSpan,
  renderPresentationToCanvas,
  selectArabicLineWindow,
  wrapLatinText,
} from "../../packages/design-system/src/index.js";
import { resolveSpatialPlatform } from "../../apps/web/src/hooks/useXrCapabilities.js";
import {
  DEFAULT_COMFORT_SETTINGS,
  type PresentationState,
} from "../../packages/protocol/src/index.js";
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

  it("places panel upright and zoomed-in, follows downward gaze pitch, and respects deadzone", () => {
    const headPos = new THREE.Vector3(0, 1.6, 0);
    const headQuat = new THREE.Quaternion();
    const pose = computeComfortPose(headPos, headQuat, DEFAULT_COMFORT_SETTINGS);

    // Distance matches zoomed-in default (1.15 m) and sits subtly below eye line (-4 deg)
    expect(pose.position.distanceTo(headPos)).toBeCloseTo(DEFAULT_COMFORT_SETTINGS.distanceM, 4);
    expect(pose.position.y).toBeLessThan(headPos.y);
    expect(pose.position.z).toBeLessThan(0);

    // Panel hangs strictly upright (zero backward lectern tilt: forward normal has y === 0)
    const panelNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.quaternion);
    expect(Math.abs(panelNormal.y)).toBeLessThan(1e-5);

    // Looking down 20 deg brings the panel down in front of the user's gaze at exact distanceM
    const lookDown = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      (-20 * Math.PI) / 180,
    );
    const downPose = computeComfortPose(headPos, lookDown, DEFAULT_COMFORT_SETTINGS);
    expect(downPose.position.distanceTo(headPos)).toBeCloseTo(DEFAULT_COMFORT_SETTINGS.distanceM, 4);
    expect(downPose.position.y).toBeLessThan(pose.position.y - 0.25);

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

  it("defaults to frameless transparent mode and draws zero container box or border in waiting & active states", () => {
    expect(DEFAULT_COMFORT_SETTINGS.surfaceStyle).toBe("frameless");
    expect(DEFAULT_COMFORT_SETTINGS.showWordUnderline).toBe(false);

    const strokeRectCalls: number[][] = [];
    const fillRectCalls: number[][] = [];
    const mockCtx = {
      clearRect: () => {},
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      rect: () => {},
      clip: () => {},
      arc: () => {},
      fill: () => {},
      translate: () => {},
      scale: () => {},
      fillText: () => {},
      measureText: (t: string) => ({ width: t.length * 18 }),
      strokeRect: (...args: number[]) => strokeRectCalls.push(args),
      fillRect: (...args: number[]) => fillRectCalls.push(args),
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      direction: "ltr",
      textAlign: "center",
      textBaseline: "middle",
      shadowColor: "",
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
    };
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx,
    } as unknown as HTMLCanvasElement;

    const waitingState: PresentationState = {
      runtimeState: "LISTENING",
      mode: "follow-along",
      displayPreference: "both",
      translationId: "en-saheeh",
      confirmedPosition: null,
      observedPosition: null,
      previousAyah: null,
      currentAyah: null,
      nextAyah: null,
      activeWordIndex: null,
      isHoldingLastConfirmed: false,
      audioActivityDbfs: -80,
      executionProvider: "wasm",
      modelVersion: "tilawa-v2",
      errorMessage: null,
      updatedAtMs: 0,
    };

    renderPresentationToCanvas(mockCanvas, waitingState, "frameless");
    expect(strokeRectCalls.length).toBe(0);
    expect(fillRectCalls.every(([, , w, h]) => w < 100 && h < 100)).toBe(true);

    strokeRectCalls.length = 0;
    fillRectCalls.length = 0;
    const activeState: PresentationState = {
      ...waitingState,
      runtimeState: "TRACKING",
      currentAyah: quran.getAyahView(1, 2, "en-saheeh"),
      activeWordIndex: 2,
    };

    renderPresentationToCanvas(mockCanvas, activeState, "frameless");
    expect(strokeRectCalls.length).toBe(0);
    // No large backdrop box fillRect (only crisp 4px underline & 3px progress hairline)
    expect(fillRectCalls.every(([, , , h]) => h <= 10)).toBe(true);

    // High-DPI micro-OLED scale (1.35x on Apple Vision Pro) scales backing canvas cleanly
    const transforms: number[][] = [];
    const scaledCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        ...mockCtx,
        setTransform: (...args: number[]) => transforms.push(args),
      }),
    } as unknown as HTMLCanvasElement;
    renderPresentationToCanvas(scaledCanvas, activeState, "frameless", 1.35);
    expect(scaledCanvas.width).toBe(Math.round(1920 * 1.35));
    expect(scaledCanvas.height).toBe(Math.round(1080 * 1.35));
    expect(transforms[0]).toEqual([1.35, 0, 0, 1.35, 0, 0]);
  });

  it("identifies Apple Vision Pro, Meta Quest, and Desktop spatial platforms accurately", () => {
    expect(
      resolveSpatialPlatform({
        supportsAr: false,
        supportsVr: true,
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
      }),
    ).toBe("apple-vision-pro");

    expect(
      resolveSpatialPlatform({
        supportsAr: true,
        supportsVr: true,
        userAgent:
          "Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/34.0 Chrome/128.0 Safari/537.36",
      }),
    ).toBe("meta-quest");

    expect(
      resolveSpatialPlatform({
        supportsAr: false,
        supportsVr: false,
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      }),
    ).toBe("desktop");
  });

  it("classifies canonical Uthmani Tajweed rules (Madd, Ghunnah, Qalqalah, Iqlab/Idgham) deterministically", () => {
    expect(DEFAULT_COMFORT_SETTINGS.showTajweed).toBe(false);
    // 1:2 ٱلْعَـٰلَمِينَ carries dagger alif (Madd)
    expect(analyzeWordTajweed("ٱلْعَـٰلَمِينَ")?.rule).toBe("madd");
    // 1:7 وَلَا ٱلضَّآلِّينَ carries Maddah above (Madd)
    expect(analyzeWordTajweed("ٱلضَّآلِّينَ")?.rule).toBe("madd");
    // 114:1 ٱلنَّاسِ carries Noon Mushaddadah (Ghunnah)
    expect(analyzeWordTajweed("ٱلنَّاسِ")?.rule).toBe("ghunnah");
    // 112:3 يَلِدْ carries Dal with Sukun (Qalqalah)
    expect(analyzeWordTajweed("يَلِدْ")?.rule).toBe("qalqalah");
    // Plain word without rule returns null
    expect(analyzeWordTajweed("رَبِّ")).toBeNull();
  });
});
