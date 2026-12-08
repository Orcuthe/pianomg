import type { Player } from './players.js';

/**
 * The Mage's Tower: spells are sections of the pupil's pieces, learnt with Copy me and cast (proved) by
 * playing them in time, both in PianOMG. KeyQuest keeps the spells it has rewarded, and pays for each new one.
 */

/** Gold for each spell cast. */
export const SPELL_GOLD = 25;

export const spellKey = (pieceId: string, section: number): string => `${pieceId}:${section}`;

/** Spells cast in PianOMG that this player hasn't been rewarded for yet: added to their spellbook, with gold. */
export function collectSpells<T extends { pieceId: string; spells: ReadonlyArray<{ section: number; name: string; state: string }> }>(
  player: Player,
  books: readonly T[],
): Array<{ name: string; gold: number }> {
  const have = new Set(player.spells ?? []);
  const fresh: Array<{ name: string; gold: number }> = [];
  for (const book of books)
    for (const spell of book.spells) {
      const key = spellKey(book.pieceId, spell.section);
      if (spell.state !== 'cast' || have.has(key)) continue;
      have.add(key);
      fresh.push({ name: spell.name, gold: SPELL_GOLD });
    }
  if (fresh.length) {
    player.spells = [...have];
    player.gold += fresh.reduce((s, f) => s + f.gold, 0);
  }
  return fresh;
}
