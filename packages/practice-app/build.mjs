// Builds the app into one self-contained HTML file (dist/index.html) that works offline,
// and copies it to www/ for the Android app (Capacitor). Run after the packages are built.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const result = await build({
  entryPoints: [`${dir}src/main.ts`],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  target: 'es2022',
  loader: { '.musicxml': 'text' },
  logLevel: 'warning',
});
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(`${dir}src/shell.html`, 'utf8').replace('/*BUNDLE*/', () => script);
for (const out of ['dist', 'www']) {
  mkdirSync(`${dir}${out}`, { recursive: true });
  writeFileSync(`${dir}${out}/index.html`, html);
}
console.log(`practice-app: wrote dist/index.html and www/index.html (${Math.round(html.length / 1024)} KB)`);

// KeyQuest, the game, lives inside PianOMG as a second page, keyquest.html. It is built by its own
// package (packages/drill-lab, built first) and copied in beside index.html.
const keyquest = `${dir}../drill-lab/dist/index.html`;
if (!existsSync(keyquest)) throw new Error('practice-app: KeyQuest is not built yet. Build packages/drill-lab first (pnpm -r run build does).');
const game = readFileSync(keyquest, 'utf8');
for (const out of ['dist', 'www']) {
  writeFileSync(`${dir}${out}/keyquest.html`, game);
  // KeyQuest's pictures, which it loads from art/ beside its page.
  cpSync(`${dir}../drill-lab/dist/art`, `${dir}${out}/art`, { recursive: true });
}
console.log(`practice-app: copied KeyQuest in as keyquest.html (${Math.round(game.length / 1024)} KB)`);
