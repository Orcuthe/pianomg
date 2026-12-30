import { describe, expect, it } from 'vitest';
import { ItemGenerator, StatsBook, keyAlter, seededRandom } from '@pianomg/drill-engine';
import {
  addPlayer,
  emptySave,
  dashBestId,
  forgeDrill,
  parseDashBests,
  recordDash,
  siegeRewards,
  siegeTargets,
  keyOrderWords,
  keyLetters,
  meetPatron,
  patronMet,
  waveLand,
  keysReached,
  offerKeyOrder,
  parseSave,
  recordKeyOrder,
} from '../src/index.js';

const fresh = () => addPlayer(emptySave(), 'Woody');

describe('orders in a key', () => {
  it('start once silver is found, with G and F major', () => {
    const p = fresh();
    expect(keysReached(p)).toEqual([]);
    expect(offerKeyOrder(p, () => 0)).toBeNull();
    p.found.push('silver');
    expect(keysReached(p)).toEqual([1, -1]);
  });

  it('reach D and B♭, then A and E♭, after enough orders', () => {
    const p = fresh();
    p.found.push('silver');
    for (let i = 0; i < 2; i++) recordKeyOrder(p, 'fine');
    expect(recordKeyOrder(p, 'fine').newKeys).toEqual([2, -2]);
    for (let i = 0; i < 4; i++) recordKeyOrder(p, 'crude');
    expect(recordKeyOrder(p, 'flawless').newKeys).toEqual([3, -3]);
    expect(p.keyOrders).toBe(8);
  });

  it('pay extra gold by quality', () => {
    const p = fresh();
    const before = p.gold;
    expect(recordKeyOrder(p, 'flawless').gold).toBe(40);
    expect(p.gold).toBe(before + 40);
  });

  it('come up only some of the time, in a key reached', () => {
    const p = fresh();
    p.found.push('silver');
    const random = seededRandom(7);
    const offers = Array.from({ length: 400 }, () => offerKeyOrder(p, random));
    const made = offers.filter((k) => k !== null);
    expect(made.length).toBeGreaterThan(100);
    expect(made.length).toBeLessThan(240);
    expect(new Set(made)).toEqual(new Set([1, -1]));
  });

  it('match the metal: sharp keys for a metal of sharps', () => {
    const p = fresh();
    p.found.push('silver');
    const pool = [{ pitch: { step: 'C', alter: 1, octave: 4, midi: 61 } }] as never;
    const random = seededRandom(5);
    const made = Array.from({ length: 100 }, () => offerKeyOrder(p, random, 1, pool));
    expect(new Set(made)).toEqual(new Set([1]));
  });

  it('say who wants the order, without naming a key', () => {
    expect(keyLetters(1)).toBe('every F');
    expect(keyLetters(2)).toBe('every F and C');
    expect(keyLetters(-3)).toBe('every B, E and A');
    // The first order from a patron explains their mark; after that, just who it's for. Never a key's name.
    expect(keyOrderWords(1, true)).toBe("The Glacier Guard want this one. Their smiths strike every F sharp: that's their mark, just after the clef, and nothing by the note will remind you. Up to 40 gold extra.");
    expect(keyOrderWords(-3, false)).toBe('The Lady of Evenmere wants this one. Up to 40 gold extra.');
    for (const k of [1, -1, 2, -2, 3, -3]) for (const first of [true, false]) expect(keyOrderWords(k, first)).not.toMatch(/major|key/i);
  });

  it('put the key into a hot forging only', () => {
    const choice = { metal: 'copper' as const, blueprint: 'beltknife' as const, hot: true, darkQuench: false, key: 1 };
    expect(forgeDrill(choice, new StatsBook()).key).toBe(1);
    expect(forgeDrill({ ...choice, hot: false }, new StatsBook()).key).toBeUndefined();
    const gen = new ItemGenerator({ ...forgeDrill(choice, new StatsBook()), random: seededRandom(3) } as never);
    for (let i = 0; i < 30; i++)
      for (const n of gen.next().notes) if (n.pitch.step === 'F') expect(n.pitch.alter).toBe(keyAlter(1, 'F'));
  });

  it('are remembered in the save', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Woody');
    p.keyOrders = 4;
    expect(parseSave(JSON.parse(JSON.stringify(save))).players[0]!.keyOrders).toBe(4);
  });

  it('remember the patrons met', () => {
    const p = fresh();
    expect(patronMet(p, 1)).toBe(false);
    meetPatron(p, 1);
    meetPatron(p, 1);
    expect(p.patrons).toEqual([1]);
  });

  it('send raiders from the lands every third wave, once a land is known, past the village green', () => {
    const p = fresh();
    expect(waveLand(p, 'middle', 3)).toBe(0);
    p.found.push('silver');
    expect(waveLand(p, 'green', 3)).toBe(0);
    expect([1, 2, 3, 4, 5, 6, 9].map((w) => waveLand(p, 'middle', w))).toEqual([0, 0, 1, 0, 0, -1, 1]);
  });

  it('give Key Dash its own bests in each key', () => {
    const p = fresh();
    const score = { time: 30, notes: 20, wrong: 0, penalty: 0, perNote: 1.5, stars: 4, clean: 20 };
    expect(recordDash(p, 'treble', score, 1)).toBe(true);
    expect(p.dash[dashBestId('treble', 1)]?.time).toBe(30);
    expect(p.dash.treble).toBeUndefined();
    expect(parseDashBests(JSON.parse(JSON.stringify(p.dash)))['treble@1']?.stars).toBe(4);
  });

  it('put Defend the Village in a key, for a quarter more gold', () => {
    const t = siegeTargets({ roads: 'middle', wave: 3, key: -1 }, null, new StatsBook());
    expect(t.pool.some((n) => n.pitch.step === 'B' && n.pitch.alter === 0)).toBe(false);
    expect(t.pool.some((n) => n.pitch.step === 'B' && n.pitch.alter === -1)).toBe(true);
    const plain = siegeRewards(['grunt', 'grunt', 'brute'], 0, true, () => 0.9, { roads: 'middle', wave: 3 });
    const keyed = siegeRewards(['grunt', 'grunt', 'brute'], 0, true, () => 0.9, { roads: 'middle', wave: 3, key: -1 });
    expect(keyed.gold).toBe(Math.round(plain.gold * 1.25));
  });
});
