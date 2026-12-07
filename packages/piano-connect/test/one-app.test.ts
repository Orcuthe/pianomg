import { beforeEach, describe, expect, it } from 'vitest';
import { handBack, handedBack, insidePianomg, readShared, writeShared } from '../src/index.js';

describe('PianOMG and KeyQuest sharing', () => {
  beforeEach(() => localStorage.clear());
  it('knows KeyQuest inside PianOMG from the standalone app', () => {
    expect(insidePianomg('/keyquest.html')).toBe(true);
    expect(insidePianomg('/android_asset/public/keyquest.html')).toBe(true);
    expect(insidePianomg('/index.html')).toBe(false);
    expect(insidePianomg('/')).toBe(false);
  });
  it('says once that KeyQuest has handed back', () => {
    expect(handedBack()).toBe(false);
    handBack();
    expect(handedBack()).toBe(true);
    expect(handedBack()).toBe(false);
  });
  it('passes pupils, who is current and the input', () => {
    expect(readShared()).toBeNull();
    writeShared({ pupils: [{ id: 'u1', name: 'Woody' }], current: 'u1', input: 'piano' });
    expect(readShared()).toEqual({ pupils: [{ id: 'u1', name: 'Woody' }], current: 'u1', input: 'piano' });
    localStorage.setItem('pianomg-shared', '{"pupils":[{"id":3}],"input":"loud"}');
    expect(readShared()).toEqual({ pupils: [], current: null, input: 'keys' });
  });
});
