import { describe, expect, it } from 'vitest';
import { addPlayer, bringIn, emptySave, linkPupils, progressCode, pupilPlayers, readProgressCode, suggestMatches } from '../src/index.js';

const pupils = [
  { id: 'u1', name: 'Woody' },
  { id: 'u2', name: 'Ted' },
];

describe('KeyQuest players are PianOMG pupils', () => {
  it('gives each pupil a player, linking one of the same name, and follows the current pupil', () => {
    const save = emptySave();
    const old = addPlayer(save, 'woody', 1);
    old.gold = 50;
    linkPupils(save, pupils, 'u2', 10);
    const mine = pupilPlayers(save, pupils);
    expect(mine.map((p) => p.name)).toEqual(['Woody', 'Ted']);
    expect(mine[0]!.id).toBe(old.id);
    expect(mine[0]!.gold).toBe(50);
    expect(save.current).toBe(mine[1]!.id);
    // Again: nothing new, and a renamed pupil renames the player.
    linkPupils(save, [{ id: 'u1', name: 'Woodrow' }, pupils[1]!], 'u1', 20);
    expect(save.players).toHaveLength(2);
    expect(save.players[0]!.name).toBe('Woodrow');
    expect(save.current).toBe(old.id);
  });

  it('keeps players with no pupil, but not among the pupils', () => {
    const save = emptySave();
    addPlayer(save, 'Granny', 1);
    linkPupils(save, pupils, null, 10);
    expect(save.players).toHaveLength(3);
    expect(pupilPlayers(save, pupils).map((p) => p.name)).toEqual(['Woody', 'Ted']);
    expect(save.current).toBe(pupilPlayers(save, pupils)[0]!.id);
  });

  it('survives a save and reload with the links', () => {
    const save = emptySave();
    linkPupils(save, pupils, 'u1', 10);
    const back = readProgressCode(progressCode(save))!;
    expect(back.players.map((p) => p.pupil)).toEqual(['u1', 'u2']);
  });
});

describe('moving progress from the KeyQuest app', () => {
  it('round-trips a save through a code, even with spaces from pasting', () => {
    const old = emptySave();
    const w = addPlayer(old, 'Woody', 1);
    w.gold = 123;
    w.name = 'Woody ✨';
    const code = progressCode(old);
    expect(code.startsWith('KEYQUEST1:')).toBe(true);
    const spaced = code.slice(0, 20) + '\n ' + code.slice(20);
    expect(readProgressCode(spaced)!.players[0]!.gold).toBe(123);
    expect(readProgressCode(spaced)!.players[0]!.name).toBe('Woody ✨');
    expect(readProgressCode('nonsense')).toBeNull();
  });

  it('suggests pupils by name and brings players in, replacing what was played here', () => {
    const old = emptySave();
    addPlayer(old, 'Woody', 1).gold = 300;
    addPlayer(old, 'Cousin', 2).gold = 5;
    const save = emptySave();
    linkPupils(save, pupils, 'u1', 10);
    const here = pupilPlayers(save, pupils)[0]!;
    const matches = suggestMatches(old, pupils);
    expect(matches.map((m) => m.pupil)).toEqual(['u1', null]);
    expect(bringIn(save, pupils, matches)).toBe(1);
    const woody = pupilPlayers(save, pupils)[0]!;
    expect(woody.gold).toBe(300);
    expect(woody.id).toBe(here.id);
    expect(woody.pupil).toBe('u1');
    expect(save.players).toHaveLength(2);
  });
});
