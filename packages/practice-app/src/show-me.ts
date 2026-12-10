import type { Score, Section } from '@pianomg/score-model';

/**
 * "I've already started" (was Show me what you can do): one Play Along of the whole piece, both hands, at 80%, when a pupil says they've
 * already worked on it. It measures, it doesn't teach: no marks or words while playing. Each section's
 * score sets where Carry on starts it.
 *
 * For now the music waits for the pupil (as in Learn the Notes), so a pupil who drifts off the beat isn't
 * marked wrong for every note after. How long each bar took is timed instead: right notes with long pauses
 * are "nearly there", not secured.
 */
export const SHOW_ME_SPEED = 0.8;

/** "Have you started learning this?" */
export type Started = 'no' | 'bit' | 'most';

/** Where the trail starts a section after Show me. */
export type StartLevel = 'secured' | 'together' | 'beginning';

/** What Show me found: each section's score, or null if it wasn't reached. Sections by index; repeats left out. */
export interface ShowMeResult {
  at: number;
  speed: number;
  sections: Array<{ index: number; score: number | null }>;
}

/** "Great!" or better: secured. */
export const SECURED = 90;
/** From here, the notes are known: straight to playing in time. */
export const TOGETHER = 70;

export function startLevel(score: number | null): StartLevel {
  if (score === null) return 'beginning';
  if (score >= SECURED) return 'secured';
  if (score >= TOGETHER) return 'together';
  return 'beginning';
}

/**
 * Each section's score from a Show me run: the bars it reached (0-based, up to `reachedTo`), averaged over them.
 * A section counts once three quarters of its bars were reached (so stopping in its last bar still counts); the
 * rest are "not reached", never failed. A repeat of an earlier section is the same music, so its passes are
 * credited together with that section.
 */
export function showMeScores(
  bars: ReadonlyArray<{ measureIndex: number; score: number }>,
  sections: readonly Section[],
  reachedTo: number,
): ShowMeResult['sections'] {
  const passes = new Map<number, number[]>();
  for (const section of sections) {
    const owner = section.repeatOf !== undefined && sections[section.repeatOf] ? section.repeatOf : section.index;
    if (!passes.has(owner)) passes.set(owner, []);
    const length = section.to - section.from + 1;
    const reached = Math.min(section.to, reachedTo) - section.from + 1;
    if (reached < Math.ceil(length * 0.75)) continue;
    const mine = bars.filter((b) => b.measureIndex >= section.from && b.measureIndex <= Math.min(section.to, reachedTo));
    if (!mine.length) continue;
    passes.get(owner)!.push(mine.reduce((s, b) => s + b.score, 0) / mine.length);
  }
  return [...passes.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, scores]) => {
      if (!scores.length) return { index, score: null };
      const score = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      return { index, score };
    });
}

/** Each section's start level, by section index. */
export function startLevels(result: ShowMeResult | undefined): Map<number, StartLevel> | null {
  if (!result) return null;
  return new Map(result.sections.map((s) => [s.index, startLevel(s.score)]));
}

/** What the report says for a section after Show me. */
export const LEVEL_WORDS: Record<StartLevel, string> = {
  secured: 'You can play this: next, up to full speed',
  together: 'Nearly there: next, playing it in time',
  beginning: 'We’ll learn this one step by step',
};
