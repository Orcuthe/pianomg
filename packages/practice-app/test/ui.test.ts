import { describe, expect, it } from 'vitest';
import { esc, noteName, timeAgo } from '../src/ui.js';

describe('ui helpers', () => {
  it('names notes as a learner reads them', () => {
    expect([60, 61, 63, 66, 70, 71, 72].map(noteName)).toEqual(['C', 'C♯', 'E♭', 'F♯', 'B♭', 'B', 'C']);
  });
  it('says how long ago', () => {
    const now = Date.UTC(2026, 11, 2, 12);
    expect(timeAgo(now - 20_000, now)).toBe('just now');
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(timeAgo(now - 3 * 3600_000, now)).toBe('3 hours ago');
    expect(timeAgo(now - 30 * 3600_000, now)).toBe('yesterday');
    expect(timeAgo(now - 4 * 86400_000, now)).toBe('4 days ago');
  });
  it('escapes text for HTML', () => {
    expect(esc(`<b>"Tom's"</b>`)).toBe('&lt;b&gt;&quot;Tom&#39;s&quot;&lt;/b&gt;');
  });
});
