import { describe, expect, it } from 'vitest';
import { spellHash, spellName } from '../src/spells.js';

describe('spells', () => {
  it('names each section of a piece, the same every time', () => {
    expect(spellName('piece-1', 0)).toBe(spellName('piece-1', 0));
    expect(spellName('piece-1', 0)).toMatch(/^(Spell|Charm|Song|Rune) of the \w+ \w+$/);
    const names = new Set(Array.from({ length: 6 }, (_, i) => spellName('piece-1', i)));
    expect(names.size).toBeGreaterThan(3);
  });

  it('opens a spell in PianOMG by piece, section and what to do', () => {
    expect(spellHash('p1', 2, 'cast')).toBe('#/spell/p1/2-cast');
  });
});
