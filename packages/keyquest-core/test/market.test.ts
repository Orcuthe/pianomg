import { describe, expect, it } from 'vitest';
import { addPlayer, buy, collectEarned, emptySave, owns, parseSave, wardrobe, wear, worn } from '../src/index.js';

const fresh = () => addPlayer(emptySave(), 'Woody');

describe('the Market', () => {
  it('starts the hero in the villager’s tunic', () => {
    const p = fresh();
    expect(worn(p, 'outfit')?.id).toBe('villager');
    expect(worn(p, 'bag')).toBeUndefined();
  });

  it('sells for gold, and puts the thing on', () => {
    const p = fresh();
    p.gold = 100;
    expect(buy(p, 'traveller')).toBe('bought');
    expect(p.gold).toBe(20);
    expect(worn(p, 'outfit')?.id).toBe('traveller');
    expect(buy(p, 'traveller')).toBe('owned');
    expect(buy(p, 'ranger')).toBe('short');
    expect(p.gold).toBe(20);
  });

  it("won't sell what is earned", () => {
    const p = fresh();
    p.gold = 9999;
    expect(buy(p, 'mage')).toBe('not for sale');
    expect(owns(p, 'mage')).toBe(false);
  });

  it('changes outfits, and takes accessories on and off', () => {
    const p = fresh();
    p.gold = 200;
    buy(p, 'traveller');
    buy(p, 'satchel');
    wear(p, 'villager');
    expect(worn(p, 'outfit')?.id).toBe('villager');
    expect(worn(p, 'bag')?.id).toBe('satchel');
    wear(p, 'satchel');
    expect(worn(p, 'bag')).toBeUndefined();
    wear(p, 'villager');
    expect(worn(p, 'outfit')?.id).toBe('villager');
  });

  it('hands over earned things once they are earned', () => {
    const p = fresh();
    expect(collectEarned(p)).toEqual([]);
    p.mines = { 'fields-right': { stage: 4, tempo: 70 } } as never;
    expect(collectEarned(p).map((w) => w.id).sort()).toEqual(['miner', 'minerslamp']);
    expect(collectEarned(p)).toEqual([]);
  });

  it('is remembered in the save, checked', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Woody');
    p.gold = 100;
    buy(p, 'traveller');
    const back = parseSave(JSON.parse(JSON.stringify(save))).players[0]!;
    expect(wardrobe(back)).toEqual({ owned: ['villager', 'traveller'], wearing: { outfit: 'traveller' } });
    const odd = parseSave({ ...JSON.parse(JSON.stringify(save)), players: [{ ...JSON.parse(JSON.stringify(p)), wardrobe: { owned: ['crown'], wearing: { outfit: 'noble', bag: 'satchel' } } }] });
    expect(wardrobe(odd.players[0]!)).toEqual({ owned: ['villager'], wearing: { outfit: 'villager' } });
  });
});
