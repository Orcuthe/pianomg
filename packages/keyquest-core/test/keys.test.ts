import { describe, expect, it } from 'vitest';
import { ItemGenerator, StatsBook, keyAlter, seededRandom } from '@pianomg/drill-engine';
import {
  addPlayer,
  emptySave,
  forgeDrill,
  keyOrderWords,
  keyRule,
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

  it('say what the key does', () => {
    expect(keyRule(1)).toBe('every F is F♯');
    expect(keyRule(-1)).toBe('every B is B♭');
    expect(keyRule(2)).toBe('every F and C is sharp');
    expect(keyRule(-3)).toBe('every B, E and A is flat');
    expect(keyOrderWords(1)).toContain('G major');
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
});
