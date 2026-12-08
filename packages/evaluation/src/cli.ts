import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createNodeQuranResolver } from "@ruyah/quran/node";
import { formatBenchmarkMarkdown, runFullEvaluationSuite } from "./runner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../..");

async function main() {
  const quran = createNodeQuranResolver(path.join(ROOT, "assets/quran"));
  const report = await runFullEvaluationSuite(quran);

  const jsonOut = path.join(ROOT, "docs/evaluation/benchmark-latest.json");
  const mdOut = path.join(ROOT, "docs/evaluation/BENCHMARK_REPORT.md");
  fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
  fs.mkdirSync(path.dirname(mdOut), { recursive: true });

  fs.writeFileSync(jsonOut, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  fs.writeFileSync(mdOut, formatBenchmarkMarkdown(report), "utf8");

  console.log(
    `Evaluation complete: ${report.scenariosPassed}/${report.scenariosTotal} passed | ` +
      `ayah=${report.ayahAccuracyPct}% | word=${report.wordAlignmentAccuracyPct}% | ` +
      `falseJumps=${report.totalFalseVerseTransitions} | canonicalErrors=${report.totalCanonicalMappingErrors}`,
  );
  console.log(`  JSON: ${path.relative(ROOT, jsonOut)}`);
  console.log(`  Markdown: ${path.relative(ROOT, mdOut)}`);

  if (report.scenariosPassed !== report.scenariosTotal) {
    process.exit(1);
  }
}

void main();
