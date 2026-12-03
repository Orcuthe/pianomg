import type { Measure, Score } from '@pianomg/score-model';
import { chordAt, type ChordSpan } from './chords.js';

/** The three parts of a backing band. */
export type BackingPart = 'bass' | 'chords' | 'drums';
export type BackingSound = 'bass' | 'chord' | 'kick' | 'snare' | 'hat';

/** One sound in a backing track. Times are in quarter-note beats, like the score. */
export interface BackingEvent {
  beat: number;
  /** How long to hold, in beats. Drums are short whatever this says. */
  duration: number;
  part: BackingPart;
  sound: BackingSound;
  /** The notes to play: one for bass, three for a chord, none for drums. */
  midi: number[];
  /** Loudness from 0 to 1. */
  velocity: number;
}

interface Pattern {
  /** Bass hits: where in the bar (beats), and whether to play the chord's root or its fifth. */
  bass: Array<{ at: number; note: 'root' | 'fifth' }>;
  kick: number[];
  snare: number[];
  /** Hi-hat every this many beats. */
  hatStep: number;
}

const EPSILON = 1e-6;

/**
 * The groove for a time signature: a soft rock-ballad feel in 4/4, a waltz in 3/4, a march in 2/4
 * and a lilting two-in-a-bar in 6/8. Anything else gets the bass and a kick on beat 1.
 */
export function patternFor(beats: number, beatType: number): Pattern {
  const key = `${beats}/${beatType}`;
  switch (key) {
    case '4/4':
    case '2/2':
      return { bass: [{ at: 0, note: 'root' }, { at: 2, note: 'fifth' }], kick: [0, 2], snare: [1, 3], hatStep: 0.5 };
    case '3/4':
      return { bass: [{ at: 0, note: 'root' }, { at: 2, note: 'fifth' }], kick: [0], snare: [], hatStep: 1 };
    case '2/4':
      return { bass: [{ at: 0, note: 'root' }, { at: 1, note: 'fifth' }], kick: [0], snare: [1], hatStep: 0.5 };
    case '6/8':
      return { bass: [{ at: 0, note: 'root' }, { at: 1.5, note: 'fifth' }], kick: [0], snare: [1.5], hatStep: 0.5 };
    case '12/8':
      return { bass: [{ at: 0, note: 'root' }, { at: 3, note: 'fifth' }], kick: [0, 3], snare: [1.5, 4.5], hatStep: 0.5 };
    case '3/8':
      return { bass: [{ at: 0, note: 'root' }], kick: [0], snare: [], hatStep: 0.5 };
    default: {
      const step = 4 / beatType;
      return { bass: [{ at: 0, note: 'root' }], kick: [0], snare: [], hatStep: step };
    }
  }
}

/** Low bass register, A1 to G#2: below a beginner's left hand. */
export function bassNote(pc: number): number {
  return 33 + ((pc - 9 + 12) % 12);
}

/** A soft chord in close position between G3 and F#4. */
export function chordNotes(tones: readonly number[]): number[] {
  return tones.map((pc) => 55 + ((pc - 7 + 12) % 12)).sort((a, b) => a - b);
}

/**
 * Turn chords into a backing track for the whole piece: bass, chords and drums, bar by bar,
 * following each bar's time signature. A pickup bar is left empty, so the band comes in on bar 1.
 */
export function makeGroove(score: Score, chords: readonly ChordSpan[]): BackingEvent[] {
  const events: BackingEvent[] = [];
  for (const m of score.measures) {
    const full = (m.timeSignature.beats * 4) / m.timeSignature.beatType;
    if (m.implicit || m.duration < full - EPSILON) continue;
    const p = patternFor(m.timeSignature.beats, m.timeSignature.beatType);
    const end = m.start + m.duration;
    addBass(events, chords, m, p, end);
    addChords(events, chords, m, end);
    addDrums(events, m, p, end);
  }
  return events.sort((a, b) => a.beat - b.beat || order(a) - order(b));
}

function addBass(events: BackingEvent[], chords: readonly ChordSpan[], m: Measure, p: Pattern, end: number) {
  p.bass.forEach((hit, i) => {
    const beat = m.start + hit.at;
    if (beat >= end - EPSILON) return;
    const chord = chordAt(chords, beat);
    if (!chord) return;
    const next = p.bass[i + 1] ? m.start + p.bass[i + 1]!.at : end;
    // A new chord on this hit gets its root; otherwise the second hit walks to the fifth.
    const startsHere = Math.abs(chord.start - beat) < EPSILON;
    const root = bassNote(chord.root);
    let midi = root;
    if (hit.note === 'fifth' && !startsHere) midi = root + 7 <= 47 ? root + 7 : root - 5;
    events.push({ beat, duration: Math.max(0.25, (next - beat) * 0.9), part: 'bass', sound: 'bass', midi: [midi], velocity: i === 0 ? 0.8 : 0.65 });
  });
}

function addChords(events: BackingEvent[], chords: readonly ChordSpan[], m: Measure, end: number) {
  for (const c of chords) {
    if (c.start + c.duration <= m.start + EPSILON) continue;
    if (c.start >= end - EPSILON) break;
    const start = Math.max(c.start, m.start);
    const stop = Math.min(c.start + c.duration, end);
    events.push({ beat: start, duration: stop - start, part: 'chords', sound: 'chord', midi: chordNotes(c.tones), velocity: 0.5 });
  }
}

function addDrums(events: BackingEvent[], m: Measure, p: Pattern, end: number) {
  const push = (at: number, sound: 'kick' | 'snare' | 'hat', velocity: number) => {
    const beat = m.start + at;
    if (beat < end - EPSILON) events.push({ beat, duration: 0.25, part: 'drums', sound, midi: [], velocity });
  };
  for (const at of p.kick) push(at, 'kick', at === 0 ? 0.9 : 0.75);
  for (const at of p.snare) push(at, 'snare', 0.6);
  for (let at = 0, i = 0; at < m.duration - EPSILON; at += p.hatStep, i++) push(at, 'hat', i % 2 === 0 ? 0.45 : 0.28);
}

function order(e: BackingEvent): number {
  return ['bass', 'chord', 'kick', 'snare', 'hat'].indexOf(e.sound);
}
