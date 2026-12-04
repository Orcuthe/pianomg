import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MicJudge, pickOne } from '../src/micjudge.js';
import type { PlayedKey } from '../src/inputs.js';

const n = (midi: number, time: number, confidence = 0.99): PlayedKey => ({ type: 'on', midi, time, source: 'mic', confidence });

/** A judge on a pretend clock; `strikes` are [seconds after the note appeared, ...notes]. */
function scene() {
  let now = 10;
  const heard: number[] = [];
  const judge = new MicJudge((note) => heard.push(note.midi), () => now);
  return {
    heard,
    judge,
    /** Show a new note at the current time. */
    ask(midi: number) {
      judge.expect([midi]);
    },
    /** A strike `after` seconds after the last note appeared, reported now. */
    play(after: number, ...notes: Array<[number, number?]>) {
      vi.advanceTimersByTime(Math.max(0, (10 + after + 0.2 - now) * 1000));
      now = Math.max(now, 10 + after + 0.2);
      judge.strike(notes.map(([m, c]) => n(m, 10 + after, c)));
    },
    reset() {
      now = 10;
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('MicJudge, on moments from a real check-up', () => {
  it('ignores the previous note still ringing as a new note appears (A4 then G4)', () => {
    const s = scene();
    s.ask(69);
    s.play(0.4, [69]);
    s.reset();
    s.ask(67);
    s.play(0.05, [81], [53, 0.86], [74, 0.58]); // A5: A4 ringing on
    s.play(0.44, [67], [43]);
    expect(s.heard).toEqual([69, 67]);
  });

  it('drops a quiet stray when a sure note follows (B3, then C4 asked: B5 and F♯3, faint, then C4)', () => {
    const s = scene();
    s.ask(59);
    s.play(0.86, [59]);
    s.reset();
    s.ask(60);
    s.play(0.25, [83, 0.52]); // B3's overtone, ringing on
    s.play(0.49, [54, 0.68]);
    s.play(0.91, [60], [45, 0.8]);
    vi.runAllTimers();
    expect(s.heard).toEqual([59, 60]);
  });

  it('still passes on a quiet note when nothing surer follows (a soft G3)', () => {
    const s = scene();
    s.ask(55);
    s.play(0.5, [55, 0.62], [78, 0.51]);
    expect(s.heard).toEqual([]);
    vi.advanceTimersByTime(600);
    expect(s.heard).toEqual([55]);
  });

  it('doesn’t judge a late second report of the answer against the next note', () => {
    const s = scene();
    s.ask(50);
    s.play(0.67, [50, 0.9]); // the answer, reported as soon as it's heard
    s.ask(52); // so the game moves on at once…
    s.play(0.67 + 0.06, [50], [84], [69]); // …and the same strike's second look arrives just after
    expect(s.heard).toEqual([50]);
  });

  it('passes on two quiet notes in order when nothing surer follows', () => {
    const s = scene();
    s.ask(64);
    s.play(0.5, [65, 0.6]);
    s.play(0.7, [64, 0.7]);
    vi.runAllTimers();
    expect(s.heard).toEqual([65, 64]);
  });

  it('keeps a note played again on purpose when the same note is asked twice', () => {
    const s = scene();
    s.ask(60);
    s.play(0.4, [60]);
    s.reset();
    s.ask(60);
    s.play(0.2, [60]);
    expect(s.heard).toEqual([60, 60]);
  });
});

describe('pickOne', () => {
  it('chooses a note asked for, in any octave, or the nearest', () => {
    expect(pickOne([n(72, 0), n(60, 0)], [60]).midi).toBe(60);
    expect(pickOne([n(79, 0), n(65, 0)], [67]).midi).toBe(79);
    expect(pickOne([n(50, 0), n(65, 0)], [64]).midi).toBe(65);
    expect(pickOne([n(50, 0, 0.6), n(65, 0, 0.95)], []).midi).toBe(65);
  });

  it('counts a note heard only as its overtone an octave and a fifth up (B4 heard as F♯6)', () => {
    expect(pickOne([n(90, 0)], [71]).midi).toBe(90); // a lone note is passed as heard…
    expect(pickOne([n(90, 0), n(67, 0, 0.5)], [71]).midi).toBe(71); // …but among several, the overtone stands for B4
    expect(pickOne([n(60, 0, 0.79), n(69, 0, 0.76), n(84, 0, 0.71)], [50]).midi).toBe(50); // D3 heard as A4 and friends
  });

  it('with two ogres, doesn’t let a note’s overtone hit the other (C3 brings G4)', () => {
    expect(pickOne([n(67, 0), n(48, 0)], [67, 48]).midi).toBe(48);
  });
});
