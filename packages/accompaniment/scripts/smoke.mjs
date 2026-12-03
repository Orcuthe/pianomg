// Checks that the built package loads in plain Node (ESM) and plays a backing track through a player.
import { readFileSync } from 'node:fs';
import { loadScore } from '@pianomg/score-model';
import { PracticePlayer } from '@pianomg/practice-player';
import { Accompaniment } from '../dist/index.js';

const score = loadScore(readFileSync(new URL('../../practice-app/src/pieces/twinkle.musicxml', import.meta.url), 'utf8'));
const sounds = [];
const backing = new Accompaniment(score, { instrument: { play: (s) => sounds.push(s), stopAll() {} } });
const player = new PracticePlayer(score, {
  clock: { currentTime: 0 },
  instrument: { playNote() {}, stopAll() {} },
  ticker: { start() {}, stop() {} },
  lookahead: 1000,
});
player.addTrack(backing);
player.play();
if (sounds.length !== backing.events.length) throw new Error(`expected ${backing.events.length} sounds, got ${sounds.length}`);
console.log(`smoke ok: ${backing.chords.length} chords, ${sounds.length} backing sounds (${backing.chords.slice(0, 4).map((c) => c.name).join(' ')} ...)`);
