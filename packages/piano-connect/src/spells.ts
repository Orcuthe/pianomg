/**
 * Spells: KeyQuest's costume for Copy me. Each section of a piece a pupil has started is a spell. PianOMG
 * works out where each one stands and writes the pupils' spellbooks here before KeyQuest opens; KeyQuest
 * shows them in the Mage's Tower and sends the pupil back to PianOMG to learn or cast one.
 *
 * - unknown: not copied yet (Learn it: Copy me on that section).
 * - known: copied, on the trail or in KeyQuest: the pupil knows the spell, but hasn't proved it.
 * - cast: proved, by playing the section in time ("Great!" at 70%). Only then is it in KeyQuest's spellbook.
 */

export type SpellState = 'unknown' | 'known' | 'cast';

export interface Spell {
  /** The section's index in the piece. */
  section: number;
  name: string;
  /** The printed bars, for words: "1–4". */
  bars: string;
  state: SpellState;
}

export interface Spellbook {
  pieceId: string;
  title: string;
  spells: Spell[];
}

/** Each pupil's spellbooks, by pupil id ("anyone" before pupils were added). */
export type Spellbooks = Record<string, Spellbook[]>;

const KEY = 'pianomg-spells';
/** Set by KeyQuest when it sends the pupil to PianOMG for a spell, so PianOMG's "back" goes to the Tower. */
const FROM_TOWER = 'pianomg-from-tower';
/** Set by PianOMG when it sends the pupil back to the Tower, so KeyQuest opens there. */
const TO_TOWER = 'keyquest-to-tower';

export function writeSpellbooks(books: Spellbooks): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(books));
  } catch {
    // Storage full or private: the Tower then shows no spellbooks.
  }
}

export function readSpellbooks(): Spellbooks {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
    if (!d || typeof d !== 'object') return {};
    const out: Spellbooks = {};
    for (const [pupil, books] of Object.entries(d as Record<string, unknown>)) {
      if (!Array.isArray(books)) continue;
      out[pupil] = books
        .filter((b): b is Spellbook => !!b && typeof b.pieceId === 'string' && typeof b.title === 'string' && Array.isArray(b.spells))
        .map((b) => ({
          pieceId: b.pieceId,
          title: b.title,
          spells: b.spells.filter(
            (s): s is Spell => !!s && typeof s.section === 'number' && typeof s.name === 'string' && typeof s.bars === 'string' && ['unknown', 'known', 'cast'].includes(s.state),
          ),
        }));
    }
    return out;
  } catch {
    return {};
  }
}

const flag = (key: string, set?: boolean): boolean => {
  try {
    if (set === true) sessionStorage.setItem(key, '1');
    if (set !== undefined) return set;
    const on = sessionStorage.getItem(key) === '1';
    sessionStorage.removeItem(key);
    return on;
  } catch {
    return false;
  }
};

/** KeyQuest, sending the pupil to PianOMG for a spell. */
export const leaveTower = (): boolean => flag(FROM_TOWER, true);
/** PianOMG, opening a spell: true (once) when the pupil came from the Tower. */
export const cameFromTower = (): boolean => flag(FROM_TOWER);
/** PianOMG, sending the pupil back to the Tower. */
export const backToTower = (): boolean => flag(TO_TOWER, true);
/** KeyQuest, opening: true (once) when it should open on the Tower. */
export const openTower = (): boolean => flag(TO_TOWER);

/** Where PianOMG opens a spell: Learn it (Copy me) or Cast it (Play in time). */
export const spellHash = (pieceId: string, section: number, action: 'learn' | 'cast'): string => `#/spell/${pieceId}/${section}-${action}`;

const ADJECTIVES = ['Silver', 'Whispering', 'Golden', 'Starlit', 'Dancing', 'Hidden', 'Rising', 'Gentle', 'Thundering', 'Shimmering', 'Frosted', 'Blooming'];
const NOUNS = ['Wind', 'Lantern', 'Bridge', 'Spark', 'River', 'Feather', 'Comet', 'Bell', 'Mist', 'Ember', 'Wave', 'Moon'];
const KINDS = ['Spell of the', 'Charm of the', 'Song of the', 'Rune of the'];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A spell's name, the same every time for a piece's section: "Charm of the Silver Lantern". */
export function spellName(pieceId: string, section: number): string {
  const h = hash(`${pieceId}#${section}`);
  return `${KINDS[h % KINDS.length]} ${ADJECTIVES[(h >>> 4) % ADJECTIVES.length]} ${NOUNS[(h >>> 10) % NOUNS.length]}`;
}
