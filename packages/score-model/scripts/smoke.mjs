// Checks that the built package loads in plain Node (ESM) and reads the test score.
import { readFileSync } from 'node:fs';
import { loadScore, parseMidi } from '../dist/index.js';

const score = loadScore(readFileSync(new URL('../test/fixtures/test-piece.musicxml', import.meta.url)));
if (score.notes.length !== 15) throw new Error(`expected 15 notes, got ${score.notes.length}`);
if (typeof parseMidi !== 'function') throw new Error('parseMidi missing');
console.log(`smoke ok: ${score.title}, ${score.notes.length} notes, ${score.issues.length} issue(s)`);
