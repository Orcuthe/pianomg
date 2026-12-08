import { describe, expect, it } from 'vitest';
import { copied } from '../src/spells.js';

const sections = [
  { from: 0, to: 3 },
  { from: 4, to: 7 },
];
const state = (learnt: number[], step: number, finished = false) => ({ step, speed: 0.7, good: 0, poor: 0, learnt, finished });

describe('spells: known once copied', () => {
  it('needs every bar of the section learnt and Copy me moved past it', () => {
    expect(copied(undefined, sections[0]!, sections)).toBe(false);
    // Bars 1-4 learnt in pairs, but the whole section not yet copied through.
    expect(copied(state([0, 1, 2, 3], 3), sections[0]!, sections)).toBe(false);
    // On to the next section.
    expect(copied(state([0, 1, 2, 3], 5), sections[0]!, sections)).toBe(true);
    expect(copied(state([0, 1, 2, 3, 4, 5, 6, 7], 0, true), sections[1]!, sections)).toBe(true);
  });

  it("doesn't count a section skipped by jumping ahead", () => {
    expect(copied(state([4, 5], 6), sections[0]!, sections)).toBe(false);
  });
});
