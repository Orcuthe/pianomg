import { describe, expect, it } from 'vitest';
import { CopyMeCoach, copyChunks } from '../src/index.js';

const bars = (c: { from: number; to: number }) => `${c.from + 1}${c.to > c.from ? `-${c.to + 1}` : ''}`;
const fours = [{ from: 0, to: 3 }, { from: 4, to: 7 }];

describe('copyChunks', () => {
  it('moves two bars on one bar at a time, playing each section through once its bars are done', () => {
    expect(copyChunks(fours).map((c) => `${bars(c)}${c.kind === 'section' ? '*' : ''}`)).toEqual(['1-2', '2-3', '3-4', '1-4*', '4-5', '5-6', '6-7', '7-8', '5-8*']);
  });

  it('needs no run-through for a section no longer than the window, and copes with one bar', () => {
    expect(copyChunks([{ from: 0, to: 1 }, { from: 2, to: 3 }]).map(bars)).toEqual(['1-2', '2-3', '3-4']);
    expect(copyChunks([{ from: 0, to: 0 }]).map(bars)).toEqual(['1']);
  });
});

describe('CopyMeCoach', () => {
  it('starts slowly, and moves on after two tries of 90% or more in a row, a little faster each time', () => {
    const coach = new CopyMeCoach({ sections: fours });
    expect(coach.speed).toBe(0.6);
    expect(bars(coach.chunk)).toBe('1-2');
    expect(coach.record({ score: 95 })).toMatchObject({ kind: 'again', good: 1 });
    expect(coach.record({ score: 85 })).toMatchObject({ kind: 'again', good: 0 });
    expect(coach.record({ score: 92 })).toMatchObject({ kind: 'again', good: 1 });
    const out = coach.record({ score: 100 });
    expect(out).toMatchObject({ kind: 'passed', speed: 0.7 });
    expect(bars(coach.chunk)).toBe('2-3');
    expect(coach.progress).toEqual({ learnt: 2, total: 8 });
  });

  it('works up to the piece speed and finishes', () => {
    const coach = new CopyMeCoach({ sections: fours });
    let out;
    for (let i = 0; i < 9; i++) {
      coach.record({ score: 100 });
      out = coach.record({ score: 100 });
    }
    expect(out).toEqual({ kind: 'finished', tryScore: 100 });
    expect(coach.speed).toBe(1);
    expect(coach.finished).toBe(true);
    expect(coach.progress.learnt).toBe(8);
  });

  it('slows down 10% after two poor tries in a row, never below half speed', () => {
    const coach = new CopyMeCoach({ sections: fours }, { speed: 0.6 });
    expect(coach.record({ score: 40 }).kind).toBe('again');
    expect(coach.record({ score: 50 })).toEqual({ kind: 'slower', speed: 0.5, tryScore: 50 });
    coach.record({ score: 40 });
    expect(coach.record({ score: 40 }).kind).toBe('again');
    expect(coach.speed).toBe(0.5);
  });

  it('carries on from a kept state, and starts a section from its first two bars', () => {
    const first = new CopyMeCoach({ sections: fours });
    first.record({ score: 100 });
    first.record({ score: 100 });
    const again = new CopyMeCoach({ sections: fours }, first.state);
    expect(bars(again.chunk)).toBe('2-3');
    expect(again.speed).toBe(0.7);
    expect(bars(again.goToSection(1))).toBe('5-6');
    expect(bars(again.next()!)).toBe('6-7');
  });

  it('previews a try without recording it', () => {
    const coach = new CopyMeCoach({ sections: [{ from: 0, to: 3 }] });
    expect(coach.preview(95)).toBe('again'); // one good try isn't enough yet
    coach.record({ score: 95 });
    expect(coach.preview(95)).toBe('passed');
    expect(coach.preview(80)).toBe('again');
    expect(coach.tries.good).toBe(1);
    coach.record({ score: 40 });
    expect(coach.preview(40)).toBe('slower');
  });

  it('refuses no sections', () => {
    expect(() => new CopyMeCoach({ sections: [] })).toThrow();
  });
});

describe('Copy me: bars with nothing to play', () => {
  it('leaves out chunks where the hands copied have nothing to play, and counts those bars as learnt', () => {
    // An introduction of two bars for the left hand only: the right hand starts in bar 3.
    const coach = new CopyMeCoach({ sections: [{ from: 0, to: 5 }], silent: [0, 1] });
    expect(coach.chunk).toMatchObject({ from: 2, to: 3, kind: 'window' });
    expect(coach.progress).toEqual({ learnt: 0, total: 4 });
    expect(coach.state.learnt).toEqual([0, 1]);
  });

  it('keeps every chunk when nothing is silent', () => {
    expect(new CopyMeCoach({ sections: [{ from: 0, to: 5 }] }).chunk).toMatchObject({ from: 0, to: 1 });
  });
});

describe('practising chosen bars', () => {
  it('copies them whole until passed, then goes back to where the learning had got to', () => {
    const coach = new CopyMeCoach({ sections: [{ from: 0, to: 3 }, { from: 4, to: 7 }] });
    coach.record({ score: 95 });
    coach.record({ score: 95 });
    expect(coach.chunk).toMatchObject({ from: 1, to: 2 });
    expect(coach.isLearnt(0, 1)).toBe(true);
    expect(coach.isLearnt(0, 3)).toBe(false);
    expect(coach.practise(4, 7)).toMatchObject({ from: 4, to: 7, kind: 'section', section: 1 });
    expect(coach.practising).toBe(true);
    expect(coach.preview(95)).toBe('again');
    coach.record({ score: 95 });
    expect(coach.preview(95)).toBe('passed');
    expect(coach.record({ score: 95 })).toMatchObject({ kind: 'passed', next: { from: 1, to: 2 } });
    expect(coach.practising).toBe(false);
    expect(coach.isLearnt(4, 7)).toBe(true);
  });

  it('can practise a piece already learnt, and is finished again after', () => {
    const coach = new CopyMeCoach({ sections: [{ from: 0, to: 1 }] }, { finished: true, learnt: [0, 1], step: 0 });
    coach.practise(0, 1);
    expect(coach.finished).toBe(false);
    coach.record({ score: 95 });
    expect(coach.record({ score: 95 }).kind).toBe('finished');
    expect(coach.finished).toBe(true);
  });
});

