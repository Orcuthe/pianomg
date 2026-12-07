import { describe, expect, it } from 'vitest';
import { seededRandom } from '@pianomg/drill-engine';
import { addPlayer, emptySave, judgeTap, parseSave, makeRhythm, recordRhythm, rhythmGold, rhythmProgress, scoreRhythm, strayTaps, tapWindows, type RhythmStage } from '../src/index.js';

describe('Crystal Caves: rhythms', () => {
  it('fills every bar with four beats, starts on a note and ends on a held one', () => {
    for (const stage of [1, 2, 3, 4] as RhythmStage[])
      for (let seed = 1; seed <= 30; seed++) {
        const tune = makeRhythm(stage, seededRandom(seed));
        for (let bar = 0; bar < 8; bar++) expect(tune.notes.filter((n) => n.bar === bar).reduce((s, n) => s + n.length, 0)).toBe(4);
        expect(tune.notes[0]!.rest).toBeUndefined();
        const last = tune.notes.at(-1)!;
        expect(last.rest).toBeUndefined();
        expect(last.length).toBeGreaterThanOrEqual(2);
        // Every note but a rest is the child's to tap.
        expect(tune.notes.every((n) => n.child === !n.rest)).toBe(true);
      }
  });

  it('brings in rests, then quavers, then dotted notes, stage by stage', () => {
    const has = (stage: RhythmStage, test: (n: { length: number; rest?: boolean }) => boolean) =>
      Array.from({ length: 20 }, (_, i) => makeRhythm(stage, seededRandom(i + 1))).some((t) => t.notes.some(test));
    expect(has(1, (n) => !!n.rest || n.length < 1)).toBe(false);
    expect(has(2, (n) => !!n.rest)).toBe(true);
    expect(has(2, (n) => n.length < 1)).toBe(false);
    expect(has(3, (n) => n.length === 0.5)).toBe(true);
    expect(has(3, (n) => n.length === 1.5)).toBe(false);
    expect(has(4, (n) => n.length === 1.5)).toBe(true);
  });
});

describe('Crystal Caves: judging taps', () => {
  it('narrows the windows between quick notes, so one tap is never claimed twice', () => {
    expect(tapWindows([0, 1, 2], 1)).toEqual({ sure: 0.1, early: 0.25, late: 0.3 });
    // Quavers at 100 a minute: 0.3 s apart.
    const w = tapWindows([0, 0.3, 0.6], 1);
    expect(w.early).toBeCloseTo(0.15);
    expect(w.late).toBeCloseTo(0.15);
  });

  it('judges any key by its timing, and counts taps where no note starts', () => {
    const due = [1, 2, 3, 3.5, 4];
    const taps = [1.02, 1.5, 2.2, 3.01, 3.52, 3.98];
    const used = new Set<number>();
    const results = due.map((_, i) => judgeTap(due, i, taps, used));
    expect(results.map((r) => r.result)).toEqual(['sure', 'wobble', 'sure', 'sure', 'sure']);
    expect(results[1]!.offset).toBeCloseTo(0.2);
    expect(strayTaps(due, taps, used)).toBe(1);
  });

  it('marks a note with no tap near it missed', () => {
    const used = new Set<number>();
    expect(judgeTap([1, 2], 1, [1.0, 2.6], used).result).toBe('missed');
  });

  it("doesn't let tapping every beat pass a rhythm with minims and rests", () => {
    // Bar: minim, crotchet, rest (beats 0, 2, 3 rest) at 60: notes at 0 and 2; tapping 0, 1, 2, 3.
    const due = [0, 2, 4, 6];
    const taps = [0, 1, 2, 3, 4, 5, 6, 7];
    const used = new Set<number>();
    const results = due.map((_, i) => judgeTap(due, i, taps, used));
    const score = scoreRhythm(results, strayTaps(due, taps, used));
    expect(score.strays).toBe(3);
    expect(score.stars).toBe(1);
  });

  it('scores like a journey: three stars at 90%, two at 70%', () => {
    const sure = { result: 'sure' as const, offset: 0 };
    expect(scoreRhythm(Array(10).fill(sure), 0).stars).toBe(3);
    expect(scoreRhythm([...Array(9).fill(sure), { result: 'missed', offset: null }], 0).stars).toBe(3);
    expect(scoreRhythm([...Array(8).fill(sure), { result: 'missed', offset: null }, { result: 'missed', offset: null }], 0).stars).toBe(2);
    expect(scoreRhythm(Array(10).fill(sure), 1).stars).toBe(3);
    expect(scoreRhythm(Array(10).fill(sure), 3).stars).toBe(2);
  });
});

describe('Crystal Caves: progress', () => {
  it('moves on a stage at three stars, speeds up at two, and is saved', () => {
    const save = emptySave();
    const player = addPlayer(save, 'Ada', 1);
    expect(rhythmProgress(player)).toEqual({ stage: 1, tempo: 60, best: 0 });
    const two = scoreRhythm([{ result: 'sure', offset: 0 }, { result: 'wobble', offset: 0.2 }, { result: 'wobble', offset: 0.2 }], 0);
    expect(recordRhythm(player, two)).toEqual({ stageUp: false, tempoUp: true });
    expect(rhythmProgress(player).tempo).toBe(66);
    const three = scoreRhythm([{ result: 'sure', offset: 0 }], 0);
    expect(recordRhythm(player, three)).toEqual({ stageUp: true, tempoUp: false });
    expect(rhythmProgress(player)).toEqual({ stage: 2, tempo: 60, best: 0 });
    expect(rhythmGold(three)).toBe(2);
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(rhythmProgress(back.players[0]!).stage).toBe(2);
  });
});
