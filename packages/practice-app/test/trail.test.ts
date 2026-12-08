import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSections, loadScore } from '@pianomg/score-model';
import type { Session } from '../src/library.js';
import { pieceStructure } from '../src/structure.js';
import { rhythmKey, trailStages, trailStep, type TrailInput } from '../src/trail.js';

const hip = loadScore(readFileSync('../piece-diagnosis/test/fixtures/hip-hop.musicxml', 'utf8'));
const sections = findSections(hip);
const structure = pieceStructure(hip, sections);

let at = 0;
/** A run with these hands (both), on bars from..to, every bar scoring `score`. */
function run(mode: Session['mode'], from: number, to: number, score: number, speed = 1, more: Partial<Session> = {}): Session {
  const bars = Array.from({ length: to - from + 1 }, (_, i) => ({ measureIndex: from + i, measureNumber: String(from + i + 1), score }));
  const whole = from === 0 && to === hip.measures.length - 1;
  return { id: `r${at}`, pieceId: 'p', at: at++, mode, hands: 'both', listening: 'piano', speed, overall: score, bars, loopBars: whole ? null : [from, to], ...more };
}
/** The trail with the hands always together (each hand's part taken as simple); hands separately below. */
const input = (more: Partial<TrailInput> = {}): TrailInput => ({
  sections,
  ...structure,
  part: () => 'simple',
  sessions: [],
  hands: 'both',
  listened: [0],
  barNumber: (i) => hip.measures[i]?.number ?? String(i + 1),
  ...more,
});
const done = { from: 29, to: 29, speed: 1, finished: true };
/** Runs that take the first phrase (bars 1-8) all the way: notes, its tricky spot (bar 4), and in time at full speed. */
const firstPhrase = () => [run('wait', 0, 7, 95), run('along', 3, 3, 95, 0.7), run('along', 0, 7, 95, 1)];

