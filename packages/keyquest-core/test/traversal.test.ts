import { describe, expect, it } from 'vitest';
import { seededRandom } from '@pianomg/drill-engine';
import {
  BEATS,
  ROUTES,
  TUNE_BARS,
  addPlayer,
  emptySave,
  journeyFinds,
  journeyGold,
  journeyNotes,
  journeyProgress,
  judgeStep,
  makeTune,
  parseSave,
  recordJourney,
  scoreJourney,
  type Stage,
} from '../src/index.js';

describe('Traversal', () => {
  it('makes tunes on one stave for each hand, from the route\'s notes', () => {
    for (const r of ROUTES)
      for (const hand of ['right', 'left'] as const) {
        const pool = journeyNotes(r.id, hand);
        expect(pool.length).toBeGreaterThanOrEqual(3);
        expect(pool.every((n) => n.clef === (hand === 'right' ? 'treble' : 'bass'))).toBe(true);
      }
  });

  it('writes eight full bars, moving mostly by step, ending held at home', () => {
    const pool = journeyNotes('valley', 'right');
    for (let seed = 1; seed < 30; seed++) {
      const tune = makeTune(pool, 1, seededRandom(seed));
      for (let bar = 0; bar < TUNE_BARS; bar++) {
        const inBar = tune.notes.filter((n) => n.bar === bar);
        expect(inBar.reduce((s, n) => s + n.length, 0)).toBe(BEATS);
      }
      const last = tune.notes[tune.notes.length - 1]!;
      expect(last).toMatchObject({ bar: TUNE_BARS - 1, beat: 0, length: 4 });
      expect(last.note.pitch.name).toBe('C4');
      const idx = tune.notes.map((n) => pool.findIndex((p) => p.key === n.note.key));
      for (let i = 1; i < idx.length - 1; i++) expect(Math.abs(idx[i]! - idx[i - 1]!)).toBeLessThanOrEqual(3);
      expect(tune.chords).toHaveLength(TUNE_BARS);
      expect(tune.chords[TUNE_BARS - 1]!.name).toBe('C');
      expect(tune.chords[TUNE_BARS - 2]!.name).toBe('G');
    }
  });

  it('marks the child\'s notes for each stage', () => {
    const pool = journeyNotes('valley', 'left');
    const child = (stage: Stage) => makeTune(pool, stage, seededRandom(4)).notes;
    for (let bar = 0; bar < TUNE_BARS; bar++) {
      const one = child(1).filter((n) => n.bar === bar);
      expect(one.filter((n) => n.child)).toEqual([one[one.length - 1]]);
      expect(child(2).filter((n) => n.bar === bar && n.child)).toHaveLength(1);
      expect(child(3).filter((n) => n.bar === bar && n.child).length).toBe(Math.min(2, child(3).filter((n) => n.bar === bar).length));
    }
    expect(child(4).every((n) => n.child)).toBe(true);
  });

  it('judges each step by its timing, and a wrong key first as a stumble', () => {
    expect(judgeStep(60, 10, [{ midi: 60, time: 10.1 }])).toEqual({ result: 'sure', offset: expect.closeTo(0.1) });
    expect(judgeStep(60, 10, [{ midi: 60, time: 9.7 }]).result).toBe('wobble');
    expect(judgeStep(60, 10, [{ midi: 60, time: 10.5 }]).result).toBe('wobble');
    expect(judgeStep(60, 10, [{ midi: 60, time: 10.8 }]).result).toBe('splash');
    expect(judgeStep(60, 10, [{ midi: 62, time: 9.9 }, { midi: 60, time: 10.1 }]).result).toBe('stumble');
    expect(judgeStep(60, 10, [{ midi: 72, time: 10 }]).result).toBe('splash');
    expect(judgeStep(60, 10, [{ midi: 72, time: 10 }], true).result).toBe('sure');
  });

  it('scores a journey, and moves the stage and tempo on', () => {
    const sure = { result: 'sure' as const, offset: 0 };
    const all = scoreJourney(Array(8).fill(sure));
    expect(all).toMatchObject({ stars: 3, score: 1 });
    expect(journeyGold(all)).toBe(16);
    const some = scoreJourney([...Array(6).fill(sure), { result: 'splash', offset: null }, { result: 'wobble', offset: 0.3 }]);
    expect(some.stars).toBe(2);
    const p = addPlayer(emptySave(), 'Ted', 1);
    expect(journeyProgress(p, 'fields', 'right')).toEqual({ stage: 1, tempo: 60, best: 0 });
    expect(recordJourney(p, 'fields', 'right', some)).toEqual({ stageUp: false, tempoUp: true });
    expect(journeyProgress(p, 'fields', 'right')).toEqual({ stage: 1, tempo: 66, best: 2 });
    expect(recordJourney(p, 'fields', 'right', all)).toEqual({ stageUp: true, tempoUp: false });
    expect(journeyProgress(p, 'fields', 'right')).toEqual({ stage: 2, tempo: 60, best: 0 });
    expect(journeyProgress(p, 'fields', 'left').stage).toBe(1);
    expect(parseSave(JSON.parse(JSON.stringify({ version: 2, players: [p], current: p.id }))).players[0]!.journeys).toEqual(p.journeys);
  });

  it('finds things along the way on a good journey', () => {
    const random = seededRandom(2);
    const three = scoreJourney(Array(8).fill({ result: 'sure', offset: 0 }));
    const one = scoreJourney(Array(8).fill({ result: 'splash', offset: null }));
    expect(Object.values(journeyFinds(three, 'fields', 1, random).metals)).toEqual([1]);
    expect(journeyFinds(one, 'fields', 1, random)).toEqual({ metals: {}, scraps: 0 });
  });
});
