import { describe, expect, it } from 'vitest';
import { MODES, MODE_ORDER, goalLine, modeLine, moreToGo, roundAgainLine } from '../src/modes.js';

describe('practice modes', () => {
  it('are named for what each stage is for, keeping the old names as subtitles; Learn the Notes is now Play Along at your own pace', () => {
    expect(MODE_ORDER.map((m) => MODES[m].name)).toEqual(['Listen', 'Copy Me', 'Play Along']);
    expect(MODE_ORDER.map((m) => MODES[m].was)).toEqual(['Hear it', '', '']);
    expect(MODE_ORDER.filter((m) => MODES[m].marked)).toEqual(['copy', 'along']);
    expect(MODES.wait).toMatchObject({ name: 'At My Own Pace', was: 'Learn the Notes' });
  });

  it('say who does what, by name when the app knows it', () => {
    expect(modeLine('listen', 'Tom')).toBe('Tom, you listen while I play.');
    expect(modeLine('wait', 'Tom')).toBe('Tom, you play, and I’ll wait for each note.');
    expect(modeLine('copy', 'Tom', 'bars 3–4')).toBe('Tom, I’ll play bars 3–4, then you copy them.');
    expect(modeLine('copy', null, 'bar 5')).toBe('I’ll play bar 5, then you copy it.');
    expect(modeLine('copy', null)).toBe('I’ll play a few bars, then you copy them.');
    expect(modeLine('along', null)).toBe('We’ll play together, and I’ll keep time.');
    expect(modeLine('listen', '  ')).toBe('You listen while I play.');
  });

  it('say what success is before the pupil starts, in words not percentages', () => {
    expect(goalLine('listen')).toBe('');
    expect(goalLine('copy', { copyNeeded: 2 })).toBe('To move on: copy it right twice in a row (a “Great!” each time).');
    expect(goalLine('wait', { target: 90 })).toBe('To master it: one “Great!” round, with nearly every note right and in time.');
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
