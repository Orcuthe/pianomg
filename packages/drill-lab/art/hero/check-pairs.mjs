// Draws every kind of pairing the layering rules have to cope with, as contact sheets, so bad
// combinations show up before pupils see them. Run after building the practice app:
//   node packages/drill-lab/art/hero/check-pairs.mjs OUT_DIR   (with the built app served on :8765)
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = process.argv[2] ?? '/tmp/pairs';
mkdirSync(out, { recursive: true });
const lib = JSON.parse(readFileSync(new URL('./hero.json', import.meta.url)));
const ids = (pred) => Object.keys(lib.parts).filter((id) => pred(lib.parts[id])).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const look = (o = {}) => ({ face: null, hair: 'hair13-4', hairColour: '#4a2f1f', beard: null, mark: null, skin: '#a66b47', eyes: '#6b4226', top: 'top-tunic', bottoms: 'bottoms-trousers', feet: 'feet-boots', ...o });
const longBeard = 'beard3-1';
const sheets = {
  // Every outfit with long hair, a long beard and a pack: cloth, hair and straps meeting.
  'outfits-hair-beard-pack': ids((p) => p.slot === 'outfit').map((o) => [look({ beard: longBeard }), { outfit: o, back: 'back-pack' }, o]),
  // Every hat and helm over long hair and a long beard: what's hidden, what shows.
  'heads-hair-beard': ids((p) => p.slot === 'head').map((h) => [look({ beard: longBeard }), { head: h }, h]),
  // Every weapon with a lantern in the other hand: two-handed ones put the lantern down.
  'weapons-with-lantern': ids((p) => p.slot === 'near').map((w) => [look(), { near: w, far: 'items1-1' }, w]),
  // Every held thing over a long robe and over a suit of armour.
  'held-over-robe': ids((p) => p.slot === 'far').map((f) => [look(), { outfit: 'outfits7-1', far: f }, f]),
  'held-over-suit': ids((p) => p.slot === 'far').map((f) => [look(), { outfit: 'outfits1-1', far: f }, f]),
  // Each piece of everyday clothing with each other.
  'everyday-clothes': ids((p) => p.slot === 'top').flatMap((t) => ids((p) => p.slot === 'bottoms').flatMap((b) => [null, ...ids((p) => p.slot === 'feet')].map((f) => [look({ top: t, bottoms: b, feet: f }), {}, `${t} ${b} ${f ?? ''}`]))),
  // New kinds of piece get their sheets here as they arrive: armour over every outfit, cloaks with
  // long hair and packs, hoods with hats.
};
const b = await chromium.launch();
const page = await b.newPage();
await page.goto('http://localhost:8765/keyquest.html');
await page.waitForFunction(() => globalThis.keyquestTest?.heroSheet);
for (const [name, heroes] of Object.entries(sheets)) {
  const full = name.startsWith('heads') ? [120, 0, 300, 320] : [0, 0, lib.width, lib.height];
  const url = await page.evaluate(([h, c]) => globalThis.keyquestTest.heroSheet(h, 10, c, 0.45), [heroes, full]);
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  console.log(name, heroes.length);
}
await b.close();
