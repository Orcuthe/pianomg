import { drillNote, naturalsBetween, parseNote, type Random } from '@pianomg/drill-engine';
import type { Player } from './players.js';
import { magicLevel, nameSpell, seedOf, type HandPlan, type Spell, type SpellNote } from './spells.js';
import type { Hand } from './traversal.js';

/**
 * The Mage's Tower, in the village: spells for general practice, on no particular piece. Most are short
 * passages the tower makes up at the pupil's level; now and then one is a famous moment from a classic
 * (all long out of copyright, written out here afresh). The tower has four floors, opened as spells are
 * learnt: each asks a little more.
 */

export interface Floor {
  floor: 1 | 2 | 3 | 4;
  name: string;
  about: string;
  /** Spells learnt to reach it. */
  opens: number;
  tempo: number;
}

export const FLOORS: readonly Floor[] = [
  { floor: 1, name: 'The Novice Hall', about: 'One hand, step by step, in crotchets and minims.', opens: 0, tempo: 80 },
  { floor: 2, name: 'The Library', about: 'One hand: skips as well as steps, and quavers.', opens: 3, tempo: 90 },
  { floor: 3, name: 'The Observatory', about: 'One hand: wider leaps, dotted rhythms, more of the stave.', opens: 6, tempo: 100 },
  { floor: 4, name: 'The Spire', about: 'Both hands, passing one line between them.', opens: 10, tempo: 96 },
];

/** The highest floor open to the player. */
export function towerFloor(player: Pick<Player, 'spells'>): Floor {
  const learnt = magicLevel(player).learnt;
  return [...FLOORS].reverse().find((f) => learnt >= f.opens)!;
}

// ---- Classics ----

const LENGTHS: Record<string, number> = { w: 4, 'h.': 3, h: 2, 'q.': 1.5, q: 1, '8.': 0.75, '8': 0.5, '16': 0.25 };

/**
 * Notes written as "E4/q D#5/16 r/8 L:C4/16": a pitch (or r, a rest) and a length; L: or R: for the hand,
 * else `hand`. Bar lines ("|") are for reading only.
 */
export function phrase(text: string, hand: Hand): SpellNote[] {
  const out: SpellNote[] = [];
  let beat = 0;
  for (const token of text.trim().split(/\s+/)) {
    if (token === '|') continue;
    const m = /^(?:([LR]):)?([^/]+)\/(.+)$/.exec(token);
    if (!m || LENGTHS[m[3]!] === undefined) throw new Error(`Can't read "${token}".`);
    const length = LENGTHS[m[3]!]!;
    if (m[2] !== 'r') {
      const h: Hand = m[1] === 'L' ? 'left' : m[1] === 'R' ? 'right' : hand;
      const n = parseNote(m[2]!);
      out.push({ beat, length, hand: h, note: drillNote(n.pitch, h === 'right' ? 'treble' : 'bass') });
    }
    beat += length;
  }
  return out;
}

interface Classic {
  id: string;
  name: string;
  credit: string;
  floor: 1 | 2 | 3 | 4;
  time: [number, number];
  bars: number;
  tempo: number;
  hand: Hand;
  hands: HandPlan;
  notes: string;
}

