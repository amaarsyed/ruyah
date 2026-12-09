import { useEffect, useRef } from "react";
import { INTRO_END } from "./ruyah";
import { createRenderer } from "./canvas";

/** Seconds the finished mark stays on screen after loading completes. */
const HOLD_AFTER_READY = 0.75;
/** Static-mark duration when the user prefers reduced motion. */
const REDUCED_MOTION_HOLD = 1;

interface LaunchSplashProps {
  /** True once the app has finished its initial loading. */
  ready: boolean;
  /** Called once when the splash has finished and should be removed. */
  onDone: () => void;
}

/**
 * Full-screen launch animation: wordmark reveal → contraction → transformation into the
 * mark (always plays in full), then the blinking loading loop until the app is ready, then a
 * short hold on the static mark. A key press, click or tap skips it.
 */
export function LaunchSplash({ ready, onDone }: LaunchSplashProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readyRef = useRef(ready);
  const onDoneRef = useRef(onDone);
  readyRef.current = ready;
  onDoneRef.current = onDone;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createRenderer(canvas, 960, 540); // 3x of the 320x180 grid
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let initDoneAt: number | null = null;
    let raf = 0;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      onDoneRef.current();
    };

    const tick = () => {
      const t = (performance.now() - start) / 1000;
      if (reduced) {
        renderer.finalFrame();
        if (readyRef.current && t >= REDUCED_MOTION_HOLD) return finish();
      } else {
        if (initDoneAt === null && readyRef.current) initDoneAt = t;
        renderer.renderLive(t, initDoneAt);
        if (initDoneAt !== null && t >= Math.max(initDoneAt, INTRO_END) + HOLD_AFTER_READY) {
          return finish();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    window.addEventListener("keydown", finish);
    window.addEventListener("pointerdown", finish);
    return () => {
      finished = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", finish);
      window.removeEventListener("pointerdown", finish);
    };
  }, []);

  return (
    <div className="launch-splash" role="status" aria-label="Loading Ruyah">
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
