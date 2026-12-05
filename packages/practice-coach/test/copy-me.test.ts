import { describe, expect, it } from 'vitest';
import { CopyMeCoach, sectionChunks } from '../src/index.js';

const bars = (c: { from: number; to: number }) => `${c.from + 1}${c.to > c.from ? `-${c.to + 1}` : ''}`;

describe('sectionChunks', () => {
  it('chains bars into phrases: 1, 2, 1-2, 3, 2-3, 4, 3-4, then the whole section', () => {
    expect(sectionChunks({ from: 0, to: 3 }, 0).map(bars)).toEqual(['1', '2', '1-2', '3', '2-3', '4', '3-4', '1-4']);
    expect(sectionChunks({ from: 0, to: 3 }, 0).at(-1)?.kind).toBe('section');
  });

  it('treats a two-bar section joined as the whole section, and one bar as itself', () => {
    expect(sectionChunks({ from: 4, to: 5 }, 1).map((c) => `${bars(c)}:${c.kind}`)).toEqual(['5:bar', '6:bar', '5-6:section']);
    expect(sectionChunks({ from: 2, to: 2 }, 0).map(bars)).toEqual(['3']);
  });
});

describe('CopyMeCoach', () => {
  const two = [{ from: 0, to: 1 }, { from: 2, to: 3 }];

  it('passes a chunk after two good tries in a row, and counts the bars learnt', () => {
    const coach = new CopyMeCoach({ sections: two });
    expect(bars(coach.chunk)).toBe('1');
    expect(coach.record({ score: 95 })).toMatchObject({ kind: 'again', good: 1 });
    expect(coach.record({ score: 80 })).toMatchObject({ kind: 'again', good: 0 });
    expect(coach.record({ score: 92 })).toMatchObject({ kind: 'again', good: 1 });
    const out = coach.record({ score: 100 });
    expect(out.kind).toBe('passed');
    expect(bars(coach.chunk)).toBe('2');
    expect(coach.progress).toEqual({ learnt: 1, total: 4 });
  });

  it('moves through the sections and finishes at full speed', () => {
    const coach = new CopyMeCoach({ sections: two });
    const pass = () => (coach.record({ score: 100 }), coach.record({ score: 100 }));
    pass(); // 1
    pass(); // 2
    expect(pass()).toMatchObject({ kind: 'section', canGoFaster: false });
    expect(bars(coach.next()!)).toBe('3');
    pass();
    pass();
    expect(pass()).toEqual({ kind: 'finished', tryScore: 100 });
    expect(coach.finished).toBe(true);
    expect(coach.progress).toEqual({ learnt: 4, total: 4 });
  });

  it('slows down 10% after two poor tries in a row, never below half speed', () => {
    const coach = new CopyMeCoach({ sections: two }, { speed: 0.6 });
    expect(coach.record({ score: 40 }).kind).toBe('again');
    expect(coach.record({ score: 50 })).toEqual({ kind: 'slower', speed: 0.5, tryScore: 50 });
    coach.record({ score: 40 });
    // Already at the slowest: no slower, just again.
    expect(coach.record({ score: 40 }).kind).toBe('again');
    expect(coach.speed).toBe(0.5);
  });

  it('waits on a note that goes wrong twice, and that helped try counts neither way', () => {
    const coach = new CopyMeCoach({ sections: two });
    expect(coach.record({ score: 80, troubleNotes: ['n3'] }).kind).toBe('again');
    expect(coach.record({ score: 85, troubleNotes: ['n3', 'n4'] })).toEqual({ kind: 'wait', notes: ['n3'], tryScore: 85 });
    expect(coach.waitOn).toEqual(['n3']);
    expect(coach.record({ score: 100 })).toMatchObject({ kind: 'again', good: 0 });
    expect(coach.waitOn).toEqual([]);
  });

  it('offers a passed section again 10% faster, up to the piece speed', () => {
    const coach = new CopyMeCoach({ sections: [{ from: 0, to: 0 }, { from: 1, to: 1 }] }, { speed: 0.75 });
    coach.record({ score: 100 });
    expect(coach.record({ score: 100 })).toEqual({ kind: 'section', canGoFaster: true, fasterSpeed: 0.85, tryScore: 100 });
    expect(bars(coach.faster())).toBe('1');
    expect(coach.speed).toBe(0.85);
    expect(bars(coach.next()!)).toBe('2');
  });

  it('carries on from a kept state', () => {
    const first = new CopyMeCoach({ sections: two });
    first.record({ score: 100 });
    first.record({ score: 100 });
    const again = new CopyMeCoach({ sections: two }, first.state);
    expect(bars(again.chunk)).toBe('2');
    expect(again.progress.learnt).toBe(1);
    expect(again.goToSection(1)).toMatchObject({ from: 2, to: 2 });
  });

  it('refuses no sections', () => {
    expect(() => new CopyMeCoach({ sections: [] })).toThrow();
  });
});