/** Famous moments, all out of copyright; some moved to an easier key, as the credit says. */
export const CLASSICS: readonly Classic[] = [
  {
    id: 'joy',
    name: 'Joyful Chorus',
    credit: 'Beethoven: Ode to Joy, from his Ninth Symphony (in C)',
    floor: 1,
    time: [4, 4],
    bars: 4,
    tempo: 100,
    hand: 'right',
    hands: { kind: 'one' },
    notes: 'E4/q E4/q F4/q G4/q | G4/q F4/q E4/q D4/q | C4/q C4/q D4/q E4/q | E4/q. D4/8 D4/h',
  },
  {
    id: 'homeward',
    name: 'Homeward Charm',
    credit: 'Dvořák: the Largo theme, from the New World Symphony (in C)',
    floor: 1,
    time: [4, 4],
    bars: 2,
    tempo: 60,
    hand: 'right',
    hands: { kind: 'one' },
    notes: 'E4/q. G4/8 G4/h | E4/q. D4/8 C4/h',
  },
  {
    id: 'canon',
    name: 'Canon Ward',
    credit: 'Pachelbel: Canon in D, the bass line',
    floor: 2,
    time: [4, 4],
    bars: 4,
    tempo: 70,
    hand: 'left',
    hands: { kind: 'one' },
    notes: 'D4/h A3/h | B3/h F#3/h | G3/h D3/h | G3/h A3/h',
  },
  {
    id: 'minuet',
    name: 'Courtly Step',
    credit: 'Petzold: Minuet in G (long thought to be by Bach)',
    floor: 2,
    time: [3, 4],
    bars: 4,
    tempo: 100,
    hand: 'right',
    hands: { kind: 'one' },
    notes: 'D5/q G4/8 A4/8 B4/8 C5/8 | D5/q G4/q G4/q | E5/q C5/8 D5/8 E5/8 F#5/8 | G5/q G4/q G4/q',
  },
  {
    id: 'fate',
    name: "Fate's Knock",
    credit: 'Beethoven: the opening of his Fifth Symphony',
    floor: 2,
    time: [2, 4],
    bars: 4,
    tempo: 108,
    hand: 'right',
    hands: { kind: 'one' },
    notes: 'r/8 G4/8 G4/8 G4/8 | Eb4/h | r/8 F4/8 F4/8 F4/8 | D4/h',
  },
  {
    id: 'elise',
    name: "Elise's Whisper",
    credit: 'Beethoven: Für Elise',
    floor: 3,
    time: [3, 8],
    bars: 2,
    tempo: 70,
    hand: 'right',
    hands: { kind: 'one' },
    notes: 'E5/16 D#5/16 E5/16 D#5/16 E5/16 B4/16 | D5/16 C5/16 A4/8 r/8',
  },
  {
    id: 'mountain-king',
    name: "Mountain King's Stride",
    credit: 'Grieg: In the Hall of the Mountain King',
    floor: 3,
    time: [4, 4],
    bars: 2,
    tempo: 100,
    hand: 'left',
    hands: { kind: 'one' },
    notes: 'B2/8 C#3/8 D3/8 E3/8 F#3/8 D3/8 F#3/q | E#3/8 C#3/8 E#3/q E3/8 C3/8 E3/q',
  },
  {
    id: 'prelude',
    name: 'Prelude of Light',
    credit: 'Bach: Prelude in C, from the Well-Tempered Clavier (the opening, each note played once)',
    floor: 4,
    time: [4, 4],
    bars: 1,
    tempo: 60,
    hand: 'right',
    hands: { kind: 'together' },
    notes: 'L:C4/16 L:E4/16 G4/16 C5/16 E5/16 G4/16 C5/16 E5/16 L:C4/16 L:E4/16 G4/16 C5/16 E5/16 G4/16 C5/16 E5/16',
  },
];

export function classicSpell(c: Classic): Spell {
  return {
    id: `classic:${c.id}`,
    name: c.name,
    source: 'classic',
    credit: c.credit,
    time: c.time,
    bars: c.bars,
    tempo: c.tempo,
    notes: phrase(c.notes, c.hand),
    hands: c.hands,
    floor: c.floor,
  };
}

// ---- Made-up spells ----

/** The notes a floor's spells use, for each hand. */
const RANGES: Record<1 | 2 | 3, Record<Hand, [string, string]>> = {
  1: { right: ['C4', 'G4'], left: ['C3', 'G3'] },
  2: { right: ['C4', 'C5'], left: ['C3', 'C4'] },
  3: { right: ['A3', 'E5'], left: ['E2', 'D4'] },
};

/** Rhythms for a bar, by floor and time; the last bar ends on a long note. */
const RHYTHMS: Record<1 | 2 | 3, Record<'4/4' | '3/4', { bars: number[][]; last: number[][] }>> = {
  1: {
    '4/4': { bars: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [1, 2, 1]], last: [[1, 1, 2], [1, 1, 1, 1]] },
    '3/4': { bars: [[1, 1, 1], [2, 1]], last: [[1, 2], [1, 1, 1]] },
  },
  2: {
    '4/4': { bars: [[1, 1, 1, 1], [0.5, 0.5, 1, 1, 1], [1, 0.5, 0.5, 2], [1, 1, 0.5, 0.5, 1]], last: [[1, 1, 2], [0.5, 0.5, 1, 2]] },
    '3/4': { bars: [[1, 1, 1], [0.5, 0.5, 1, 1], [1, 0.5, 0.5, 1]], last: [[1, 2], [0.5, 0.5, 2]] },
  },
  3: {
    '4/4': { bars: [[1.5, 0.5, 1, 1], [1, 1.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 2], [1, 0.5, 0.5, 1.5, 0.5]], last: [[1.5, 0.5, 2], [1, 1, 2]] },
    '3/4': { bars: [[1.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 1], [1, 1, 1]], last: [[1.5, 0.5, 1], [3]] },
  },
};

/** The largest step, in stave steps, on each floor. */
const MOVES: Record<1 | 2 | 3, number[]> = { 1: [-1, 1], 2: [-1, 1, -2, 2, -1, 1], 3: [-1, 1, -2, 2, -3, 3, -4, 4] };

