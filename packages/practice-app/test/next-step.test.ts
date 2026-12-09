import { describe, expect, it } from 'vitest';
import type { Section } from '@pianomg/score-model';
import { nextStep, type NextStepInput } from '../src/next-step.js';
import { sectionProgress, type Session } from '../src/library.js';

// Two sections of four bars each.
const sections: Section[] = [
  { index: 0, label: '1', from: 0, to: 3, firstNumber: '1', lastNumber: '4' },
  { index: 1, label: '2', from: 4, to: 7, firstNumber: '5', lastNumber: '8' },
];

let t = 0;
/** A run over some bars, every bar scoring `score`. */
const run = (mode: 'wait' | 'along', speed: number, score: number, bars: [number, number] | null = [0, 3]): Session => {
  const [from, to] = bars ?? [0, 7];
  return {
    id: `r${++t}`,
    pieceId: 'p',
    at: t,
    mode,
    hands: 'right',
    listening: 'piano',
    speed,
    overall: score,
    loopBars: bars,
    bars: Array.from({ length: to - from + 1 }, (_, i) => ({ measureIndex: from + i, measureNumber: String(from + i + 1), score })),
  };
};

const base = (more: Partial<NextStepInput> = {}): NextStepInput => ({ style: 'traditional', sections, sessions: [], hands: 'right', listened: [], ...more });

describe('Carry on, Traditional', () => {
  it('starts by listening to the whole piece once, then goes straight to Copy me', () => {
    expect(nextStep(base())).toMatchObject({ activity: 'listen', bars: null, speed: 1 });
    expect(nextStep(base({ listened: [0, 1] }))).toMatchObject({ activity: 'copy', bars: [0, 1], section: 0 });
    // Already practising (Copy me started, or runs on the piece): no listening first.
    expect(nextStep(base({ copy: { from: 0, to: 1, speed: 0.6, finished: false } }))).toMatchObject({ activity: 'copy' });
  });

  it('then copies it, from where Copy me has got to', () => {
    expect(nextStep(base({ listened: [0] }))).toMatchObject({ activity: 'copy', bars: [0, 1], speed: 0.6 });
    expect(nextStep(base({ listened: [0], copy: { from: 2, to: 3, speed: 0.7, finished: false } }))).toMatchObject({ activity: 'copy', bars: [2, 3], speed: 0.7 });
  });

  it('counts a section copied once Copy me is on the bars across the join into the next', () => {
    const across = { from: 3, to: 4, speed: 0.8, finished: false };
    expect(nextStep(base({ listened: [0], copy: across }))).toMatchObject({ activity: 'wait', bars: [0, 3], speed: 0.6 });
    const notesDone = [run('wait', 1, 95), run('along', 1, 95)];
    // The next section's Copy me starts on that join, not skipping it.
    expect(nextStep(base({ listened: [0], copy: across, sessions: notesDone }))).toMatchObject({ activity: 'copy', bars: [3, 4], section: 1 });
  });

  it('then learns the notes, then plays in time from 60%, faster each time it goes well', () => {
    const copied = { from: 4, to: 5, speed: 0.8, finished: false };
    expect(nextStep(base({ listened: [0], copy: copied }))).toMatchObject({ activity: 'wait', bars: [0, 3] });
    const notes = [run('wait', 1, 95)];
    expect(nextStep(base({ listened: [0], copy: copied, sessions: notes }))).toMatchObject({ activity: 'along', speed: 0.6 });
    expect(nextStep(base({ listened: [0], copy: copied, sessions: [...notes, run('along', 0.6, 92)] }))).toMatchObject({ activity: 'along', speed: 0.7 });
    expect(nextStep(base({ listened: [0], copy: copied, sessions: [...notes, run('along', 0.7, 80)] }))).toMatchObject({ activity: 'along', speed: 0.7 });
    expect(nextStep(base({ listened: [0], copy: copied, sessions: [...notes, run('along', 0.7, 50)] }))).toMatchObject({ activity: 'along', speed: 0.6 });
    expect(nextStep(base({ listened: [0], copy: copied, sessions: [...notes, run('along', 0.6, 50)] }))).toMatchObject({ activity: 'wait' });
  });

  it('moves to the next section once one goes well at full speed, then plays it all through', () => {
    const done0 = [run('along', 1, 95)];
    expect(nextStep(base({ listened: [0], sessions: done0 }))).toMatchObject({ activity: 'copy', section: 1, bars: [4, 5] });
    const both = [...done0, run('along', 1, 95, [4, 7])];
    expect(nextStep(base({ sessions: both }))).toMatchObject({ activity: 'through', bars: null, speed: 1 });
  });

  it('goes back to a section that went badly in a play-through', () => {
    const both = [run('along', 1, 95), run('along', 1, 95, [4, 7])];
    const through = run('along', 1, 0, null);
    through.bars = through.bars.map((b) => ({ ...b, score: b.measureIndex < 4 ? 95 : 75 }));
    expect(nextStep(base({ sessions: [...both, through] }))).toMatchObject({ activity: 'along', section: 1, speed: 1 });
  });

  it('only counts runs with the same hands', () => {
    const left = { ...run('along', 1, 95), hands: 'left' as const };
    expect(nextStep(base({ listened: [0], sessions: [left] }))).toMatchObject({ activity: 'copy' });
  });
});

