#!/usr/bin/env node
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const evalEntry = path.join(ROOT, "packages/evaluation/dist/cli.js");

if (!fs.existsSync(evalEntry)) {
  console.log("Evaluation suite not built in this phase yet.");
  process.exit(0);
}

execSync(`node ${evalEntry}`, { cwd: ROOT, stdio: "inherit" });
