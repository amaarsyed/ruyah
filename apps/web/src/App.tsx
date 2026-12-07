import { Canvas } from "@react-three/fiber";
import { createXRStore, XR } from "@react-three/xr";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";

const xrStore = createXRStore();
const SAMPLE_WORDS = ["بِسْمِ", "ٱللَّهِ", "ٱلرَّحْمَـٰنِ", "ٱلرَّحِيمِ"];

function ArabicCanvasPlane({ activeWordIndex }: { readonly activeWordIndex: number }) {
  const [fontReady, setFontReady] = useState(false);

  useEffect(() => {
    void document.fonts.load('400 72px "Amiri Quran"').then(() => setFontReady(true));
  }, []);

  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "rgba(18, 20, 24, 0.78)";
      ctx.beginPath();
      ctx.roundRect(24, 24, canvas.width - 48, canvas.height - 48, 36);
      ctx.fill();
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '400 84px "Amiri Quran", serif';
      const fullLine = SAMPLE_WORDS.join(" ");
      ctx.fillStyle = "#F5F1E8";
      ctx.fillText(fullLine, canvas.width / 2, 210);
      const totalWidth = ctx.measureText(fullLine).width;
      const before = SAMPLE_WORDS.slice(0, activeWordIndex).join(" ");
      const beforeWidth = ctx.measureText(before ? `${before} ` : "").width;
      const word = SAMPLE_WORDS[activeWordIndex] ?? "";
      const wordWidth = ctx.measureText(word).width;
      const wordCenterX = canvas.width / 2 + totalWidth / 2 - beforeWidth - wordWidth / 2;
      ctx.fillStyle = "#4EC99A";
      ctx.fillText(word, wordCenterX, 210);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [activeWordIndex, fontReady]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={[0, 1.35, -1.75]}>
      <planeGeometry args={[1.1, 0.352]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
}

export function App() {
  const [activeWord, setActiveWord] = useState(0);
  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <div style={{ position: "absolute", top: 20, left: 20, zIndex: 10, display: "flex", gap: 12 }}>
        <button type="button" onClick={() => void xrStore.enterAR()}>Enter Passthrough (AR)</button>
        <button type="button" onClick={() => void xrStore.enterVR()}>Enter VR</button>
        <button type="button" onClick={() => setActiveWord((w) => (w + 1) % SAMPLE_WORDS.length)}>
          Step Word ({activeWord + 1}/{SAMPLE_WORDS.length})
        </button>
      </div>
      <Canvas camera={{ position: [0, 1.5, 0], fov: 60 }}>
        <XR store={xrStore}>
          <ambientLight intensity={0.8} />
          <ArabicCanvasPlane activeWordIndex={activeWord} />
        </XR>
      </Canvas>
    </div>
  );
}
