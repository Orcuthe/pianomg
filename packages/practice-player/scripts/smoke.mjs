// Checks that the built package loads in plain Node (ESM) and schedules notes.
import { readFileSync } from 'node:fs';
import { loadScore } from '@pianomg/score-model';
import { PracticePlayer } from '../dist/index.js';

const score = loadScore(readFileSync(new URL('../../score-model/test/fixtures/test-piece.musicxml', import.meta.url)));
const played = [];
const player = new PracticePlayer(score, {
  clock: { currentTime: 0 },
  instrument: { playNote: (n) => played.push(n), stopAll() {} },
  ticker: { start() {}, stop() {} },
  lookahead: 1000,
});
player.play();
if (played.length !== score.notes.length) throw new Error(`expected ${score.notes.length} notes, got ${played.length}`);
console.log(`smoke ok: scheduled ${played.length} notes`);
