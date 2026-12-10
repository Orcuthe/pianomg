// Checks that the built package loads in plain Node (ESM) and marks a play-along run through a piece.
import { readFileSync } from 'node:fs';
import { loadScore } from '@pianomg/score-model';
import { FlowScorer, flowReport } from '../dist/index.js';

const score = loadScore(readFileSync(new URL('../../score-model/test/fixtures/test-piece.musicxml', import.meta.url)));
// A steady 1 beat per second: play every note exactly on time.
let now = 0;
const scorer = new FlowScorer(score, { beatAt: (time) => time, secondsPerBeat: () => 1 });
for (const n of score.notes) {
  now = n.start;
  scorer.heard({ midi: n.pitch.midi, time: now });
}
scorer.finish();
const report = flowReport(score, scorer.results);
if (report.overall !== 100) throw new Error(`expected a perfect run, got ${report.overall}`);
console.log(`smoke ok: ${scorer.results.length} notes, ${report.summary}`);
