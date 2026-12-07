import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadScore } from '@pianomg/score-model';
import { mapPiece, tieSafeStart } from '../src/index.js';
import { score } from './build.js';

const load = (name: string) => loadScore(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

describe('reading a piece', () => {
  it('rates first pieces 1 out of 10, Hip-hop 5 and Berry’s Smoothie 6', () => {
    expect(mapPiece(load('twinkle.musicxml')).difficulty).toBe(1);
    expect(mapPiece(load('lightly-row.musicxml')).difficulty).toBe(1);
    expect(mapPiece(load('ode-to-joy.musicxml')).difficulty).toBe(1);
    expect(mapPiece(load('hip-hop.musicxml')).difficulty).toBe(5);
    expect(mapPiece(load('berrys-smoothie.musicxml')).difficulty).toBe(6);
  });

  it('finds several tricky spots in a longer piece, hardest first, and none in an even one', () => {
    const hip = load('hip-hop.musicxml');
    const spots = mapPiece(hip).tricky.map((t) => [hip.measures[t.from]!.number, t.reasons]);
    expect(spots).toEqual([
      ['19', ['quickNotes', 'offBeat']],
      ['4', ['wideChords', 'offBeat']],
      ['26', ['wideChords', 'offBeat']],
      ['17', ['handMoves', 'leaps']],
    ]);
    expect(mapPiece(load('twinkle.musicxml')).tricky).toEqual([]);
  });

  it('counts off-beat (syncopated) notes', () => {
    // An eighth on the off-beat held over beat 2, then one on the beat.
    const m = mapPiece(score([[60, 0, undefined, 0.5], [62, 0.5, undefined, 1.5], [64, 2], [65, 3]]));
    expect(m.bars[0]!.counts.offBeat).toBe(1);
  });

  it('names the key, time and tempo', () => {
    const m = mapPiece(load('berrys-smoothie.musicxml'));
    expect(m.key.name).toBe('G major');
    expect(m.bpm).toBe(120);
    expect(m.hands.left.low).toBe(31); // the final G1
  });

  it('finds the probably-hardest bar, with reasons', () => {
    const m = mapPiece(load('berrys-smoothie.musicxml'));
    expect(m.hardest?.number).toBe('5');
    expect(m.hardest?.reasons).toEqual(['quickNotes', 'wideChords']);
  });

  it('follows a hand moving position', () => {
    // C D E F G, then up to C5 D5: a new position.
    const s = score([[60, 0], [62, 1], [64, 2], [65, 3], [67, 4], [72, 5], [74, 6]]);
    const m = mapPiece(s);
    expect(m.hands.right.positions).toEqual([
      { from: 0, to: 1, low: 60, high: 67 },
      { from: 1, to: 1, low: 72, high: 74 },
    ]);
    expect(m.bars[1]!.counts.handMoves).toBe(1);
    expect(m.bars[1]!.counts.leaps).toBe(0);
  });

  it('counts leaps and wide chords', () => {
    const m = mapPiece(score([[60, 0], [72, 1], [60, 2], [67, 3, 72]]));
    expect(m.bars[0]!.counts.leaps).toBe(6); // three octave leaps, the last onto the chord's top note
    expect(m.bars[0]!.counts.wideChords).toBe(0);
    const chords = mapPiece(score([[60, 0, 69], [60, 1, 64]]));
    expect(chords.bars[0]!.counts.wideChords).toBe(1);
  });

  it('counts accidentals against the key', () => {
    const m = mapPiece(score([[60, 0], [61, 1], [62, 2], [66, 3]]));
    expect(m.bars[0]!.counts.accidentals).toBe(2);
    expect(m.key.name).toBe('C major');
  });

  it('starts a loop on a held note’s first beat, never halfway through it', () => {
    // A note held from beat 3 of bar 1 into bar 2.
    const s = score([[60, 0], [62, 1], [64, 2], [65, 3, undefined, 2], [67, 5], [69, 6], [71, 7]]);
    expect(tieSafeStart(s, 1)).toEqual({ bar: 0, beat: 3 });
    expect(tieSafeStart(s, 0)).toEqual({ bar: 0, beat: 0 });
  });
});
