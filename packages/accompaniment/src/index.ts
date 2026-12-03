/**
 * @pianomg/accompaniment: backing tracks for piano practice. Finds a chord for each bar of a score,
 * turns it into a gentle bass, chords and drums groove for the time signature, and plays it in time
 * with `@pianomg/practice-player`, following its speed, loop and jumps.
 */
export { findChords, chordAt, chordName, type ChordSpan, type ChordQuality, type FindChordsOptions } from './chords.js';
export { makeGroove, patternFor, bassNote, chordNotes, type BackingEvent, type BackingPart, type BackingSound } from './groove.js';
export {
  Accompaniment,
  type AccompanimentOptions,
  type BackingInstrument,
  type BackingParts,
  type ScheduledBacking,
} from './track.js';
export { BackingSynth, type BackingSynthOptions } from './synth.js';
