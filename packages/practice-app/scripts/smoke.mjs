// Smoke test of the built app: one self-contained page with every screen, ready for the Android app.
import { readFileSync, statSync } from 'node:fs';

const file = new URL('../dist/index.html', import.meta.url);
const html = readFileSync(file, 'utf8');
const needed = ['id="libraryScreen"', 'id="checkScreen"', 'id="practiceScreen"', 'id="settingsScreen"', 'id="sharedScreen"', 'id="listening"', 'pianomg-score-doctor'];
const missing = needed.filter((s) => !html.includes(s));
if (missing.length || html.includes('/*BUNDLE*/')) {
  console.error('practice-app smoke test failed: missing', missing);
  process.exit(1);
}
const kb = Math.round(statSync(file).size / 1024);
if (kb > 4096) {
  console.error(`practice-app smoke test failed: the page is ${kb} KB`);
  process.exit(1);
}
console.log(`practice-app smoke test passed: one ${kb} KB page with all five screens.`);