describe('the Traditional trail, on Hip-hop', () => {
  it('starts with the preview: hear it once', () => {
    expect(trailStep(input({ listened: [] }))).toMatchObject({ activity: 'listen', bars: null });
  });

  it('then copies the first chunk, two bars at a time', () => {
    expect(trailStep(input())).toMatchObject({ activity: 'copy', bars: [0, 1], section: 0 });
  });

  it('then tap the rhythm of the first phrase, bars 1-8, as it has quick and off-beat notes', () => {
    const copied = { copy: { from: 8, to: 9, speed: 0.6, finished: false } };
    expect(trailStep(input(copied))).toMatchObject({ activity: 'rhythm', bars: [0, 7], speed: 0.8 });
    expect(trailStages(input(copied))[0]).toBe('rhythm');
    // Not done until "Great!"; then the notes.
    expect(trailStep(input({ ...copied, rhythm: { [rhythmKey('both', 0, 7)]: 80 } })).activity).toBe('rhythm');
    expect(trailStep(input({ ...copied, rhythm: { [rhythmKey('both', 0, 7)]: 92 } })).activity).toBe('wait');
    // Kept per hands: the right hand alone taps its own rhythm.
    expect(trailStep(input({ ...copied, hands: 'right', rhythm: { [rhythmKey('both', 0, 7)]: 92 } })).activity).toBe('rhythm');
  });

  it('skips tapping where the rhythm is plain crotchets and minims', () => {
    expect(trailStep(input({ copy: { from: 8, to: 9, speed: 0.6, finished: false }, rhythmic: new Set() }))).toMatchObject({ activity: 'wait', bars: [0, 7] });
  });

  it('then the notes over the whole first phrase, bars 1-8', () => {
    expect(trailStep(input({ copy: { from: 8, to: 9, speed: 0.6, finished: false }, rhythm: { [rhythmKey('both', 0, 7)]: 95 } }))).toMatchObject({ activity: 'wait', bars: [0, 7] });
  });

  it('then the tricky spot, bar 4, on its own, slowly in time', () => {
    const step = trailStep(input({ copy: done, sessions: [run('wait', 0, 7, 95)] }));
    expect(step).toMatchObject({ activity: 'along', bars: [3, 3], speed: 0.7 });
    expect(step.why).toBe('Tricky spot: bar 4 on its own');
  });

  it('then the phrase in time from 60%, +10% to 80%, then +5%', () => {
    const before = [run('wait', 0, 7, 95), run('along', 3, 3, 95, 0.7)];
    expect(trailStep(input({ copy: done, sessions: before }))).toMatchObject({ activity: 'along', bars: [0, 7], speed: 0.6 });
    expect(trailStep(input({ copy: done, sessions: [...before, run('along', 0, 7, 92, 0.6)] })).speed).toBe(0.7);
    expect(trailStep(input({ copy: done, sessions: [...before, run('along', 0, 7, 92, 0.8)] })).speed).toBe(0.85);
    expect(trailStep(input({ copy: done, sessions: [...before, run('along', 0, 7, 80, 0.8)] })).speed).toBe(0.8);
  });

  it('drops back by what went wrong: wrong notes go back to the notes on those bars, then on', () => {
    const before = [run('wait', 0, 7, 95), run('along', 3, 3, 95, 0.7)];
    const bad = run('along', 0, 7, 50, 0.8, { problems: [{ kind: 'notes', bars: [1, 2] }] });
    const step = trailStep(input({ copy: done, sessions: [...before, bad] }));
    expect(step).toMatchObject({ activity: 'wait', bars: [1, 2] });
    expect(step.why).toBe('Bars 2–3 had wrong notes: back to the notes');
    expect(trailStep(input({ copy: done, sessions: [...before, bad, run('wait', 1, 2, 95)] }))).toMatchObject({ activity: 'along', bars: [0, 7], speed: 0.7 });
  });

  it('learns bars 13-16 by their differences from 9-12', () => {
    const step = trailStep(input({ copy: { from: 12, to: 13, speed: 0.6, finished: false }, sessions: firstPhrase() }));
    expect(step).toMatchObject({ activity: 'copy', section: 3 });
    expect(step.why).toBe('Like bars 9–12 (the left hand is the same): just the new bits');
  });

  it('says when it skips music already known, and gives each step its pass rule', () => {
    // Copy me has reached bars 21-22; next, 27-30, after 23-26 (the opening again).
    const doneUpTo22 = [
      ...firstPhrase(),
      run('wait', 8, 15, 95), run('along', 8, 15, 95), run('along', 7, 8, 95), run('along', 7, 8, 95),
      run('wait', 16, 21, 95), run('along', 16, 16, 95, 0.7), run('along', 18, 18, 95, 0.7), run('along', 16, 21, 95), run('along', 15, 16, 95), run('along', 15, 16, 95),
    ];
    const step = trailStep(input({ copy: { from: 26, to: 27, speed: 0.6, finished: false }, sessions: doneUpTo22 }));
    expect(step.why).toBe('Bars 23–26 are the opening again: you know them already. Like bars 5–8: just the new bits');
    const before = [run('wait', 0, 7, 95), run('along', 3, 3, 95, 0.7)];
    expect(trailStep(input({ copy: done, sessions: [...before, run('along', 0, 7, 92, 0.8)] })).goal).toBe('“Great!” moves you up to 90%.');
    expect(trailStep(input({ copy: done, sessions: [run('wait', 0, 7, 95)] })).goal).toBe('“Great!” once at 70% and the tricky spot is done.');
  });

  it('joins each phrase onto the one before, twice cleanly at full speed', () => {
    const second = [run('wait', 8, 15, 95), run('along', 8, 15, 95, 1)];
    const step = trailStep(input({ copy: done, sessions: [...firstPhrase(), ...second] }));
    expect(step).toMatchObject({ activity: 'along', bars: [7, 8], speed: 1 });
    const once = trailStep(input({ copy: done, sessions: [...firstPhrase(), ...second, run('along', 7, 8, 95)] }));
    expect(once.why).toBe('Join 8 onto 9: once more');
  });

  it('skips the learning for phrases Show me found secured', () => {
    const showMe = { at: 1, speed: 0.8, sections: sections.filter((s) => s.repeatOf === undefined).map((s) => ({ index: s.index, score: 95 })) };
    expect(trailStep(input({ listened: [], started: 'most', showMe }))).toMatchObject({ activity: 'along', bars: [0, 7], speed: 0.9 });
  });

  it('ends with Shape it, then the whole piece at full speed with the band (Perform stood down for now)', () => {
    const showMe = { at: 1, speed: 0.8, sections: sections.filter((s) => s.repeatOf === undefined).map((s) => ({ index: s.index, score: 95 })) };
    const phrases = structure.phrases;
    const all = phrases.flatMap((p, i) => [run('along', p.from, p.to, 95, 1), ...(i ? [run('along', phrases[i - 1]!.to, p.from, 95), run('along', phrases[i - 1]!.to, p.from, 95)] : [])]);
    const base = input({ started: 'most', showMe, sessions: all });
    expect(trailStages(base).every((s) => s === 'done')).toBe(true);
    expect(trailStep(base).activity).toBe('shape');
    expect(trailStep({ ...base, shaped: true })).toMatchObject({ activity: 'through', band: true, why: expect.stringMatching(/Up to speed/) });
    const whole = run('along', 0, 29, 95, 1);
    expect(trailStep({ ...base, shaped: true, sessions: [...all, whole] })).toMatchObject({ activity: 'through', band: true, why: expect.stringMatching(/Learnt!/) });
  });
});

