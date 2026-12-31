import { describe, expect, it } from 'vitest';
import { addPlayer, armourWorn, defence, emptySave, giftsOf, isWorn, parseSave, recordKeyWork, wearArmour, wearGift, type Item } from '../src/index.js';

const piece = (blueprint: string, power: number, metal = 'bronze'): Item => ({ id: blueprint, blueprint, metal, quality: 'fine', edge: null, power, made: 1, name: blueprint }) as Item;

describe('wearing the Forge’s armour', () => {
  it('wears one piece in each place, mixed across sets, and adds up their defence', () => {
    const p = addPlayer(emptySave(), 'Ada');
    const gauntlets = piece('gauntlets', 8, 'mildsteel');
    const shirt = piece('chainshirt', 5);
    const hauberk = piece('hauberk', 6);
    p.inventory.push(gauntlets, shirt, hauberk);
    wearArmour(p, gauntlets);
    wearArmour(p, shirt);
    expect(defence(p)).toBe(13);
    wearArmour(p, hauberk);
    expect(isWorn(p, shirt)).toBe(false);
    expect(Object.keys(armourWorn(p)).sort()).toEqual(['arms', 'body']);
    expect(defence(p)).toBe(14);
    wearArmour(p, gauntlets, false);
    expect(defence(p)).toBe(6);
  });
  it('shares a place with a patron’s gift: whichever goes on last stays', () => {
    const p = addPlayer(emptySave(), 'Ada');
    for (let i = 0; i < 14; i++) recordKeyWork(p, 1);
    const breastplate = giftsOf(1).find((g) => g.place === 'chest')!;
    const shirt = piece('chainshirt', 5);
    p.inventory.push(shirt);
    wearGift(p, breastplate.id);
    expect(wearArmour(p, shirt)).toBe(breastplate.id);
    expect(p.gifts!.worn.chest).toBeUndefined();
    wearGift(p, breastplate.id);
    expect(isWorn(p, shirt)).toBe(false);
  });
  it('keeps what’s worn through a save, and the best piece forged is the one worn', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ada');
    const shirt = piece('chainshirt', 5);
    p.inventory.push(shirt);
    wearArmour(p, shirt);
    const back = parseSave(JSON.parse(JSON.stringify(save))).players[0]!;
    expect(back.armour).toEqual({ body: 'chainshirt' });
    back.inventory = [piece('chainshirt', 9, 'silver')];
    expect(defence(back)).toBe(9);
  });
});
