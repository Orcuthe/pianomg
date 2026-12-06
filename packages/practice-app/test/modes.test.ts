import { describe, expect, it } from 'vitest';
import { MODES, MODE_ORDER, goalLine, modeLine, moreToGo, roundAgainLine } from '../src/modes.js';

describe('practice modes', () => {
  it('are named for what each stage is for, keeping the old names as subtitles', () => {
    expect(MODE_ORDER.map((m) => MODES[m].name)).toEqual(['Listen', 'Copy me', 'Learn the notes', 'Play in time']);
    expect(MODE_ORDER.map((m) => MODES[m].was)).toEqual(['Hear it', '', 'Wait for me', 'Play along']);
    expect(MODE_ORDER.filter((m) => MODES[m].marked)).toEqual(['copy', 'wait', 'along']);
  });

  it('say who does what, by name when the app knows it', () => {
    expect(modeLine('listen', 'Tom')).toBe('Tom, you listen while I play.');
    expect(modeLine('listen', 'Tom', true)).toBe('Tom, play your part with me.');
    expect(modeLine('wait', 'Tom')).toBe('Tom, you play, and I’ll wait for each note.');
    expect(modeLine('copy', 'Tom')).toBe('Tom, I’ll play two bars, then you copy them.');
    expect(modeLine('copy', null)).toBe('I’ll play two bars, then you copy them.');
    expect(modeLine('along', null)).toBe('We’ll play together, and I’ll keep time.');
    expect(modeLine('listen', '  ')).toBe('You listen while I play.');
  });

  it('say what success is before the pupil starts, in words not percentages', () => {
    expect(goalLine('listen')).toBe('');
    expect(goalLine('copy', { copyNeeded: 2 })).toBe('To move on: copy it right twice in a row (a “Great!” each time).');
    expect(goalLine('wait', { target: 90 })).toBe('To master it: one “Great!” round, with nearly every note right first time.');
    expect(goalLine('along', { target: 100 })).toBe('To finish: one round with every note right and in time.');
    expect(goalLine('wait', { target: null })).toMatch(/up to 2/);
    expect(goalLine('along')).toMatch(/3 stars needs full speed/);
    expect(goalLine('copy', { copyNeeded: 2 })).not.toMatch(/%/);
  });

  it('count down to the goal while playing', () => {
    expect(moreToGo(1)).toBe('Once more!');
    expect(moreToGo(2)).toBe('Twice more!');
    expect(moreToGo(3)).toBe('3 more times!');
    expect(roundAgainLine('along', 90)).toBe('A “Great!” round masters it. Round again!');
  });
});
