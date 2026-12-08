import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSections, loadScore } from '@pianomg/score-model';
import { findLikenesses, findPhrases } from '../src/index.js';

const load = (name: string) => loadScore(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const bars = (xs: Array<{ from: number; to: number }>) => xs.map((x) => `${x.from + 1}-${x.to + 1}`);

describe('how a piece is put together', () => {
  const hip = load('hip-hop.musicxml');
  const sections = findSections(hip);

  it('lines the chunks up with the opening’s return at bar 23, and credits it as a repeat', () => {
    expect(bars(sections)).toEqual(['1-4', '5-8', '9-12', '13-16', '17-20', '21-22', '23-26', '27-30']);
    expect(sections[6]!.repeatOf).toBe(0);
  });

  it('groups the chunks into phrases', () => {
    expect(bars(findPhrases(hip, sections))).toEqual(['1-8', '9-16', '17-22', '23-30']);
  });

  it('sees that bars 13-16 are like 9-12: the same left hand, a different right hand', () => {
    const like = findLikenesses(hip, sections).get(3)!;
    expect(like.of).toBe(2);
    expect(like.sameHands).toEqual(['left']);
    expect(like.differ.map((b) => b + 1)).toEqual([13, 14, 15, 16]);
  });

  it('spots the one bar that differs in Ode to Joy’s second line', () => {
    const ode = load('ode-to-joy.musicxml');
    const like = findLikenesses(ode, findSections(ode)).get(1)!;
    expect(like.differ.map((b) => b + 1)).toEqual([8]);
  });

  it('knows a phrase that is an earlier one again', () => {
    const twinkle = load('twinkle.musicxml');
    const s = findSections(twinkle);
    expect(s[2]!.repeatOf).toBe(0);
    expect(findPhrases(twinkle, s).map((p) => p.repeatOf)).toEqual([undefined, undefined]);
  });
});

describe('a 2nd-time ending', () => {
  it('keeps the second time through with its section, learnt by the bar that differs', async () => {
    const { readFileSync } = await import('node:fs');
    const { findSections, loadScore } = await import('@pianomg/score-model');
    const { findLikenesses } = await import('../src/index.js');
    const minuet = loadScore(readFileSync(new URL('./fixtures/minuet-endings.musicxml', import.meta.url), 'utf8'));
    const sections = findSections(minuet);
    expect(sections.map((s) => [s.from, s.to, s.repeatOf ?? null])).toEqual([[0, 3, null], [4, 7, 0], [8, 11, null], [12, 15, null]]);
    // Bars 5-7 and 9: like bars 5-8, with bar 9 (index 15) new.
    expect(findLikenesses(minuet, sections).get(3)).toMatchObject({ of: 2, differ: [15] });
  });
});
