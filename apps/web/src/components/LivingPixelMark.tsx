import { useEffect, useRef } from "react";
import { GRID_W, LOGO_BOX, finalBits, loopBits } from "../launch/ruyah";

export interface LivingPixelMarkProps {
  /** Freeze on the static mark when reduced motion is preferred. */
  readonly reducedMotion?: boolean;
  /** CSS class name for layout sizing. */
  readonly className?: string;
}

const WHITE = 0xffffffff;
const TRANSPARENT = 0x00000000;

/**
 * Renders the exact pixel-grid Ruyah brand mark (Book + R + Square-Eyed Mascot)
 * from `loopBits(tau)` cropped tightly to `LOGO_BOX` (146×42) onto a transparent
 * nearest-neighbor canvas so the mascot keeps blinking gently on its 4 s beat loop.
 */
export function LivingPixelMark({ reducedMotion = false, className }: LivingPixelMarkProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { x: ox, y: oy, w, h } = LOGO_BOX;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const image = ctx.createImageData(w, h);
    const px32 = new Uint32Array(image.data.buffer);

    const draw = (bits: Uint8Array) => {
      for (let r = 0; r < h; r++) {
        const srcRow = (oy + r) * GRID_W + ox;
        const dstRow = r * w;
        for (let c = 0; c < w; c++) {
          px32[dstRow + c] = bits[srcRow + c] ? WHITE : TRANSPARENT;
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const sysReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || sysReduced) {
      draw(finalBits());
      return;
    }

    const start = performance.now();
    let raf = 0;
    let lastStep = -1;

    const tick = () => {
      const elapsedSec = (performance.now() - start) / 1000;
      // Step at 12 FPS matching ruyah.ts so we only blit pixels when a step changes
      const step = Math.floor(elapsedSec * 12);
      if (step !== lastStep) {
        lastStep = step;
        draw(loopBits(elapsedSec));
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className={className ?? "living-pixel-mark"}
      aria-label="Ruyah pixel mark"
      role="img"
    />
  );
}
