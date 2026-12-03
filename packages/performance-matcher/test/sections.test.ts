import type { Section } from '@pianomg/score-model';
import { describe, expect, it } from 'vitest';
import { scoreSections, starsFor } from '../src/index.js';

const section = (index: number, from: number, to: number): Section => ({ index, label: String(index + 1), from, to, firstNumber: String(from + 1), lastNumber: String(to + 1) });
const sections = [section(0, 0, 3), section(1, 4, 7)];
const bars = (scores: number[], start = 0) => scores.map((score, i) => ({ measureIndex: start + i, score }));

describe('section stars', () => {
  it('gives one star at 60, two at 80 and three at 95', () => {
    expect([0, 59, 60, 79, 80, 94, 95, 100].map((s) => starsFor(s))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('averages each section’s bars, skipping bars with nothing to play', () => {
    const r = scoreSections(bars([100, 100, 90, 100, 50, 70]), sections);
    expect(r.map((x) => [x.section.index, x.score, x.stars])).toEqual([[0, 98, 3], [1, 60, 1]]);
  });

  it('only scores sections played all the way through, and caps the stars when asked', () => {
    expect(scoreSections(bars([100, 100, 100], 2), sections, { played: [2, 7] }).map((x) => x.section.index)).toEqual([1]);
    expect(scoreSections(bars([100, 100, 100, 100]), sections, { maxStars: 2 })[0]!.stars).toBe(2);
  });
});
