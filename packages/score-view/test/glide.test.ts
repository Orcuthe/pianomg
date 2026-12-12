import { describe, expect, it } from 'vitest';
import { Glide } from '../src/glide.js';

describe('the scrolling music follows the drawn notes', () => {
  // Four semiquavers bunched up, then a minim spread out: engraved for reading, not by time.
  const knots = [
    { beat: 0, x: 10 },
    { beat: 0.25, x: 14 },
    { beat: 0.5, x: 18 },
    { beat: 0.75, x: 22 },
    { beat: 1, x: 26 },
    { beat: 3, x: 60 },
    { beat: 4, x: 66 },
  ];
  const glide = new Glide(knots);

  it('brings every note to the marker exactly when it is due', () => {
    for (const k of knots) expect(glide.at(k.beat)).toBeCloseTo(k.x, 9);
  });

  it('never runs backwards', () => {
    let last = -Infinity;
    for (let b = 0; b <= 4; b += 0.01) {
      const x = glide.at(b)!;
      expect(x).toBeGreaterThanOrEqual(last - 1e-9);
      last = x;
    }
  });

  it('notes at the same moment are one place; nothing outside the notes', () => {
    const g = new Glide([{ beat: 0, x: 10 }, { beat: 0, x: 12 }, { beat: 2, x: 30 }]);
    expect(g.at(0)).toBeCloseTo(11, 9);
    expect(g.at(-0.5)).toBeNull();
    expect(g.at(2.5)).toBeNull();
    expect(new Glide([{ beat: 0, x: 1 }]).range).toBeNull();
  });
});
