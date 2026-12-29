import { drillNote } from '@pianomg/drill-engine';
import { mapPiece, type PieceMap } from '@pianomg/piece-diagnosis';
import { bpmAt, secondsAt, type NoteEvent, type Score } from '@pianomg/score-model';
import { nameSpell, seedOf, type HandPlan, type Spell, type SpellNote } from './spells.js';
import type { Hand } from './traversal.js';

/**
 * Spells from a pupil's own piece, for quests: the tower teaches the piece's tricky moment as a spell. The
 * app picks the passage from its map of the piece (the tricky spots, hardest first), keeping to what a spell
 * suits: a short passage, a few seconds at full speed. A longer tricky passage is left for another exercise.
 */

/** The most a spell holds: notes for the pupil, and seconds at full speed. */
export const SPELL_LIMITS = { notes: 16, seconds: 8 };

const playable = (n: NoteEvent) => !n.grace && !n.tap;

/** The notes in bars `from` to `to` (played order, inclusive). */
function notesIn(score: Score, from: number, to: number): NoteEvent[] {
  return score.notes.filter((n) => playable(n) && n.measureIndex >= from && n.measureIndex <= to);
}

/** Whether bars `from`..`to` make a spell: not too many notes, not too long, and something to play. */
export function fitsSpell(score: Score, from: number, to: number): boolean {
  const notes = notesIn(score, from, to);
  const start = score.measures[from]!.start;
  const end = score.measures[to]!.start + score.measures[to]!.duration;
  return notes.length >= 3 && notes.length <= SPELL_LIMITS.notes && secondsAt(score, end) - secondsAt(score, start) <= SPELL_LIMITS.seconds;
}

/**
 * The passage to learn as a spell: the hardest tricky spot that fits, trying its hardest bar, then that bar
 * with its neighbour (same time signature) when one bar has too little in it. Null when no tricky spot fits:
 * then the piece's tricky moments are longer than a spell, for another exercise.
 */
export function findSpellPassage(score: Score, map: PieceMap = mapPiece(score)): { from: number; to: number } | null {
  const sameTime = (a: number, b: number) => {
    const x = score.measures[a]?.timeSignature;
    const y = score.measures[b]?.timeSignature;
    return !!x && !!y && x.beats === y.beats && x.beatType === y.beatType;
  };
  for (const spot of map.tricky) {
    const peak = spot.peak.index;
    const tries: Array<[number, number]> = [[peak, peak]];
    if (peak + 1 < score.measures.length && sameTime(peak, peak + 1)) tries.push([peak, peak + 1]);
    if (peak > 0 && sameTime(peak - 1, peak)) tries.push([peak - 1, peak]);
    // A single bar with very little in it reads better with its neighbour: try the pair first then.
    if (notesIn(score, peak, peak).length < 5) tries.push(tries.shift()!);
    for (const [from, to] of tries) if (fitsSpell(score, from, to)) return { from, to };
  }
  return null;
}

/** One hand's notes in bars `from`..`to`, as pitches and timings from the first bar's start. */
function handShape(score: Score, from: number, to: number, hand: Hand): string {
  const start = score.measures[from]!.start;
  return notesIn(score, from, to)
    .filter((n) => n.hand === hand)
    .map((n) => `${(n.start - start).toFixed(3)}:${n.pitch.midi}:${n.duration.toFixed(3)}`)
    .join(',');
}

/**
 * Which hands to learn how, from the music: one hand alone; hands sharing one line (never playing at the same
 * moment) together from the start; a hand repeating what it played in earlier bars is familiar, so the app plays
 * it in the slow round while the new hand is learnt; otherwise each hand alone first, then together.
 */
export function handPlan(score: Score, from: number, to: number): HandPlan {
  const notes = notesIn(score, from, to);
  const hands = (['right', 'left'] as const).filter((h) => notes.some((n) => n.hand === h));
  if (hands.length < 2) return { kind: 'one' };
  const onsets = (h: Hand) => new Set(notes.filter((n) => n.hand === h).map((n) => n.start.toFixed(3)));
  const right = onsets('right');
  if (![...onsets('left')].some((t) => right.has(t))) return { kind: 'together' };
  const length = to - from;
  const familiar = hands.filter((h) => {
    const shape = handShape(score, from, to, h);
    for (let b = 0; b + length < from; b++) if (handShape(score, b, b + length, h) === shape) return true;
    return false;
  });
  if (familiar.length === 2) return { kind: 'together' };
  if (familiar.length === 1) return { kind: 'familiar', hand: familiar[0]! };
  return { kind: 'apart' };
}

/** A spell made from bars `from`..`to` of a piece, named from its title and its music. */
export function pieceSpell(
  score: Score,
  piece: { id: string; title: string },
  from: number,
  to: number,
  taken: ReadonlySet<string> = new Set(),
  map: PieceMap = mapPiece(score),
): Spell {
  const first = score.measures[from]!;
  const last = score.measures[to]!;
  const start = first.start;
  const end = last.start + last.duration;
  const twoStaves = score.parts.some((p) => p.staves >= 2);
  const notes: SpellNote[] = notesIn(score, from, to).map((n) => ({
    beat: n.start - start,
    length: Math.min(n.duration, end - n.start),
    hand: n.hand,
    // On the stave it's written on: a left hand crossing over sits on the top stave.
    note: drillNote(n.pitch, n.clef ?? (twoStaves ? (n.staff === 1 ? 'treble' : 'bass') : n.hand === 'left' ? 'bass' : 'treble')),
  }));
  const id = `piece:${piece.id}:${from}-${to}`;
  const tempo = Math.round(bpmAt(score, start));
  const bars = from === to ? `bar ${first.number}` : `bars ${first.number}–${last.number}`;
  return {
    id,
    name: nameSpell({ notes, tempo, title: piece.title, minor: map.key.name.endsWith('minor') }, seedOf(id), taken),
    source: 'piece',
    credit: `${piece.title}, ${bars}`,
    time: [first.timeSignature.beats, first.timeSignature.beatType],
    bars: to - from + 1,
    tempo,
    notes,
    hands: handPlan(score, from, to),
  };
}

/** The spell a piece offers, if a tricky spot of it fits one. */
export function spellFromPiece(score: Score, piece: { id: string; title: string }, taken: ReadonlySet<string> = new Set()): Spell | null {
  const map = mapPiece(score);
  const passage = findSpellPassage(score, map);
  return passage ? pieceSpell(score, piece, passage.from, passage.to, taken, map) : null;
}
