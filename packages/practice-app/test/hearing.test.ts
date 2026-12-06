import { describe, expect, it } from 'vitest';
import { HearingGuard, LEARN_NOTES, PLAY_IN_TIME, cantHear } from '../src/hearing.js';

describe('noticing when nothing is heard', () => {
  it('Play in time: quiet after 6 s with notes going by unplayed, then stop at 15 s', () => {
    const g = new HearingGuard(PLAY_IN_TIME);
    g.arm(0);
    expect(g.check(7)).toBe('fine'); // no notes due yet (a rest, a slow start)
    g.missed();
    g.missed();
    g.missed();
    expect(g.check(5)).toBe('fine');
    expect(g.check(6)).toBe('quiet');
    expect(g.check(15)).toBe('stop');
  });

  it('any note heard, even a wrong one, resets it', () => {
    const g = new HearingGuard(PLAY_IN_TIME);
    g.arm(0);
    for (let i = 0; i < 5; i++) g.missed();
    g.heard(10);
    expect(g.check(12)).toBe('fine');
    for (let i = 0; i < 3; i++) g.missed();
    expect(g.check(16)).toBe('quiet');
  });

  it('is quiet only while armed, and arming twice keeps the first time', () => {
    const g = new HearingGuard(PLAY_IN_TIME);
    g.missed();
    expect(g.check(100)).toBe('fine');
    g.arm(0);
    g.arm(5);
    for (let i = 0; i < 3; i++) g.missed();
    expect(g.check(6)).toBe('quiet');
    g.disarm();
    expect(g.check(60)).toBe('fine');
  });

  it('Learn the notes: says so after 12 s of waiting, never stops', () => {
    const g = new HearingGuard(LEARN_NOTES);
    g.arm(0);
    expect(g.check(11)).toBe('fine');
    expect(g.check(12)).toBe('quiet');
    expect(g.check(600)).toBe('quiet');
  });

  it('says what to check for each input', () => {
    expect(cantHear('piano').text).toMatch(/piano/);
    expect(cantHear('piano').check).toBe('Check the piano');
    expect(cantHear('mic').text).toMatch(/microphone/);
    expect(cantHear('piano', 'The piano is unplugged.').text).toContain('unplugged');
  });
});
