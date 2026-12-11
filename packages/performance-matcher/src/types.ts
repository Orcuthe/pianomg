import type { Hand, NoteEvent } from '@pianomg/score-model';

/**
 * A note the learner played, from any input: a MIDI keyboard, the computer keyboard,
 * the screen or a microphone. `@pianomg/midi-input` note events fit this shape as they are.
 */
export interface HeardNote {
  /** MIDI note number. Middle C is 60. */
  midi: number;
  /** When it was played, in seconds on the page clock (`performance.now() / 1000`), already corrected for the input's delay. */
  time: number;
  /** Note-offs are ignored; leave out for a note-on. */
  type?: 'on' | 'off';
  velocity?: number;
  /** How sure the input is, 0 to 1. Default 1. A microphone gives lower values for unclear notes. */
  confidence?: number;
  /** Where it came from, such as "midi" or "mic". Used to pick extra timing allowance. */
  source?: string;
}

/** One moment in the music where the learner must play: a single note or a chord. */
export interface Step {
  index: number;
  /** Start, in quarter-note beats. */
  beat: number;
  measureIndex: number;
  notes: NoteEvent[];
  /** The keys to press, low to high, without repeats. */
  keys: number[];
}

export interface StepOptions {
  /** The hands the learner plays. Default both. */
  hands?: readonly Hand[];
  /** Only bars `from` to `to` (0-based, inclusive). */
  bars?: readonly [number, number] | null;
}

export type Grade = 'perfect' | 'good' | 'early' | 'late' | 'missed' | 'wrong';

/** What happened to one expected note, or to one played note that wasn't expected (`wrong`). */
export interface NoteResult {
  grade: Grade;
  midi: number;
  measureIndex: number;
  /** The score note, except for wrong notes. */
  noteId?: string;
  /** How early (negative) or late (positive) it was, in seconds. Missing for missed and wrong notes. */
  offset?: number;
  /** Where it was expected, or for wrong notes where it was played, in beats. */
  beat: number;
  /**
   * For a wrong note: it was the right key, just too early or too late to count. It costs nothing
   * itself; the note it was meant for counts as missed if it isn't played in time.
   */
  rightKey?: 'early' | 'late';
  /**
   * How long a right note was held, for notes whose length is judged (see `FlowOptions.holds`): from the beat it was
   * played to the beat it was let go (null while still held), and, once settled, whether that was long enough:
   * `full`, or `cut` (let go very early, before 40% of its length). Held with the sustain pedal counts as held.
   */
  hold?: { from: number; to: number | null; verdict?: HoldVerdict };
  /**
   * Not heard itself, but counted with its chord: a middle note of a chord whose top and bottom notes were heard by
   * the microphone (see `FlowOptions.chordsByOuterNotes`). Its grade is theirs.
   */
  withChord?: boolean;
}

/**
 * How long a note was held: long enough, or cut off very early. Deliberately forgiving (agreed 10 December 2026):
 * right notes matter far more than exact lengths, and a length far wrong would sound wrong to the pupil anyway.
 */
export type HoldVerdict = 'full' | 'cut';
