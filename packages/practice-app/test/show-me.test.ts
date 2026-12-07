import { describe, expect, it } from 'vitest';
import type { Section } from '@pianomg/score-model';
import { showMeScores, startLevel, type ShowMeResult } from '../src/show-me.js';
import { nextStep, type NextStepInput } from '../src/next-step.js';

const sections: Section[] = [
  { index: 0, label: 'A', from: 0, to: 3, firstNumber: '1', lastNumber: '4' },
  { index: 1, label: 'B', from: 4, to: 7, firstNumber: '5', lastNumber: '8' },
  { index: 2, label: 'A', from: 8, to: 11, firstNumber: '1', lastNumber: '4', repeatOf: 0 },
  { index: 3, label: 'C', from: 12, to: 15, firstNumber: '9', lastNumber: '12' },
];
const bars = (scores: number[]) => scores.map((score, measureIndex) => ({ measureIndex, score }));

describe('Show me: scoring', () => {
  it('sets each section by its score: Great or better is secured, 70 to 89 in time, below 70 from the beginning', () => {
    expect([95, 90, 89, 70, 69, null].map(startLevel)).toEqual(['secured', 'secured', 'together', 'together', 'beginning', 'beginning']);
  });

  it('credits a repeat with its section, and leaves sections not reached as not reached', () => {
    // A 100 then 80 on its repeat; B 75; C reached only halfway.
    const played = bars([100, 100, 100, 100, 75, 75, 75, 75, 80, 80, 80, 80, 90, 90]);
    expect(showMeScores(played, sections, 13)).toEqual([
      { index: 0, score: 90 },
      { index: 1, score: 75 },
      { index: 3, score: null },
    ]);
  });

  it('counts a section stopped in its last bar, from the bars played', () => {
    // C (bars 12-15) played to bar 14: three of its four bars.
    const played = bars([100, 100, 100, 100, 75, 75, 75, 75, 80, 80, 80, 80, 90, 90, 70]);
    expect(showMeScores(played, sections, 14).at(-1)).toEqual({ index: 3, score: 83 });
  });

  it('counts a section with its repeat unreached on its first pass alone', () => {
    expect(showMeScores(bars([60, 60, 60, 60, 100, 100, 100, 100]), sections, 7)).toEqual([
      { index: 0, score: 60 },
      { index: 1, score: 100 },
      { index: 3, score: null },
    ]);
  });
});

describe('Show me: keeping to the beat', () => {
  const steady = (from: number, to: number, ratio: number) => new Map(Array.from({ length: to - from + 1 }, (_, i) => [from + i, { seconds: 2 * ratio, expected: 2 }]));

  it('secures right notes played roughly in time, but not right notes with long pauses', () => {
    const played = bars([100, 100, 100, 100, 95, 95, 95, 95]);
    const pace = new Map([...steady(0, 3, 1.2), ...steady(4, 7, 2.5)]);
    expect(showMeScores(played, sections, 7, pace)).toEqual([
      { index: 0, score: 100 },
      { index: 1, score: 89, paused: true },
      { index: 3, score: null },
    ]);
    expect(startLevel(89)).toBe('together');
  });

  it('judges a section by its time overall, so one hesitation in a steady section is allowed', () => {
    const pace = steady(0, 3, 1);
    pace.set(2, { seconds: 5, expected: 2 });
    expect(showMeScores(bars([100, 100, 100, 100]), sections.slice(0, 1), 3, pace)).toEqual([{ index: 0, score: 100 }]);
  });

  it('leaves a section with wrong notes as it was, however steady', () => {
    expect(showMeScores(bars([60, 60, 60, 60]), sections.slice(0, 1), 3, steady(0, 3, 3))).toEqual([{ index: 0, score: 60, paused: true }]);
  });
});

describe('Show me: where Carry on starts', () => {
  const two = sections.slice(0, 2);
  const base = (more: Partial<NextStepInput> = {}): NextStepInput => ({ style: 'traditional', sections: two, sessions: [], hands: 'both', listened: [], ...more });
  const result = (a: number | null, b: number | null): ShowMeResult => ({ at: 1, speed: 0.8, sections: [{ index: 0, score: a }, { index: 1, score: b }] });

  it('asks for Show me first when the pupil has started, at 80%', () => {
    expect(nextStep(base({ started: 'bit' }))).toMatchObject({ activity: 'showme', bars: null, speed: 0.8 });
    expect(nextStep(base({ started: 'most' }))).toMatchObject({ activity: 'showme' });
    expect(nextStep(base({ started: 'no' }))).toMatchObject({ activity: 'listen' });
    // Casual never asks.
    expect(nextStep(base({ style: 'casual', started: 'bit' })).activity).not.toBe('showme');
  });

  it('takes a secured section straight up to speed, and a nearly-there one into time', () => {
    expect(nextStep(base({ started: 'most', showMe: result(95, 80) }))).toMatchObject({ activity: 'along', bars: [0, 3], speed: 0.9 });
    expect(nextStep(base({ started: 'most', showMe: result(75, 95) }))).toMatchObject({ activity: 'along', bars: [0, 3], speed: 0.7 });
  });

  it('starts a section from the beginning when it went badly or was not reached, listening first', () => {
    expect(nextStep(base({ started: 'bit', showMe: result(50, null) }))).toMatchObject({ activity: 'listen' });
    expect(nextStep(base({ started: 'bit', showMe: result(50, null), listened: [0, 1] }))).toMatchObject({ activity: 'copy', section: 0 });
    // Secured first section, unreached second: no listening needed for the first, so it goes up to speed first.
    expect(nextStep(base({ started: 'bit', showMe: result(95, null), listened: [0, 1] }))).toMatchObject({ activity: 'along', section: 0, speed: 0.9 });
  });
});
