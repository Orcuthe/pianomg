import { describe, expect, it } from 'vitest';
import { addPlayer, collectSpells, emptySave, parseSave, SPELL_GOLD } from '../src/index.js';

describe("The Mage's Tower", () => {
  it('rewards each spell cast once, and keeps it in the save', () => {
    const save = emptySave();
    const player = addPlayer(save, 'Ada', 1);
    const books = [
      {
        pieceId: 'p1',
        spells: [
          { section: 0, name: 'Spell of the Silver Wind', state: 'cast' },
          { section: 1, name: 'Charm of the Golden Bell', state: 'known' },
        ],
      },
    ];
    expect(collectSpells(player, books)).toEqual([{ name: 'Spell of the Silver Wind', gold: SPELL_GOLD }]);
    expect(player.gold).toBe(SPELL_GOLD);
    expect(collectSpells(player, books)).toEqual([]);
    books[0]!.spells[1]!.state = 'cast';
    expect(collectSpells(player, books).map((s) => s.name)).toEqual(['Charm of the Golden Bell']);
    expect(parseSave(JSON.parse(JSON.stringify(save))).players[0]!.spells).toEqual(['p1:0', 'p1:1']);
  });
});
