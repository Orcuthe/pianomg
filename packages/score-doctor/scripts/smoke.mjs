// Smoke test of the built package in Node: check the score-model test piece, which has a deliberate mistake.
import { readFileSync } from 'node:fs';
import { parseMusicXml } from '@pianomg/score-model';
import { diagnose } from '../dist/diagnose.js';

const score = parseMusicXml(readFileSync(new URL('../../score-model/test/fixtures/test-piece.musicxml', import.meta.url), 'utf8'));
const d = diagnose(score);
if (d.verdict !== 'check' || d.findings[0]?.code !== 'bar-too-short') {
  console.error('score-doctor smoke test failed:', d.verdict, d.findings);
  process.exit(1);
}
console.log(`score-doctor smoke test passed: "${d.headline}" ${d.findings[0].title}.`);
