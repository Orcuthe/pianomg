import type { Score, Section } from '@pianomg/score-model';
import { findLikenesses, findPhrases, mapPiece, tieSafeStart, type Likeness, type Phrase } from '@pianomg/piece-diagnosis';

/** What the trail needs to know about how a piece is put together, worked out once per score and sections. */
export interface PieceStructure {
  phrases: Phrase[];
  likenesses: Map<number, Likeness>;
  /** Tricky spots, each with the bar a loop should start on so it never cuts a held note. */
  tricky: Array<{ from: number; to: number; start: number }>;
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
