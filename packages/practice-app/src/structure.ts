import type { Hand, Score, Section } from '@pianomg/score-model';
import { findLikenesses, findPhrases, handPart, mapPiece, tieSafeStart, type HandPart, type Likeness, type Phrase } from '@pianomg/piece-diagnosis';

/** What the trail needs to know about how a piece is put together, worked out once per score and sections. */
export interface PieceStructure {
  phrases: Phrase[];
  likenesses: Map<number, Likeness>;
  /** Tricky spots, each with the bar a loop should start on so it never cuts a held note. */
  tricky: Array<{ from: number; to: number; start: number }>;
  /** What a hand has to play in some bars: nothing, a simple part, or a real one. */
  part: (hand: Hand, from: number, to: number) => HandPart;
  /** Bars with a rhythm worth tapping first: a note off the beat, or a dotted one. */
  rhythmic: Set<number>;
}

/** Bars where some note starts off the beat or is dotted: plain crotchets and minims aren't worth tapping first. */
export function rhythmicBars(score: Score): Set<number> {
  const out = new Set<number>();
  const off = (x: number) => Math.abs(x - Math.round(x)) > 1e-6;
  for (const n of score.notes) {
    if (n.grace) continue;
    const dotted = [0.75, 1.5, 3].some((d) => Math.abs(n.duration - d) < 1e-6);
    if (off(n.beatInMeasure) || dotted) out.add(n.measureIndex);
  }
  return out;
}

const cache = new WeakMap<Score, { sections: readonly Section[]; structure: PieceStructure }>();

export function pieceStructure(score: Score, sections: readonly Section[]): PieceStructure {
  const hit = cache.get(score);
  if (hit && hit.sections === sections) return hit.structure;
  const map = mapPiece(score);
  const structure: PieceStructure = {
    phrases: findPhrases(score, sections),
    likenesses: findLikenesses(score, sections),
    tricky: map.tricky
      .map((t) => ({ from: t.from, to: t.to, start: Math.min(t.from, tieSafeStart(score, t.from).bar) }))
      .sort((a, b) => a.from - b.from),
    rhythmic: rhythmicBars(score),
    part: (hand, from, to) => handPart(map, hand, from, to),
  };
  cache.set(score, { sections, structure });
  return structure;
}

/**
 * The bars Copy me works through: each chunk to learn, but for a chunk like an earlier one only the bars that
 * differ. Repeats are left out (they're learnt with the first time). In the same order as the learnable sections.
 */
export function copyMeSections(score: Score, sections: readonly Section[]): Array<{ from: number; to: number }> {
  const learnable = sections.filter((s) => s.repeatOf === undefined);
  if (!learnable.length) return [{ from: 0, to: score.measures.length - 1 }];
  const { likenesses } = pieceStructure(score, sections);
  return learnable.map((s) => {
    const like = likenesses.get(s.index);
    return like?.differ.length ? { from: Math.min(...like.differ), to: Math.max(...like.differ) } : { from: s.from, to: s.to };
  });
}

/** Bars (0-based) where these hands have nothing to play: Copy me leaves them out. */
export function silentBars(score: Score, hands: readonly Hand[]): number[] {
  const playing = new Set(score.notes.filter((n) => !n.grace && hands.includes(n.hand)).map((n) => n.measureIndex));
  return score.measures.map((m) => m.index).filter((i) => !playing.has(i));
}
