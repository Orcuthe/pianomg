// Builds index.html: bundles app.js (with the packages' built output) and inlines it into shell.html.
// Run from the repo root after `pnpm build`:  node examples/phase-1-demo/build.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const bundle = execFileSync(
  'pnpm',
  ['dlx', 'esbuild@0.25.10', `${dir}app.js`, '--bundle', '--format=iife', '--minify', '--loader:.musicxml=text', '--log-level=warning'],
  { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
);
const safe = bundle.replace(/<\/script/gi, '<\\/script');
writeFileSync(`${dir}index.html`, readFileSync(`${dir}shell.html`, 'utf8').replace('/*BUNDLE*/', () => safe));
console.log(`wrote index.html (${Math.round(safe.length / 1024)} KB of script)`);
