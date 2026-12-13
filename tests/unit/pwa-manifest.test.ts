import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC_DIR = path.resolve(process.cwd(), "apps/web/public");
const MANIFEST_PATH = path.join(PUBLIC_DIR, "manifest.webmanifest");
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface WebAppManifest {
  name: string;
  short_name: string;
  start_url: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
  shortcuts?: Array<{ name: string; url: string }>;
}

describe("Meta Quest Installable PWA Manifest & Icons", () => {
  it("provides a valid standalone manifest with required 192px, 512px, and maskable icons", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as WebAppManifest;

    expect(manifest.short_name).toBe("Ruyah");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.background_color).toBe("#000000");
    expect(manifest.theme_color).toBe("#000000");

    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);

    for (const icon of manifest.icons) {
      const iconPath = path.join(PUBLIC_DIR, icon.src.replace(/^\/+/, ""));
      expect(fs.existsSync(iconPath), `Missing icon file: ${icon.src}`).toBe(true);
      const buf = fs.readFileSync(iconPath);
      if (icon.type === "image/png") {
        expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      } else if (icon.type === "image/svg+xml") {
        expect(buf.toString("utf8")).toContain("<svg");
      }
    }
  });

  it("ships Vercel and Netlify deploy configs with required COOP/COEP headers for WebXR + ONNX WASM", () => {
    const vercel = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "vercel.json"), "utf8"),
    ) as {
      outputDirectory: string;
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    expect(vercel.outputDirectory).toBe("apps/web/dist");
    const rootHeaders = vercel.headers.find((h) => h.source === "/(.*)")?.headers ?? [];
    expect(rootHeaders).toContainEqual({
      key: "Cross-Origin-Opener-Policy",
      value: "same-origin",
    });
    expect(rootHeaders).toContainEqual({
      key: "Cross-Origin-Embedder-Policy",
      value: "require-corp",
    });

    const netlify = fs.readFileSync(path.resolve(process.cwd(), "netlify.toml"), "utf8");
    expect(netlify).toContain('publish = "apps/web/dist"');
    expect(netlify).toContain('Cross-Origin-Opener-Policy = "same-origin"');
    expect(netlify).toContain('Cross-Origin-Embedder-Policy = "require-corp"');
  });
});
