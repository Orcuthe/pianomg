import { parseMidi, type MidiOptions } from './midi.js';
import { decodeText, parseMxl } from './mxl.js';
import { parseMusicXml } from './musicxml.js';
import type { Hand, NoteEvent, Score } from './types.js';

export * from './types.js';
export { parseMusicXml, handWord, DYNAMIC_VELOCITY } from './musicxml.js';
export { parseMxl, extractMxl } from './mxl.js';
export { parseMidi, DEFAULT_SPLIT_POINT, type MidiOptions } from './midi.js';
export { pitchFromMidi, pitchFromSpelling } from './pitch.js';
export { secondsAt, beatAt, bpmAt, DEFAULT_BPM, HOLD_STRETCH } from './tempo.js';
export { ScoreParseError } from './xml.js';
export { findSections, sectionOf, type Section, type SectionOptions } from './sections.js';
export { playOrder, type BarNav } from './repeats.js';

export type ScoreFormat = 'musicxml' | 'mxl' | 'midi';

export interface LoadOptions extends MidiOptions {
  /** Force a format instead of detecting it from the content. */
  format?: ScoreFormat;
}

/** Work out the file format from its first bytes. */
export function detectFormat(input: Uint8Array | string): ScoreFormat {
  if (typeof input === 'string') return 'musicxml';
  if (input[0] === 0x50 && input[1] === 0x4b) return 'mxl'; // "PK" zip header
  if (input[0] === 0x4d && input[1] === 0x54 && input[2] === 0x68 && input[3] === 0x64) return 'midi'; // "MThd"
  return 'musicxml';
}

/**
 * Load a score from a .musicxml/.xml file, a compressed .mxl file or a .mid file.
 * Pass the file's bytes (or MusicXML text); the format is detected automatically.
 */
export function loadScore(input: Uint8Array | ArrayBuffer | string, options: LoadOptions = {}): Score {
  const data = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  const format = options.format ?? detectFormat(data);
  if (format === 'midi') return parseMidi(asBytes(data), options);
  if (format === 'mxl') return parseMxl(asBytes(data));
  return parseMusicXml(typeof data === 'string' ? data : decodeText(data));
}

function asBytes(data: Uint8Array | string): Uint8Array {
  return typeof data === 'string' ? new TextEncoder().encode(data) : data;
}

/** Notes for one hand, for practising hands separately. */
export function notesForHand(score: Score, hand: Hand): NoteEvent[] {
  return score.notes.filter((n) => n.hand === hand);
}

/** Notes that start inside a range of bars (0-based, inclusive), for an A–B loop. */
export function notesInBars(score: Score, fromIndex: number, toIndex: number): NoteEvent[] {
  return score.notes.filter((n) => n.measureIndex >= fromIndex && n.measureIndex <= toIndex);
}

/** Notes sounding at a beat: started at or before it and not yet finished. */
export function notesSoundingAt(score: Score, beat: number): NoteEvent[] {
  return score.notes.filter((n) => n.start <= beat && n.start + n.duration > beat);
}
