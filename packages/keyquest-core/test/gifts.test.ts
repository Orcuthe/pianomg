import { describe, expect, it } from 'vitest';
import { addPlayer, emptySave, giftsHad, giftsOf, giftsWorn, giftWords, keysReached, nextGift, offerKeyOrder, parseSave, patronsToSeek, recordKeyWork, waveLand, wearGift } from '../src/index.js';

const smith = () => {
  const p = addPlayer(emptySave(), 'Ada');
  p.found.push('silver');
  return p;
};

describe("patrons' gifts", () => {
  it('gives a land’s ten pieces at widening gaps, the crown last', () => {
    const p = smith();
    const got: string[] = [];
    for (let i = 1; i <= 45; i++) for (const g of recordKeyWork(p, 1)) got.push(`${i}:${g.name}`);
    expect(got).toEqual([
      '1:Glacierholm fur cap',
      '3:Glacierholm hooded cloak',
      '6:Glacierholm mask',
      '10:Glacierholm helm',
      '14:Glacierholm breastplate',
      '19:Glacierholm arm guards',
      '25:Glacierholm leg guards',
      '31:Glacierholm visored helm',
      '38:Glacierholm plumed helm',
      '45:Glacierholm crown',
    ]);
    expect(nextGift(p, 1)).toBeNull();
    expect(recordKeyWork(p, 1)).toEqual([]);
  });
  it('counts each key on its own, and says what’s next', () => {
    const p = smith();
    recordKeyWork(p, 1);
    expect(giftsHad(p).map((g) => g.look)).toEqual(['hat6-4']);
    expect(nextGift(p, -1)).toMatchObject({ more: 1 });
    expect(giftWords(p, 1, [])).toEqual(['2 more pieces of work in their mark for the next gift.']);
  });
  it('wears only gifts had, one in each place', () => {
    const p = smith();
    const [cap, cloak] = giftsOf(1);
    wearGift(p, cloak!.id);
    expect(giftsWorn(p)).toEqual({});
    for (let i = 0; i < 3; i++) recordKeyWork(p, 1);
    wearGift(p, cap!.id);
    expect(giftsWorn(p)).toEqual({ cloak: cloak!.id, head: cap!.id });
    wearGift(p, cap!.id, false);
    expect(giftsWorn(p)).toEqual({ cloak: cloak!.id });
  });
  it('keeps gifts through a save', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ada');
    recordKeyWork(p, -2);
    wearGift(p, giftsOf(-2)[0]!.id);
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(back.players[0]!.gifts).toEqual(p.gifts);
  });
  it('offers more orders from patrons with gifts still to give, and lets the pupil seek them', () => {
    const p = smith();
    expect(keysReached(p)).toEqual([1, -1]);
    expect(patronsToSeek(p)).toEqual([-1, 1]);
    for (let i = 0; i < 45; i++) recordKeyWork(p, 1);
    expect(patronsToSeek(p)).toEqual([-1]);
    // 0.5 is under the 0.6 chance while a set is unfinished (the old chance was 0.4).
    let n = 0;
    const r = () => [0.5, 0.9][n++ % 2]!;
    expect(offerKeyOrder(p, r)).toBe(-1);
  });
  it('lets the pupil call out a land’s raiders on the roads', () => {
    const p = smith();
    expect(waveLand(p, 'middle', 1)).toBe(0);
    expect(waveLand(p, 'middle', 1, -1)).toBe(-1);
    expect(waveLand(p, 'green', 1, -1)).toBe(0);
    expect(waveLand(p, 'middle', 1, 3)).toBe(0);
  });
});
