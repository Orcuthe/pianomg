import type { Section } from '@pianomg/score-model';

export type Stars = 0 | 1 | 2 | 3;

/** The scores (0 to 100) that earn one, two and three stars. */
export const STAR_THRESHOLDS: readonly [number, number, number] = [60, 80, 95];

/** Stars out of three for a score from 0 to 100. */
export function starsFor(score: number, thresholds: readonly [number, number, number] = STAR_THRESHOLDS): Stars {
  return score >= thresholds[2] ? 3 : score >= thresholds[1] ? 2 : score >= thresholds[0] ? 1 : 0;
}

/** How one section went in a run. */
export interface SectionScore {
  section: Section;
  /** Average of the section's bar scores, 0 to 100. */
  score: number;
  stars: Stars;
}

export interface SectionScoreOptions {
  /**
   * The bars the run went through (0-based, inclusive), such as a loop. Only sections wholly inside
   * are scored, so playing half a section doesn't count for it. Default: the whole piece.
   */
  played?: readonly [number, number] | null;
  /** The most stars this run can earn, such as 2 for a slowed-down run. Default 3. */
  maxStars?: Stars;
  thresholds?: readonly [number, number, number];
}

/**
 * Score each section from a run's bar scores (a `Report`'s bars, or a saved copy of them). Bars
 * with nothing to play for the chosen hands have no score and are left out of the average; a
 * section with no scored bars, or only partly played, gets no score at all.
 */
export function scoreSections(
  bars: ReadonlyArray<{ measureIndex: number; score: number }>,
  sections: readonly Section[],
  options: SectionScoreOptions = {},
): SectionScore[] {
  const max = options.maxStars ?? 3;
  const played = options.played ?? null;
  const out: SectionScore[] = [];
  for (const section of sections) {
    if (played && (section.from < played[0] || section.to > played[1])) continue;
    const mine = bars.filter((b) => b.measureIndex >= section.from && b.measureIndex <= section.to);
    if (!mine.length) continue;
    const score = Math.round(mine.reduce((s, b) => s + b.score, 0) / mine.length);
    out.push({ section, score, stars: Math.min(max, starsFor(score, options.thresholds)) as Stars });
  }
  return out;
}
