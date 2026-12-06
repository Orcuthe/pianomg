import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  METALS,
  brewGoal,
  brewStrength,
  dashGoal,
  dashPace,
  dashStars,
  fineCracks,
  forgeCrackLine,
  practiceSlipLine,
  forgeGoal,
  forgeNotes,
  journeyGoal,
  qualityFor,
  siegeGoal,
} from '../src/index.js';

describe('what success is, in words', () => {
  it('Forge: Fine is worked out from the real quality rule for the item and metal', () => {
    // A belt knife is six single notes: in copper one crack is already below Fine.
    expect(forgeNotes('beltknife', 'copper')).toBe(6);
    expect(fineCracks('beltknife', 'copper')).toBe(0);
    expect(forgeGoal('beltknife', 'copper')).toMatch(/Fine or better: no wrong keys/);
    // Every item and metal: the allowance is exactly where Fine ends.
    for (const b of BLUEPRINTS) {
      for (const m of METALS.map((x) => x.id)) {
        const n = forgeNotes(b.id, m);
        const k = fineCracks(b.id, m);
        expect(['fine', 'flawless']).toContain(qualityFor((n - k) / n, m));
        if (k < n) expect(['fine', 'flawless']).not.toContain(qualityFor((n - k - 1) / n, m));
      }
    }
    const big = BLUEPRINTS.find((b) => b.kind === 'armour' && fineCracks(b.id, 'copper') > 0)!;
    expect(forgeGoal(big.id, 'copper')).toMatch(/no more than \d+ dents?/);
  });

  it('Forge: says once, gently, when a crack takes it below Fine', () => {
    expect(forgeCrackLine(1, 'beltknife', 'copper')).toMatch(/below Fine/);
    expect(forgeCrackLine(2, 'beltknife', 'copper')).toBe('');
    expect(practiceSlipLine(1, 'beltknife', 'copper')).toMatch(/won’t pass/);
    expect(practiceSlipLine(2, 'beltknife', 'copper')).toBe('');
  });

  it('Defend the Village: three through and the wave is lost', () => {
    expect(siegeGoal(3)).toMatch(/before 3 of them reach the tower/);
  });

  it('Key Dash: star times and a live pace that agree with the stars given', () => {
    expect(dashGoal()).toMatch(/★★ under 3.5 seconds/);
    expect(dashPace(0, 0)).toBe('');
    expect(dashPace(6, 2)).toBe('3.0 s a note: ★★');
    expect(dashPace(4, 2)).toBe('2.0 s a note: ★★★');
    expect(dashPace(1.8, 2)).toBe('0.9 s a note: ★★★ +2 bonus');
    expect(dashStars(0.9)).toBe(5);
  });

  it('Traversal and Alchemy', () => {
    expect(journeyGoal(1)).toMatch(/next stage/);
    expect(journeyGoal(4)).not.toMatch(/next stage/);
    expect(brewGoal()).toBe('8 notes, no clock. All 8 right first time brews it Strong; 6 or more, Good; fewer, Weak. A rare ingredient makes it a strength stronger.');
    expect(brewStrength(8 / 8)).toBe('strong');
    expect(brewStrength(6 / 8)).toBe('good');
    expect(brewStrength(5 / 8)).toBe('weak');
  });
});
