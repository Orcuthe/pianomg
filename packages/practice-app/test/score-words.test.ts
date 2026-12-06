import { describe, expect, it } from 'vitest';
import { perfectLine, percentNote, scoreWord } from '../src/score-words.js';

describe('score words', () => {
  it('says how it went without a percentage', () => {
    expect(scoreWord(100, true)).toBe('Perfect!');
    expect(scoreWord(100)).toBe('Brilliant!');
    expect(scoreWord(92)).toBe('Great!');
    expect(scoreWord(75)).toBe('Nearly there!');
    expect(scoreWord(10)).toBe('Keep going');
  });
  it('adds the percentage only when asked', () => {
    expect(percentNote(92, false)).toBe('');
    expect(percentNote(92, true)).toBe(' (92%)');
  });
  it('celebrates Perfect notes', () => {
    expect(perfectLine({ perfect: 0, notes: 4 })).toBe('');
    expect(perfectLine({ perfect: 3, notes: 4 })).toBe('3 of 4 notes Perfect!');
    expect(perfectLine({ perfect: 4, notes: 4 })).toBe('Every note Perfect!');
  });
});
