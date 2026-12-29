import { describe, expect, it } from 'vitest';
import { arcMiddle, curl } from '../src/spellart.js';

const middleOf = (d: string) => {
  const [, x1, y1, r, large, sweep, x2, y2] = /M (\S+) (\S+) A (\S+) \S+ 0 (\d) (\d) (\S+) (\S+)/.exec(d)!.map(Number);
  return { mid: arcMiddle({ x: x1!, y: y1! }, { x: x2!, y: y2! }, r!, large!, sweep!), r: r!, a: { x: x1!, y: y1! } };
};

describe('curls', () => {
  it('puts the middle of an arc on its circle', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 20, y: 0 };
    const r = 20 / Math.SQRT2;
    for (const sweep of [0, 1]) {
      const m = arcMiddle(a, b, r, 1, sweep);
      // A three-quarter circle's middle is the far side of the circle from the chord: r(1 + 1/√2) away.
      expect(Math.abs(m.y)).toBeCloseTo(r + r / Math.SQRT2, 1);
      expect(m.x).toBeCloseTo(10, 1);
    }
    expect(Math.sign(arcMiddle(a, b, r, 1, 0).y)).toBe(-Math.sign(arcMiddle(a, b, r, 1, 1).y));
  });

  it('curls above the notes for the right hand and below for the left', () => {
    const a = { x: 10, y: 40 };
    const b = { x: 34, y: 50 };
    expect(middleOf(curl(a, b, true)).mid.y).toBeLessThan(40);
    expect(middleOf(curl(a, b, false)).mid.y).toBeGreaterThan(50);
  });

  it('makes a gentle arc over a long jump, not a huge loop', () => {
    const d = curl({ x: 0, y: 30 }, { x: 40, y: 160 }, true);
    expect(d).toMatch(/ 0 0 [01] /); // a small arc
    const { mid } = middleOf(d);
    expect(mid.y).toBeGreaterThan(0);
  });
});
