import { describe, expect, it } from 'vitest';
import { DrillSession, parseNote, seededRandom, type ItemResult } from '@pianomg/drill-engine';
import {
  DASH_LENGTH,
  DASH_LEVELS,
  DASH_PENALTY,
  addPlayer,
  dashDrill,
  dashHint,
  dashStars,
  emptySave,
  parseSave,
  recordDash,
  scoreDash,
} from '../src/index.js';

/** Play a whole dash: `secs` per note, with a wrong key first on every `wrongEvery`th note. */
function playDash(notes = DASH_LEVELS[1]!.notes(), secs = 2, wrongEvery = 0): ItemResult[] {
  const s = new DrillSession({ ...dashDrill(notes), random: seededRandom(3) });
  let t = 0;
  let count = 0;
  s.on('prompt', ({ item }) => {
    count++;
    const due = item.notes[0]!.pitch.midi;
    if (wrongEvery && count % wrongEvery === 0) s.heard({ midi: due + 1, time: t + secs / 2, source: 'midi' });
    t += secs;
    s.heard({ midi: due, time: t, source: 'midi' });
  });
  s.on('itemDone', () => {
    t += 0.5; // the pause between notes isn't on the clock
    s.next(t);
  });
  s.start(t);
  return [...s.results];
}

describe('Key Dash', () => {
  it('gives stars by average time per note, as Note Rush does', () => {
    expect(dashStars(9)).toBe(1);
    expect(dashStars(3.5)).toBe(2);
    expect(dashStars(2.5)).toBe(3);
    expect(dashStars(1.5)).toBe(4);
    expect(dashStars(1)).toBe(5);
    expect(dashStars(0.4)).toBe(5);
  });

  it('asks every note of a level in turn, and stops at the length of a dash', () => {
    const notes = DASH_LEVELS[1]!.notes();
    const results = playDash(notes);
    expect(results).toHaveLength(DASH_LENGTH);
    const asked = results.map((r) => r.item.notes[0]!.key);
    expect(new Set(asked.slice(0, notes.length)).size).toBe(Math.min(notes.length, DASH_LENGTH));
    for (let i = 1; i < asked.length; i++) expect(asked[i]).not.toBe(asked[i - 1]);
  });

  it('times reading only, and adds a penalty for each wrong key', () => {
    const clean = scoreDash(playDash(undefined, 2));
    expect(clean.time).toBeCloseTo(2 * DASH_LENGTH);
    expect(clean.perNote).toBeCloseTo(2);
    expect(clean.stars).toBe(3);
    expect(clean.clean).toBe(DASH_LENGTH);

    const slips = scoreDash(playDash(undefined, 2, 4));
    expect(slips.wrong).toBe(DASH_LENGTH / 4);
    expect(slips.time).toBeCloseTo(2 * DASH_LENGTH + (DASH_LENGTH / 4) * DASH_PENALTY);
    expect(slips.clean).toBe(DASH_LENGTH - DASH_LENGTH / 4);
  });

  it('keeps each player’s best time per level', () => {
    const save = emptySave();
    const player = addPlayer(save, 'Woody');
    const slow = scoreDash(playDash(undefined, 3));
    const fast = scoreDash(playDash(undefined, 1.2));
    expect(recordDash(player, 'neighbours', slow)).toBe(true);
    expect(recordDash(player, 'neighbours', fast)).toBe(true);
    expect(recordDash(player, 'neighbours', slow)).toBe(false);
    expect(player.dash.neighbours).toEqual({ time: 24, stars: 4 });
    // A dash stopped part-way isn't a record.
    expect(recordDash(player, 'treble', { ...fast, notes: 5 })).toBe(false);
    // And bests survive saving and loading; older saves have none.
    expect(parseSave(JSON.parse(JSON.stringify(save))).players[0]!.dash).toEqual({ neighbours: { time: 24, stars: 4 } });
    expect(parseSave({ players: [{ id: 'a', name: 'Old' }] }).players[0]!.dash).toEqual({});
  });

  it('hints with the nearest landmark on the same stave', () => {
    const hint = (n: string) => dashHint(parseNote(n))?.key ?? null;
    expect(hint('treble:A4')).toBe('treble:G4');
    expect(hint('treble:D4')).toBe('treble:C4');
    expect(hint('treble:E5')).toBe('treble:C5');
    expect(hint('treble:A5')).toBe('treble:C6');
    expect(hint('bass:G3')).toBe('bass:F3');
    expect(hint('bass:B3')).toBe('bass:C4');
    expect(hint('bass:E2')).toBe('bass:C2');
    expect(hint('bass:A2')).toBe('bass:C3');
    expect(hint('treble:G4')).toBeNull();
  });
});
