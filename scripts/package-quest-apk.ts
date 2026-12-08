#!/usr/bin/env node
/**
 * Packages the hosted Ruyah WebXR PWA into an installable Meta Quest APK
 * using Google's Bubblewrap Trusted Web Activity (TWA) / Meta Quest PWA wrapper.
 *
 * Usage:
 *   pnpm quest:package https://your-ruyah-domain.example
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const APK_WORK_DIR = path.join(ROOT, ".cache/quest-apk");

const urlArg = process.argv[2];
if (!urlArg || !urlArg.startsWith("https://")) {
  console.log("Ruyah Meta Quest APK Packager (PWA / TWA Wrapper)");
  console.log("");
  console.log("Usage:");
  console.log("  pnpm quest:package https://<your-deployed-ruyah-https-url>");
  console.log("");
  console.log("What this does:");
  console.log("  1. Reads <url>/manifest.webmanifest and app icons (192px / 512px / maskable).");
  console.log("  2. Initializes an Android/Quest TWA project via @bubblewrap/cli in .cache/quest-apk.");
  console.log("  3. Builds app-release-signed.apk ready for `adb install` into your Meta Quest App Library.");
  console.log("");
  console.log("Tip: You can also install directly from Meta Quest Browser without building an APK:");
  console.log("  Open your HTTPS Ruyah URL on Quest -> tap the Install icon in the address bar.");
  process.exit(urlArg ? 1 : 0);
}

const manifestUrl = `${urlArg.replace(/\/+$/, "")}/manifest.webmanifest`;
fs.mkdirSync(APK_WORK_DIR, { recursive: true });

console.log(`Packaging Ruyah Meta Quest APK from ${manifestUrl}...`);
execSync(`npx --yes @bubblewrap/cli init --manifest "${manifestUrl}"`, {
  cwd: APK_WORK_DIR,
  stdio: "inherit",
});
execSync("npx --yes @bubblewrap/cli build", {
  cwd: APK_WORK_DIR,
  stdio: "inherit",
});
console.log(`\nQuest APK ready in ${APK_WORK_DIR}. Install with:`);
console.log(`  adb install -r "${path.join(APK_WORK_DIR, "app-release-signed.apk")}"`);
