// Checks that the built package loads in plain Node (ESM) and runs Wait mode through a piece.
import { readFileSync } from 'node:fs';
import { loadScore } from '@pianomg/score-model';
import { WaitMode, waitReport } from '../dist/index.js';

const score = loadScore(readFileSync(new URL('../../score-model/test/fixtures/test-piece.musicxml', import.meta.url)));
const wait = new WaitMode(score);
let t = 0;
while (!wait.finished) for (const midi of wait.waitingFor) wait.heard({ midi, time: (t += 0.5) });
const report = waitReport(score, wait.results);
if (report.overall !== 100) throw new Error(`expected a perfect run, got ${report.overall}`);
console.log(`smoke ok: ${wait.allSteps.length} steps, ${report.summary}`);
