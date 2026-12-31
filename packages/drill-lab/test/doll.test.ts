import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, WARES } from '@pianomg/keyquest-core';
import HERO from '../art/hero/hero.json';
import { fitTogether, partsFor, partsIn, tint, type Library } from '../src/doll.js';

const lib = HERO as unknown as Library;

describe('the hero’s layers', () => {
  it('has every part the look and the Market name', () => {
    for (const id of [DEFAULT_LOOK.hair, DEFAULT_LOOK.top, DEFAULT_LOOK.bottoms, DEFAULT_LOOK.feet]) expect(lib.parts[id!]).toBeDefined();
    for (const w of WARES) if (w.look) expect(lib.parts[w.look], w.id).toBeDefined();
  });
  it('has the choices the mirror offers', () => {
    expect(partsIn(lib, 'hair').length).toBeGreaterThanOrEqual(75);
    expect(partsIn(lib, 'beard').length).toBeGreaterThanOrEqual(50);
    expect(partsIn(lib, 'mark').length).toBeGreaterThanOrEqual(22);
    // The eight first faces and the seven older ones.
    expect(partsIn(lib, 'face').length).toBe(15);
    // A sheet's bare reference head is never a piece.
    expect(Object.keys(lib.parts).filter((id) => id.endsWith('-bare'))).toEqual([]);
  });
  it('wears an outfit over the everyday clothes, and hides the hair under a hat', () => {
    const p = partsFor(lib, { ...DEFAULT_LOOK, beard: 'beard3-3' }, { outfit: 'outfits1-2', head: 'hat1-6' });
    expect([...p.keys()].sort()).toEqual(['beard', 'body', 'head', 'outfit']);
  });
  it('keeps the hair under a crown', () => {
    expect(partsFor(lib, DEFAULT_LOOK, { head: 'hat2-4' }).has('hair')).toBe(true);
  });
  it('puts a miner’s lamp on the head, though it is a light', () => {
    const p = partsFor(lib, DEFAULT_LOOK, { far: 'hat1-3' });
    expect(p.get('head')).toBe('hat1-3');
    expect(p.has('hair')).toBe(false);
  });
  it('puts down what the newest thing can’t be worn with, and says why', () => {
    const two = Object.keys(lib.parts).find((id) => lib.parts[id]!.twoHanded)!;
    const shield = 'shields1-1';
    expect(fitTogether(lib, { near: two, far: shield }, 'near')).toEqual({ worn: { near: two }, off: [{ place: 'far', id: shield, by: two, because: 'both hands' }] });
    expect(fitTogether(lib, { near: two, far: shield }, 'far').worn).toEqual({ far: shield });
    const suit = Object.keys(lib.parts).find((id) => lib.parts[id]!.suit)!;
    expect(fitTogether(lib, { outfit: suit, chest: 'x' }, 'chest').worn).toEqual({ chest: 'x' });
    const robe = Object.keys(lib.parts).find((id) => lib.parts[id]!.long)!;
    expect(fitTogether(lib, { outfit: robe, legs: 'y' }, 'outfit').off[0]!.because).toBe('long');
  });
  it('hides the beard in a closed helm, and the hair under a hood', () => {
    const closed = Object.keys(lib.parts).find((id) => lib.parts[id]!.coversChin)!;
    expect(partsFor(lib, { ...DEFAULT_LOOK, beard: 'beard3-1' }, { head: closed }).has('beard')).toBe(false);
    const hooded = { ...lib, parts: { ...lib.parts, up: { slot: 'cloak', layers: [], hoodDown: 'down' }, down: { slot: 'cloak', layers: [] } } } as Library;
    expect(partsFor(hooded, DEFAULT_LOOK, { cloak: 'up' }).has('hair')).toBe(false);
    const withHat = partsFor(hooded, DEFAULT_LOOK, { cloak: 'up', head: 'hat1-2' });
    expect(withHat.get('cloak')).toBe('down');
  });
  it('colours skin and hair, leaving other colours in the hair alone', () => {
    const px = new Uint8ClampedArray([216, 157, 123, 255, 120, 80, 40, 255, 40, 120, 200, 255]);
    tint(px.subarray(0, 4), 'skin', [108, 78, 61], lib.skin);
    expect([...px.subarray(0, 3)]).toEqual([108, 78, 61]);
    tint(px.subarray(4, 12), 'hair', [200, 200, 220], lib.skin);
    expect(px[4]).not.toBe(120);
    expect([...px.subarray(8, 11)]).toEqual([40, 120, 200]);
  });
});

describe('weapons in the hero’s hand', () => {
  it('has a picture for every Forge weapon', async () => {
    const { WEAPONS } = await import('@pianomg/keyquest-core');
    const { WEAPON_PICTURE } = await import('../src/weapons.js');
    for (const w of WEAPONS) expect(lib.parts[WEAPON_PICTURE[w.id]!], w.id).toBeDefined();
  });
});
