import { describe, expect, it } from 'vitest';
import { CHASE, COSTUMES, Chase, costumesFor } from '../src/index.js';

// A path of eight notes, a beat apart.
const notes = [0, 1, 2, 3, 4, 5, 6, 7];

/** Play through with `gap` beats between notes (1: the round's pace; more: dragging), wrong keys at `wrongAt` beats. */
function run(gap: number, wrongAt: number[] = [], beatSeconds = 0.5): Chase {
  const c = new Chase(0, 7);
  const step = 0.05;
  let i = 0;
  let t = 0;
  const pending = [...wrongAt];
  while (!c.caught && !c.finished && t < 40) {
    while (pending.length && pending[0]! <= t + 1e-9) {
      pending.shift();
      c.wrong(beatSeconds);
    }
    if (t >= i * gap - 1e-9) {
      c.played(notes[i]!, notes[i + 1] ?? null, gap === 1 ? 'sure' : 'wobble');
      i++;
      continue;
    }
    c.advance(step);
    t += step;
  }
  return c;
}

describe('the chase', () => {
  it('keeping the pace stays well ahead of the ember to the end', () => {
    const c = run(1);
    expect(c.finished).toBe(true);
    expect(c.caught).toBe(false);
  });

  it('a note never played: the wand waits at it, and the ember catches up', () => {
    const c = new Chase(0, 7);
    c.played(0, 1, 'sure');
    let caught = false;
    for (let t = 0; t < 5 && !caught; t += 0.05) caught = c.advance(0.05);
    expect(caught).toBe(true);
    expect(c.wand).toBe(1); // waiting at the second note
  });

  it('a little behind the pace is forgiven; dragging badly is caught', () => {
    expect(run(1.2).caught).toBe(false);
    expect(run(1.6).caught).toBe(true);
  });

  it('a wrong key freezes the wand and lets the ember gain; several in a row and it catches you', () => {
    const once = new Chase(0, 7);
    once.played(0, 1, 'sure');
    const before = once.gap!;
    once.wrong(0.5);
    expect(once.stalled).toBe(true);
    expect(once.gap!).toBeCloseTo(before - CHASE.stallBeats);
    expect(run(1, [1.5]).caught).toBe(false); // one slip: recovered
    expect(run(1, [1.2, 1.4, 1.6, 1.8]).caught).toBe(true);
  });

  it('a right note knocks the ember back, but no further than the limit: rushing buys no room', () => {
    const c = new Chase(0, 7);
    c.played(0, 1, 'sure');
    c.wrong(0.5);
    const gap = c.gap!;
    c.played(1, 2, 'stumble');
    expect(c.gap!).toBeGreaterThan(gap);
    c.played(2, 3, 'sure');
    c.played(3, 4, 'sure'); // well early
    expect(c.gap!).toBeLessThanOrEqual(CHASE.maxGap + 1e-9);
  });

  it('the ember sleeps until the first note', () => {
    const c = new Chase(0, 7);
    c.advance(3);
    expect(c.ember).toBeNull();
    expect(c.caught).toBe(false);
  });
});

describe('costumes', () => {
  it('each has its words, colours and settings; the spell suits everywhere', () => {
    for (const c of COSTUMES) {
      expect(c.settings.length, c.id).toBeGreaterThan(0);
      expect(c.words.intro('X'), c.id).toContain('X');
      expect(c.words.learnt('X'), c.id).toContain('X');
      expect(Object.values(c.colours).every((v) => /^#[0-9a-f]{6}$/i.test(v)), c.id).toBe(true);
    }
    expect(costumesFor('sea').map((c) => c.id)).toEqual(['spell', 'whirlpool', 'creature-call']);
    expect(new Set(COSTUMES.map((c) => c.id)).size).toBe(COSTUMES.length);
  });
});
