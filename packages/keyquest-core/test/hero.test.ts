import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, EYE_COLOURS, HAIR_COLOURS, SKIN_TONES, parseLook } from '../src/hero.js';
import { WARES } from '../src/market.js';

describe('the hero’s look', () => {
  it('reads back a saved look', () => {
    const look = { ...DEFAULT_LOOK, hair: 'hair2-7', beard: 'beard1-3', mark: null, skin: SKIN_TONES[6]!, eyes: EYE_COLOURS[3]!, feet: null };
    expect(parseLook(JSON.parse(JSON.stringify(look)))).toEqual(look);
  });
  it('falls back to the default for anything malformed', () => {
    const l = parseLook({ hair: '../etc', skin: 'red', top: 42, hairColour: HAIR_COLOURS[0] })!;
    expect(l.hair).toBe(DEFAULT_LOOK.hair);
    expect(l.skin).toBe(DEFAULT_LOOK.skin);
    expect(l.top).toBe(DEFAULT_LOOK.top);
    expect(l.hairColour).toBe(HAIR_COLOURS[0]);
  });
  it('has no look when none was saved', () => {
    expect(parseLook(undefined)).toBeUndefined();
  });
  it('dresses the Market’s outfits from the picture library', () => {
    for (const w of WARES.filter((x) => x.slot === 'outfit' && x.id !== 'villager')) expect(w.look).toMatch(/^outfits\d-\d$/);
  });
});

describe('dyed clothes', () => {
  it('keeps a dye for each garment, or none for as made', () => {
    const look = parseLook({ ...DEFAULT_LOOK, topColour: '#2F4F7F', bottomsColour: 'blue', feetColour: null });
    expect(look).toMatchObject({ topColour: '#2f4f7f', bottomsColour: null, feetColour: null });
    expect(parseLook({ ...DEFAULT_LOOK, topColour: undefined })!.topColour).toBeNull();
  });
});
