import type { Hand, Score, Section } from '@pianomg/score-model';

/**
 * How a piece is put together, for teaching it: chunks (the sections, about four bars, for learning the notes)
 * grouped into phrases (about eight bars, for putting it together and up to speed), and which chunks are like an
 * earlier one, so the second is learnt by spotting the difference.
 */

export interface Phrase {
  index: number;
  /** First and last bar (0-based, played order, inclusive). */
  from: number;
  to: number;
  /** The sections (chunks) in it, by index. */
  sections: number[];
  /** When every chunk in it repeats an earlier phrase's, that phrase: it is the same music, learnt once. */
  repeatOf?: number;
}

/** A chunk that is like an earlier one: same length, at least half its notes the same, but not identical. */
export interface Likeness {
  /** The earlier section it's like. */
  of: number;
  /** Hands whose notes are exactly the same as there. */
  sameHands: Hand[];
  /** Its bars (0-based, played order) that differ. */
  differ: number[];
  /** How much is the same, 0 to 1. */
  share: number;
}

/** Bars in a phrase, at most. */
export const PHRASE_BARS = 8;
/** How much must be the same for two chunks to count as alike. */
const ALIKE = 0.5;

/** Group sections into phrases of up to eight bars, starting afresh at marks, double bars and returns. */
export function findPhrases(score: Score, sections: readonly Section[]): Phrase[] {
  const phrases: Phrase[] = [];
  const startsPhrase = new Map<number, number>(); // section index -> phrase index it starts
  for (const sec of sections) {
    const here = phrases.at(-1);
    const bars = sec.to - sec.from + 1;
    const m = score.measures[sec.from];
    const before = score.measures[sec.from - 1];
    const fresh =
      !here ||
      here.to - here.from + 1 + bars > PHRASE_BARS ||
      !!m?.mark ||
      !!before?.sectionEnd ||
      (sec.repeatOf !== undefined && startsPhrase.has(sec.repeatOf));
    if (fresh) {
      startsPhrase.set(sec.index, phrases.length);
      phrases.push({ index: phrases.length, from: sec.from, to: sec.to, sections: [sec.index] });
    } else {
      here.to = sec.to;
      here.sections.push(sec.index);
    }
  }
  // A phrase made entirely of repeats of one earlier phrase's chunks, in order, is that phrase again.
  for (const p of phrases) {
    const of = p.sections.map((i) => sections[i]?.repeatOf);
    if (of.some((x) => x === undefined)) continue;
    const earlier = phrases.find((q) => q.index < p.index && q.sections.length === of.length && q.sections.every((s, i) => s === of[i]));
    if (earlier) p.repeatOf = earlier.index;
  }
  return phrases;
}

/** Notes of some bars as "hand key @ beat-from-start", for comparing chunks. */
function notesOf(score: Score, from: number, to: number) {
  const start = score.measures[from]?.start ?? 0;
  return score.notes
    .filter((n) => !n.grace && n.measureIndex >= from && n.measureIndex <= to)
    .map((n) => ({ key: `${n.hand}${n.pitch.midi}@${Math.round((n.start - start) * 48)}:${Math.round(n.duration * 48)}`, hand: n.hand, bar: n.measureIndex - from }));
}

/** How alike chunk `b` is to an earlier chunk `a`, or null if not alike (or identical: that's a repeat). */
export function likeness(score: Score, a: Section, b: Section): Likeness | null {
  const length = a.to - a.from + 1;
  if (b.to - b.from + 1 !== length) return null;
  const na = notesOf(score, a.from, a.to);
  const nb = notesOf(score, b.from, b.to);
  if (!na.length || !nb.length) return null;
  const pool = new Map<string, number>();
  for (const n of na) pool.set(n.key, (pool.get(n.key) ?? 0) + 1);
  let same = 0;
  const differBars = new Set<number>();
  for (const n of nb) {
    const left = pool.get(n.key) ?? 0;
    if (left > 0) {
      same++;
      pool.set(n.key, left - 1);
    } else differBars.add(n.bar);
  }
  // Notes in `a` with no match in `b` also make their bar differ.
  for (const n of na) if ((pool.get(n.key) ?? 0) > 0) differBars.add(n.bar);
  const share = same / Math.max(na.length, nb.length);
  if (share < ALIKE || (share === 1 && na.length === nb.length)) return null;
  const hands: Hand[] = ['right', 'left'];
  const sameHands = hands.filter((h) => {
    const x = na.filter((n) => n.hand === h).map((n) => n.key).sort().join();
    const y = nb.filter((n) => n.hand === h).map((n) => n.key).sort().join();
    return x.length > 0 && x === y;
  });
  return { of: a.index, sameHands, differ: [...differBars].sort((p, q) => p - q).map((i) => b.from + i), share: Math.round(share * 100) / 100 };
}

/** For each chunk to learn, the earlier chunk it's most like, if any. */
export function findLikenesses(score: Score, sections: readonly Section[]): Map<number, Likeness> {
  const out = new Map<number, Likeness>();
  const learn = sections.filter((s) => s.repeatOf === undefined);
  learn.forEach((b, i) => {
    let best: Likeness | null = null;
    for (const a of learn.slice(0, i)) {
      const l = likeness(score, a, b);
      if (l && (!best || l.share > best.share)) best = l;
    }
    if (best) out.set(b.index, best);
  });
  return out;
}