describe('Carry on, Casual', () => {
  const casual = (sessions: Session[] = []) => base({ style: 'casual', sessions });
  /** A whole-piece run, section by section. */
  const whole = (speed: number, first: number, second = first): Session => {
    const r = run('along', speed, Math.round((first + second) / 2), null);
    r.bars = r.bars.map((b) => ({ ...b, score: b.measureIndex < 4 ? first : second }));
    return r;
  };

  it('plays the whole piece in time from 75%, faster at 80% or more, slower under 60%', () => {
    expect(nextStep(casual())).toMatchObject({ activity: 'through', bars: null, speed: 0.75 });
    expect(nextStep(casual([whole(0.75, 85)]))).toMatchObject({ activity: 'through', speed: 0.8 });
    expect(nextStep(casual([whole(0.75, 92)]))).toMatchObject({ activity: 'through', speed: 0.85 });
    expect(nextStep(casual([whole(0.75, 70)]))).toMatchObject({ activity: 'through', speed: 0.75 });
    expect(nextStep(casual([whole(0.75, 50)]))).toMatchObject({ activity: 'through', speed: 0.7 });
    expect(nextStep(casual([whole(0.95, 90)]))).toMatchObject({ activity: 'through', speed: 1, why: 'Full speed: play for stars' });
    expect(nextStep(casual([whole(0.95, 85)]))).toMatchObject({ activity: 'through', speed: 1 });
    expect(nextStep(casual()).band).toBe(true);
    expect(nextStep(casual([whole(0.75, 85)])).band).toBe(true);
  });

  it('offers the weakest section on its own, for the pupil to choose', () => {
    const step = nextStep(casual([whole(0.75, 95, 55)]));
    expect(step).toMatchObject({ activity: 'through', speed: 0.75 });
    expect(step.offer).toMatchObject({ activity: 'along', bars: [4, 7], speed: 0.75, section: 1, why: 'Bars 5–8 were tricky: practise just those?' });
    // Nothing to offer when every section went well.
    expect(nextStep(casual([whole(0.75, 90, 85)])).offer).toBeUndefined();
  });

  it('stops offering a section once it has gone well on its own', () => {
    const first = whole(0.75, 95, 55);
    const practised = run('along', 0.75, 90, [4, 7]);
    expect(nextStep(casual([first, practised])).offer).toBeUndefined();
  });

  it('after two poor runs, offers Copy me on the weakest section instead, never switching to it', () => {
    const step = nextStep(casual([whole(0.75, 50, 40), whole(0.7, 50, 30)]));
    expect(step).toMatchObject({ activity: 'through', speed: 0.65 });
    expect(step.offer).toMatchObject({ activity: 'copy', bars: [4, 5], section: 1, why: 'Bars 5–8 are tricky: want me to show you?' });
  });

  it('keeps going at full speed once it has gone well, for three stars', () => {
    expect(nextStep(casual([whole(1, 92)]))).toMatchObject({ activity: 'through', speed: 1 });
  });
});

describe('Repeated sections', () => {
  // Bars 1–4 played twice (a repeat sign), then bars 5–8.
  const repeated: Section[] = [
    { index: 0, label: '1', from: 0, to: 3, firstNumber: '1', lastNumber: '4' },
    { index: 1, label: '1', from: 4, to: 7, firstNumber: '1', lastNumber: '4', repeatOf: 0 },
    { index: 2, label: '2', from: 8, to: 11, firstNumber: '5', lastNumber: '8' },
  ];

  it('learns a repeat with the section it repeats, and moves on past it', () => {
    const done = run('along', 1, 95, [0, 3]);
    expect(nextStep(base({ sections: repeated, listened: [0, 2], sessions: [done], copy: { from: 8, to: 9, speed: 0.6, finished: false } }))).toMatchObject({ section: 2 });
  });

  it('counts a good second time through for the section it repeats', () => {
    const second = run('along', 1, 95, [4, 7]);
    const progress = sectionProgress([second], repeated, 'right');
    expect(progress.map((p) => [p.section.index, p.best])).toEqual([[0, 3], [2, 0]]);
  });
});
