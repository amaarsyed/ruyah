import { useEffect, useState } from "react";

export type SpatialPlatform = "meta-quest" | "apple-vision-pro" | "desktop";

export interface XrCapabilities {
  readonly checked: boolean;
  readonly supportsAr: boolean;
  readonly supportsVr: boolean;
  readonly platform: SpatialPlatform;
  /** Higher canvas texture resolution on Apple Vision Pro 4K-per-eye micro-OLED panels */
  readonly canvasResolutionScale: number;
}

export interface PlatformProbeInput {
  readonly supportsAr: boolean;
  readonly supportsVr: boolean;
  readonly userAgent: string;
}

/**
 * Pure capability resolver so platform detection is deterministic and unit-testable.
 * - Vision Pro Safari exposes `immersive-vr` (not `immersive-ar`) on Apple WebKit.
 * - Meta Quest Browser exposes `immersive-ar` (passthrough) and `immersive-vr`.
 */
export function resolveSpatialPlatform(input: PlatformProbeInput): SpatialPlatform {
  const ua = input.userAgent;
  const isAppleWebKit =
    /AppleWebKit/i.test(ua) &&
    !/Chrome|CriOS|Edg|OculusBrowser|Quest|Android/i.test(ua) &&
    /(Macintosh|Mac OS X|visionOS|iPad|iPhone)/i.test(ua);

  if (input.supportsAr) {
    return "meta-quest";
  }
  if ((input.supportsVr && isAppleWebKit) || /visionOS/i.test(ua)) {
    return "apple-vision-pro";
  }
  return "desktop";
}

const INITIAL_CAPABILITIES: XrCapabilities = {
  checked: false,
  supportsAr: false,
  supportsVr: false,
  platform: "desktop",
  canvasResolutionScale: 1,
};

export function useXrCapabilities(): XrCapabilities {
  const [caps, setCaps] = useState<XrCapabilities>(INITIAL_CAPABILITIES);

  useEffect(() => {
    let cancelled = false;

    async function probe() {
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
      const xr = typeof navigator !== "undefined" ? navigator.xr : undefined;
      let supportsAr = false;
      let supportsVr = false;

      if (xr && typeof xr.isSessionSupported === "function") {
        const [ar, vr] = await Promise.all([
          xr.isSessionSupported("immersive-ar").catch(() => false),
          xr.isSessionSupported("immersive-vr").catch(() => false),
        ]);
        supportsAr = Boolean(ar);
        supportsVr = Boolean(vr);
      }

      if (cancelled) return;
      const platform = resolveSpatialPlatform({ supportsAr, supportsVr, userAgent: ua });
      setCaps({
        checked: true,
        supportsAr,
        supportsVr,
        platform,
        canvasResolutionScale: platform === "apple-vision-pro" ? 1.35 : 1,
      });
    }

    void probe();
    return () => {
      cancelled = true;
    };
  }, []);

  return caps;
}
