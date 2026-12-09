/**
 * Bundles src/main.ts (with src/ruyah.ts and src/canvas.ts) into one IIFE and
 * inlines it, together with the reference logo, into a single self-contained
 * ruyah.html.
 *
 *   node scripts/build-html.ts
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const result = await build({
  entryPoints: [resolve(root, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  platform: 'browser',
  write: false,
  legalComments: 'none',
});
const bundle = result.outputFiles[0]?.text;
if (!bundle) throw new Error('esbuild produced no output');
if (bundle.includes('</script')) throw new Error('bundle contains </script>; cannot inline');

const template = readFileSync(resolve(root, 'src/index.template.html'), 'utf8');
const logo = readFileSync(resolve(root, 'assets/ruyah-logo.png')).toString('base64');
// Function replacers: the bundle may contain `$` sequences that a string replacement would interpret.
const html = template
  .replace('{{LOGO_BASE64}}', () => logo)
  .replace('{{BUNDLE}}', () => bundle.trimEnd());

const out = resolve(root, 'ruyah.html');
writeFileSync(out, html);
console.log(`ruyah.html → ${out} (${(html.length / 1024).toFixed(0)} KB, bundle ${(bundle.length / 1024).toFixed(1)} KB)`);