/** A made-up passage for one hand on floors 1 to 3: mostly by step, ending on its home note. */
export function madeUpOneHand(floor: 1 | 2 | 3, hand: Hand, random: Random): { notes: SpellNote[]; time: [number, number]; minor: boolean } {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;
  const clef = hand === 'right' ? 'treble' : 'bass';
  const [low, high] = RANGES[floor][hand];
  const pool = naturalsBetween(low, high, clef);
  const time: [number, number] = floor === 1 ? (random() < 0.8 ? [4, 4] : [3, 4]) : random() < 0.6 ? [4, 4] : [3, 4];
  // Home: C, or on the higher floors sometimes A (a minor key).
  const minor = floor >= 2 && random() < 0.35;
  const homes = pool.map((n, i) => ({ n, i })).filter(({ n }) => n.pitch.step === (minor ? 'A' : 'C'));
  const home = homes.length ? homes.reduce((a, b) => (Math.abs(b.i - pool.length / 2) < Math.abs(a.i - pool.length / 2) ? b : a)).i : 0;
  const rhythms = RHYTHMS[floor][time[0] === 3 ? '3/4' : '4/4'];
  const lengths = [...pick(rhythms.bars), ...pick(rhythms.last)];
  // Start somewhere in the middle of the notes, not always at home, so the spell goes somewhere.
  let at = Math.floor(pool.length / 4 + random() * (pool.length / 2));
  let same = 0;
  const notes: SpellNote[] = [];
  let beat = 0;
  lengths.forEach((length, k) => {
    const last = k === lengths.length - 1;
    if (k > 0) {
      if (last) at = home;
      else if (k === lengths.length - 2) at = Math.max(0, Math.min(pool.length - 1, home + pick([-1, 1, 2]))); // lead home by step or a third
      else {
        // Now and then the same note again (twice at most), otherwise a step or skip that stays on the stave.
        const moves = MOVES[floor].filter((m) => at + m >= 0 && at + m < pool.length);
        const move = same === 0 && random() < 0.15 ? 0 : pick(moves.length ? moves : [0]);
        same = move === 0 ? same + 1 : 0;
        at += move;
      }
    }
    notes.push({ beat, length, hand, note: pool[at]! });
    beat += length;
  });
  return { notes, time, minor };
}

/** A made-up passage for the Spire: a chord broken in quavers, passed from the left hand up through the right, then home. */
export function madeUpTwoHands(random: Random): { notes: SpellNote[]; time: [number, number]; minor: boolean } {
  // Each chord: the left hand's two notes, then the right hand's six.
  const chords = [
    'L:C3/8 L:G3/8 C4/8 E4/8 G4/8 C5/8 G4/8 E4/8',
    'L:F2/8 L:C3/8 F4/8 A4/8 C5/8 F5/8 C5/8 A4/8',
    'L:G2/8 L:D3/8 G4/8 B4/8 D5/8 G5/8 D5/8 B4/8',
    'L:A2/8 L:E3/8 A4/8 C5/8 E5/8 A5/8 E5/8 C5/8',
  ];
  const first = chords[Math.floor(random() * chords.length)]!;
  const home = 'L:C3/8 L:G3/8 C4/8 E4/8 G4/8 E4/8 C4/q';
  return { notes: phrase(`${first} | ${home}`, 'right'), time: [4, 4], minor: false };
}

/** A made-up tower spell on a floor, for a hand (floors 1 to 3) or both (the Spire). */
export function madeUpSpell(floor: Floor, hand: Hand, random: Random, taken: ReadonlySet<string> = new Set()): Spell {
  const made = floor.floor === 4 ? madeUpTwoHands(random) : madeUpOneHand(floor.floor, hand, random);
  const sig = made.notes.map((n) => `${n.beat}:${n.note.key}`).join(',');
  const id = `tower:${floor.floor}:${seedOf(sig).toString(36)}`;
  const tempo = floor.tempo;
  return {
    id,
    name: nameSpell({ notes: made.notes, tempo, minor: made.minor }, seedOf(id), taken),
    source: 'tower',
    credit: `${floor.name}, the Mage's Tower`,
    time: made.time,
    bars: 2,
    tempo,
    notes: made.notes,
    hands: floor.floor === 4 ? { kind: 'together' } : { kind: 'one' },
    floor: floor.floor,
  };
}

/**
 * The spell the tower offers next: every third new spell is a classic from an open floor not yet begun
 * (the lowest floor first), otherwise one made up on the highest open floor. Made-up spells take the hands
 * in turn: right, then left.
 */
export function nextTowerSpell(player: Pick<Player, 'spells'>, random: Random): Spell {
  const floor = towerFloor(player);
  const begun = (player.spells ?? []).filter((s) => s.spell.source !== 'piece');
  const taken = new Set((player.spells ?? []).map((s) => s.spell.name));
  if (begun.length % 3 === 2) {
    const classic = CLASSICS.filter((c) => c.floor <= floor.floor && !begun.some((s) => s.spell.id === `classic:${c.id}`)).sort((a, b) => a.floor - b.floor)[0];
    if (classic) return classicSpell(classic);
  }
  const madeUp = begun.filter((s) => s.spell.source === 'tower').length;
  return madeUpSpell(floor, madeUp % 2 === 0 ? 'right' : 'left', random, taken);
}
