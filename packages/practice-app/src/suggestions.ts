import type { PieceSummary } from './library.js';

const DAY = 24 * 60 * 60 * 1000;
/** A piece with stars still to win is suggested once it's been left this long. */
export const STARS_AFTER_DAYS = 2;
/** A piece with all its stars is suggested to keep it fresh once it's been left this long. */
export const FRESH_AFTER_DAYS = 7;

/** A piece to come back to, on Your pieces: stars still to win, or a learnt piece to keep fresh. */
export interface Suggestion {
  kind: 'stars' | 'fresh';
  summary: PieceSummary;
  /** Stars still to win (for `stars`). */
  toWin: number;
  /** Whole days since it was last played. */
  days: number;
}

/**
 * Up to two pieces to come back to: one with stars still to win (played, then left for a couple of days; the one
 * nearest to all its stars first, so it feels within reach), and one learnt piece to keep fresh (all its stars, left
 * a week or more; the one left longest). A piece played in the last couple of days is in hand already: not suggested.
 */
export function suggestions(pieces: readonly PieceSummary[], now = Date.now()): Suggestion[] {
  const days = (p: PieceSummary) => Math.floor((now - (p.lastPlayed ?? now)) / DAY);
  const played = pieces.filter((p) => p.stars && p.stars.total > 0 && p.lastPlayed !== undefined);
  const out: Suggestion[] = [];
  const toWin = played
    .filter((p) => p.stars!.earned < p.stars!.total && days(p) >= STARS_AFTER_DAYS)
    .sort((a, b) => b.stars!.earned / b.stars!.total - a.stars!.earned / a.stars!.total || days(b) - days(a))[0];
  if (toWin) out.push({ kind: 'stars', summary: toWin, toWin: toWin.stars!.total - toWin.stars!.earned, days: days(toWin) });
  const fresh = played.filter((p) => p.stars!.earned === p.stars!.total && days(p) >= FRESH_AFTER_DAYS).sort((a, b) => days(b) - days(a))[0];
  if (fresh) out.push({ kind: 'fresh', summary: fresh, toWin: 0, days: days(fresh) });
  return out;
}

/** "3 stars to win · last played 4 days ago", or "All its stars · last played 2 weeks ago". */
export function suggestionWords(s: Suggestion): { title: string; detail: string } {
  const ago = s.days >= 14 ? `${Math.floor(s.days / 7)} weeks ago` : `${s.days} days ago`;
  return s.kind === 'stars'
    ? { title: `${s.toWin} ${s.toWin === 1 ? 'star' : 'stars'} to win`, detail: `last played ${ago}` }
    : { title: 'Keep it fresh', detail: `all its stars · last played ${ago}` };
}