describe('the Traditional trail: each hand on its own, then together', () => {
  const real = (more: Partial<TrailInput> = {}) => input({ part: structure.part, ...more });
  const handRun = (hands: Session['hands'], mode: Session['mode'], from: number, to: number, score: number) => ({ ...run(mode, from, to, score), hands });
  const copied = { from: 29, to: 29, speed: 1, finished: true };

  it('copies the right hand alone first, where both hands have real parts', () => {
    expect(trailStep(real())).toMatchObject({ activity: 'copy', hands: 'right', bars: [0, 1] });
    expect(trailStep(real()).why).toMatch(/^Right hand alone: /);
    expect(trailStages(real())[0]).toBe('right');
  });

  it('then the right hand’s notes, then the left hand the same way, then together', () => {
    const rightCopied = real({ handCopy: { right: copied } });
    expect(trailStep(rightCopied)).toMatchObject({ activity: 'wait', hands: 'right', bars: [0, 7] });
    const rightDone = real({ handCopy: { right: copied }, sessions: [handRun('right', 'wait', 0, 7, 95)] });
    expect(trailStep(rightDone)).toMatchObject({ activity: 'copy', hands: 'left' });
    expect(trailStages(rightDone)[0]).toBe('left');
    const leftCopied = real({ handCopy: { right: copied, left: copied }, sessions: [handRun('right', 'wait', 0, 7, 95)] });
    expect(trailStep(leftCopied)).toMatchObject({ activity: 'wait', hands: 'left' });
    // Both hands learnt: no Copy me together; the rhythm, then the notes hands together.
    const both = real({ handCopy: { right: copied, left: copied }, sessions: [handRun('right', 'wait', 0, 7, 95), handRun('left', 'wait', 0, 7, 92)] });
    expect(trailStep(both)).toMatchObject({ activity: 'rhythm', bars: [0, 7] });
    const step = trailStep({ ...both, rhythm: { [rhythmKey('both', 0, 7)]: 95 } });
    expect(step).toMatchObject({ activity: 'wait', bars: [0, 7] });
    expect(step.hands).toBeUndefined();
  });

  it('learns only the real part alone where the other hand has long notes, and goes straight in where it has none', () => {
    const simpleLeft = real({ part: (h) => (h === 'right' ? 'real' : 'simple') });
    expect(trailStep(simpleLeft).hands).toBe('right');
    const rightDone = { ...simpleLeft, handCopy: { right: copied }, sessions: [handRun('right', 'wait', 0, 7, 95)] };
    expect(trailStep(rightDone).hands).toBeUndefined();
    expect(trailStep(real({ part: (h) => (h === 'right' ? 'real' : 'none') })).hands).toBeUndefined();
  });

  it('starts copying a hand where it first has something to play', () => {
    // The right hand rests for a two-bar introduction.
    const intro = real({ part: (h, from, to) => (h === 'right' && to <= 1 ? 'none' : 'real') });
    expect(trailStep(intro)).toMatchObject({ activity: 'copy', hands: 'right', bars: [2, 3] });
  });

  it('only learns hands separately when the part is both hands', () => {
    expect(trailStep(real({ hands: 'right' })).hands).toBeUndefined();
  });

  it('sends a weak hand back to its notes on its own', () => {
    const sessions = [...firstPhrase().slice(0, 2), run('along', 0, 7, 60, 0.7, { problems: [{ kind: 'weakHand', bars: [4, 5], hand: 'left' }] })];
    expect(trailStep(input({ copy: done, sessions }))).toMatchObject({ activity: 'wait', hands: 'left', bars: [4, 5] });
  });
});
