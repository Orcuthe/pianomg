import { describe, expect, it } from 'vitest';
import { seededRandom } from '@pianomg/drill-engine';
import {
  LANTERN_BEATS,
  MINE_LAST_STAGE,
  MINE_START_TEMPO,
  MINE_TOP_TEMPO,
  SEAMS,
  addFinds,
  addPlayer,
  emptySave,
  makeTrack,
  mineFinds,
  mineGold,
  mineGoal,
  mineProgress,
  parseSave,
  recordMine,
  recoveries,
  scoreJourney,
  type MineStage,
  type StepResult,
} from '../src/index.js';

const run = (results: StepResult[]) => scoreJourney(results.map((result) => ({ result, offset: 0 })));

describe('The Mine Rails', () => {
  it('makes a fresh track on the hand\'s stave, every note the pupil\'s', () => {
    const random = seededRandom(3);
    for (const s of SEAMS)
      for (const hand of ['right', 'left'] as const) {
        const track = makeTrack(s.id, hand, 2, random);
        expect(track.notes.length).toBeGreaterThan(8);
        expect(track.notes.every((n) => n.child)).toBe(true);
        expect(new Set(track.notes.map((n) => n.note.clef))).toEqual(new Set([hand === 'right' ? 'treble' : 'bass']));
      }
  });

  it('keeps the first stage to steady crotchets, and mixes the rhythms later', () => {
    const random = seededRandom(5);
    const first = makeTrack('fields', 'right', 1, random);
    expect(first.notes.every((n) => n.length === 1)).toBe(true);
    const lengths = new Set<number>();
    for (let i = 0; i < 6; i++) makeTrack('valley', 'right', 3, random).notes.forEach((n) => lengths.add(n.length));
    expect(lengths.size).toBeGreaterThan(1);
  });

  it('makes new music each time', () => {
    const random = seededRandom(9);
    const a = makeTrack('valley', 'right', 2, random).notes.map((n) => n.note.pitch.midi).join();
    const b = makeTrack('valley', 'right', 2, random).notes.map((n) => n.note.pitch.midi).join();
    expect(a).not.toEqual(b);
  });

  it('lights less of the track ahead, the deeper the pupil goes', () => {
    const reach = ([1, 2, 3, 4] as MineStage[]).map((s) => LANTERN_BEATS[s]);
    expect(reach).toEqual([...reach].sort((x, y) => y - x));
    expect(reach[3]).toBeLessThan(reach[0]!);
  });

  it('counts getting straight back on the rails after a slip', () => {
    expect(recoveries(['sure', 'splash', 'sure', 'stumble', 'splash', 'wobble', 'sure'])).toEqual({ slips: 3, recovered: 2 });
    // A slip on the last note has nothing after it.
    expect(recoveries(['sure', 'sure', 'splash'])).toEqual({ slips: 0, recovered: 0 });
  });

  it('goes deeper on three stars, back at the starting tempo; two stars speeds the cart up', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ann');
    expect(mineProgress(p, 'fields', 'right')).toEqual({ stage: 1, tempo: MINE_START_TEMPO, best: 0 });
    expect(recordMine(p, 'fields', 'right', run(Array(10).fill('sure')))).toEqual({ stageUp: true, tempoUp: false });
    expect(mineProgress(p, 'fields', 'right').stage).toBe(2);
    expect(recordMine(p, 'fields', 'right', run([...Array(8).fill('sure'), 'splash', 'splash']))).toEqual({ stageUp: false, tempoUp: true });
    expect(mineProgress(p, 'fields', 'right').tempo).toBe(MINE_START_TEMPO + 6);
    // Each seam and hand keeps its own place.
    expect(mineProgress(p, 'fields', 'left').stage).toBe(1);
    // At the deepest stage, three stars speeds up instead.
    p.mines!['hills-right'] = { stage: MINE_LAST_STAGE, tempo: MINE_TOP_TEMPO - 2, best: 0 };
    recordMine(p, 'hills', 'right', run(Array(10).fill('sure')));
    expect(mineProgress(p, 'hills', 'right')).toMatchObject({ stage: MINE_LAST_STAGE, tempo: MINE_TOP_TEMPO });
  });

  it('pays gold for notes played, and ore and gems for doing well', () => {
    const great = run(Array(24).fill('sure'));
    expect(mineGold(great)).toBe(48);
    expect(mineFinds(great, 1)).toEqual({ ore: 4, gems: 1 });
    expect(mineFinds(great, 3)).toEqual({ ore: 4, gems: 2 });
    const good = run([...Array(8).fill('sure'), 'splash', 'splash']);
    expect(mineFinds(good, 2)).toEqual({ ore: 1, gems: 0 });
    expect(mineFinds(run(['splash', 'splash', 'sure']), 2)).toEqual({ ore: 0, gems: 0 });
  });

  it('keeps ore, gems and progress through a save', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ann');
    recordMine(p, 'valley', 'left', run(Array(10).fill('sure')));
    addFinds(p, { ore: 3, gems: 1 });
    const back = parseSave(JSON.parse(JSON.stringify(save))).players[0]!;
    expect(back.mines).toEqual(p.mines);
    expect(back.ore).toBe(3);
    expect(back.gems).toBe(1);
  });

  it('says what success is, and that the cart never waits', () => {
    expect(mineGoal(1)).toContain('never stops');
    expect(mineGoal(1)).toContain('deeper');
    expect(mineGoal(MINE_LAST_STAGE)).not.toContain('deeper');
  });
});
