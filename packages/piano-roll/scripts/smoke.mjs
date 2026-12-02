// Checks that the built package loads in plain Node (ESM) and draws a frame onto a recording context.
import { readFileSync } from 'node:fs';
import { loadScore } from '@pianomg/score-model';
import { PianoRoll } from '../dist/index.js';

const score = loadScore(readFileSync(new URL('../../score-model/test/fixtures/test-piece.musicxml', import.meta.url)));
let calls = 0;
const context = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => void calls++), set: (t, k, v) => ((t[k] = v), true) });
new PianoRoll({ context, width: 800, height: 400 }, score).render(0);
if (calls < 50) throw new Error(`expected a drawn frame, got ${calls} calls`);
console.log(`smoke ok: ${calls} drawing calls`);
