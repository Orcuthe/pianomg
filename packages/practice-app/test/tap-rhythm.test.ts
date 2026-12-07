import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadScore } from '@pianomg/score-model';
import { notesAt, TAP_KEY, tapScore } from '../src/tap-rhythm.js';
import { rhythmicBars } from '../src/structure.js';

const hip = loadScore(readFileSync('../piece-diagnosis/test/fixtures/hip-hop.musicxml', 'utf8'));
const twinkle = loadScore(readFileSync('../piece-diagnosis/test/fixtures/twinkle.musicxml', 'utf8'));

describe('Tap the rhythm', () => {
  it('makes one note per onset across the hands, all on one key', () => {
    const tap = tapScore(twinkle, ['right', 'left']);
    const onsets = new Set(twinkle.notes.map((n) => n.start));
    expect(tap.notes).toHaveLength(onsets.size);
    expect(tap.notes.every((n) => n.pitch.midi === TAP_KEY && n.hand === 'right')).toBe(true);
    // Twinkle's first beat is a chord across the hands: one tap, marking both notes.
    expect(notesAt(twinkle, ['right', 'left'], 0)).toHaveLength(2);
  });

  it('taps only the hands being learnt', () => {
    const right = twinkle.notes.filter((n) => n.hand === 'right');
    expect(tapScore(twinkle, ['right']).notes).toHaveLength(new Set(right.map((n) => n.start)).size);
  });

  it('finds bars worth tapping: none in Twinkle, many in Hip-hop', () => {
    expect(rhythmicBars(twinkle).size).toBe(0);
    expect(rhythmicBars(hip).size).toBeGreaterThan(5);
  });
});
