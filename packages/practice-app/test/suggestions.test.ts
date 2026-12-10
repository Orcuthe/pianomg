import { describe, expect, it } from 'vitest';
import type { PieceSummary } from '../src/library.js';
import { suggestionWords, suggestions } from '../src/suggestions.js';

const DAY = 24 * 60 * 60 * 1000;
const now = 100 * DAY;
const piece = (id: string, earned: number, total: number, daysAgo: number | null): PieceSummary =>
  ({
    piece: { id, title: id } as PieceSummary['piece'],
    sessions: daysAgo === null ? 0 : 3,
    ...(daysAgo === null ? {} : { lastPlayed: now - daysAgo * DAY, lastPractised: now - daysAgo * DAY, stars: { earned, total } }),
  }) as PieceSummary;

describe('coming back to pieces', () => {
  it('suggests the piece nearest to all its stars, once left a couple of days, and a learnt one to keep fresh', () => {
    const list = [piece('nearly', 8, 9, 3), piece('halfway', 4, 9, 10), piece('learnt', 9, 9, 12), piece('learnt-recently', 9, 9, 3)];
    const s = suggestions(list, now);
    expect(s.map((x) => [x.kind, x.summary.piece.id, x.toWin, x.days])).toEqual([
      ['stars', 'nearly', 1, 3],
      ['fresh', 'learnt', 0, 12],
    ]);
  });

  it("leaves out pieces played in the last couple of days, and pieces never played", () => {
    expect(suggestions([piece('today', 3, 9, 0), piece('yesterday', 3, 9, 1), piece('new', 0, 0, null)], now)).toEqual([]);
  });

  it('only suggests keeping a piece fresh after a week', () => {
    expect(suggestions([piece('learnt', 9, 9, 6)], now)).toEqual([]);
    expect(suggestions([piece('learnt', 9, 9, 7)], now).map((x) => x.kind)).toEqual(['fresh']);
  });

  it('says it in words', () => {
    const [stars, fresh] = suggestions([piece('a', 6, 9, 4), piece('b', 9, 9, 15)], now);
    expect(suggestionWords(stars!)).toEqual({ title: '3 stars to win', detail: 'last played 4 days ago' });
    expect(suggestionWords(fresh!)).toEqual({ title: 'Keep it fresh', detail: 'all its stars · last played 2 weeks ago' });
  });
});
