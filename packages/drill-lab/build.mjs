// Builds KeyQuest into one self-contained HTML file (dist/index.html) that works offline. PianOMG copies it in
// and opens it from its KeyQuest button: there is no separate KeyQuest app any more. Run after the packages are built.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const result = await build({
  entryPoints: [`${dir}src/main.ts`],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  target: 'es2022',
  logLevel: 'warning',
});
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(`${dir}src/shell.html`, 'utf8').replace('/*BUNDLE*/', () => script);
mkdirSync(`${dir}dist`, { recursive: true });
writeFileSync(`${dir}dist/index.html`, html);
console.log(`drill-lab: wrote dist/index.html (${Math.round(html.length / 1024)} KB)`);

// The painted art (see art/CREDITS.md) sits beside the page, in art/, and loads as it is needed.
cpSync(`${dir}art`, `${dir}dist/art`, { recursive: true, filter: (f) => !f.endsWith('icon-1024.png') && !f.endsWith('.py') && !f.includes('/hero/sheets') && !f.endsWith('hero.json') });
console.log('drill-lab: copied the art into dist/art');
