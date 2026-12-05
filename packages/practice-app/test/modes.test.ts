import { describe, expect, it } from 'vitest';
import { MODES, MODE_ORDER, modeLine } from '../src/modes.js';

describe('practice modes', () => {
  it('are named for what each stage is for, keeping the old names as subtitles', () => {
    expect(MODE_ORDER.map((m) => MODES[m].name)).toEqual(['Listen', 'Learn the notes', 'Play in time']);
    expect(MODE_ORDER.map((m) => MODES[m].was)).toEqual(['Hear it', 'Wait for me', 'Play along']);
    expect(MODE_ORDER.filter((m) => MODES[m].marked)).toEqual(['wait', 'along']);
  });

  it('say who does what, by name when the app knows it', () => {
    expect(modeLine('listen', 'Tom')).toBe('Tom, you listen while I play.');
    expect(modeLine('listen', 'Tom', true)).toBe('Tom, play your part with me.');
    expect(modeLine('wait', 'Tom')).toBe('Tom, you play, and I’ll wait for each note.');
    expect(modeLine('along', null)).toBe('We’ll play together, and I’ll keep time.');
    expect(modeLine('listen', '  ')).toBe('You listen while I play.');
  });
});
