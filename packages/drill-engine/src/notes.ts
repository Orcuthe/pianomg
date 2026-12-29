import { pitchFromMidi, pitchFromSpelling, type Pitch, type Step } from '@pianomg/score-model';

export type Clef = 'treble' | 'bass';

/**
 * A note as it is written: a spelled pitch on a particular stave. Middle C on the treble stave
 * and middle C on the bass stave are different notes to read, so they are kept apart.
 */
export interface DrillNote {
  pitch: Pitch;
  clef: Clef;
  /** Stable name used for records and lesson decks, such as "treble:C4" or "bass:F#3". */
  key: string;
}

const STEPS: readonly Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const STEP_INDEX: Record<Step, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

/** Middle C. Notes from here up default to the treble stave. */
export const MIDDLE_C = 60;

export class NoteNameError extends Error {}

/** A note on a stave, from its pitch. Without a clef, middle C and above go on the treble stave. */
export function drillNote(pitch: Pitch, clef?: Clef): DrillNote {
  const c = clef ?? (pitch.midi >= MIDDLE_C ? 'treble' : 'bass');
  return { pitch, clef: c, key: `${c}:${pitch.name}` };
}

/**
 * Read a note name: "G4", "F#3", "Bb2", optionally with a stave first, "bass:C4".
 * Octave numbers are scientific: middle C is C4.
 */
export function parseNote(text: string): DrillNote {
  const trimmed = text.trim();
  const match = /^(?:(treble|bass):)?([A-Ga-g])(#{1,2}|b{1,2}|♯|♭)?(-?\d)$/.exec(trimmed);
  if (!match) throw new NoteNameError(`"${text}" isn't a note name. Use a letter and octave, such as G4, F#3 or bass:C4.`);
  const [, clef, letter, acc, octave] = match;
  const alter = !acc ? 0 : acc === '♯' ? 1 : acc === '♭' ? -1 : acc.startsWith('#') ? acc.length : -acc.length;
  return drillNote(pitchFromSpelling(letter!.toUpperCase() as Step, alter, Number(octave)), clef as Clef | undefined);
}

/** Notes from names, such as `notes('bass:F3', 'treble:C4', 'G4')`. */
export function notes(...names: string[]): DrillNote[] {
  return names.map(parseNote);
}

/** Position on the grand stave in diatonic steps (lines and spaces). C4 is 28; each line or space is 1. */
export function staffPosition(pitch: Pick<Pitch, 'step' | 'octave'>): number {
  return pitch.octave * 7 + STEP_INDEX[pitch.step];
}

/** The natural note `steps` lines-and-spaces above (or below, if negative) `pitch`. */
export function stepFrom(pitch: Pick<Pitch, 'step' | 'octave'>, steps: number): Pitch {
  const position = staffPosition(pitch) + steps;
  const octave = Math.floor(position / 7);
  return pitchFromSpelling(STEPS[position - octave * 7]!, 0, octave);
}

/**
 * Every natural (white-key) note from `low` to `high`, on one stave if `clef` is given,
 * otherwise each on its usual stave.
 */
export function naturalsBetween(low: string, high: string, clef?: Clef): DrillNote[] {
  const from = parseNote(low).pitch;
  const to = parseNote(high).pitch;
  const out: DrillNote[] = [];
  for (let p = staffPosition(from); p <= staffPosition(to); p++) out.push(drillNote(stepFrom(from, p - staffPosition(from)), clef));
  return out;
}

// ---- Key signatures ----

/**
 * A key signature as a count of fifths: 1 to 7 sharps (G, D, A, E, B, F♯, C♯ major), 0 for none,
 * -1 to -7 flats (F, B♭, E♭, A♭, D♭, G♭, C♭ major).
 */
export type KeyFifths = number;

const SHARP_ORDER: readonly Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: readonly Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
const MAJOR_KEYS: Record<number, string> = { [-7]: 'C♭', [-6]: 'G♭', [-5]: 'D♭', [-4]: 'A♭', [-3]: 'E♭', [-2]: 'B♭', [-1]: 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F♯', 7: 'C♯' };

/** The sharp (+1) or flat (-1) the key signature puts on this letter, or 0. */
export function keyAlter(fifths: KeyFifths, step: Step): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.slice(0, -fifths).includes(step) ? -1 : 0;
  return 0;
}

/** The major key with this signature, such as "G major" or "B♭ major". */
export const majorKeyName = (fifths: KeyFifths): string => `${MAJOR_KEYS[fifths] ?? 'C'} major`;

/** The key as VexFlow writes it on a stave, such as "G" or "Bb". */
export const vexKeySpec = (fifths: KeyFifths): string => (MAJOR_KEYS[fifths] ?? 'C').replace('♭', 'b').replace('♯', '#');

/**
 * A note as read in a key: a plain letter takes the key's sharp or flat (F is F♯ in G major); a note
 * already written with an accidental keeps it.
 */
export function inKey(note: DrillNote, fifths: KeyFifths): DrillNote {
  if (!fifths || note.pitch.alter !== 0) return note;
  const alter = keyAlter(fifths, note.pitch.step);
  return alter ? drillNote(pitchFromSpelling(note.pitch.step, alter, note.pitch.octave), note.clef) : note;
}

/** A set of notes as read in a key, without repeats. */
export function poolInKey(pool: readonly DrillNote[], fifths: KeyFifths): DrillNote[] {
  if (!fifths) return [...pool];
  return [...new Map(pool.map((n) => inKey(n, fifths)).map((n) => [n.key, n])).values()];
}

/**
 * Ready-made note sets, easiest first. The game layer gives them their names (metals, regions);
 * here they are just the notes.
 */
export const NOTE_SETS = {
  /** The three landmarks: bass F, middle C on both staves, treble G. */
  landmarks: () => notes('bass:F3', 'bass:C4', 'treble:C4', 'treble:G4'),
  /** The landmarks and the notes either side of them. */
  landmarksAndNeighbours: () =>
    notes('bass:E3', 'bass:F3', 'bass:G3', 'bass:B3', 'bass:C4', 'treble:C4', 'treble:D4', 'treble:F4', 'treble:G4', 'treble:A4'),
  /** The middle of the keyboard: C3 to G4 across both staves. */
  middle: () => [...naturalsBetween('C3', 'C4', 'bass'), ...naturalsBetween('C4', 'G4', 'treble')],
  /** The whole treble stave and a little above: C4 to A5. */
  treble: () => naturalsBetween('C4', 'A5', 'treble'),
  /** The whole bass stave: F2 to C4. */
  bass: () => naturalsBetween('F2', 'C4', 'bass'),
  /** Both staves, lowest ledger line to highest: C2 to C6. */
  grandStaff: () => [...naturalsBetween('C2', 'C4', 'bass'), ...naturalsBetween('C4', 'C6', 'treble')],
} as const;

export type NoteSetName = keyof typeof NOTE_SETS;

/** How a played key compares with the note that was asked for. */
export interface Distance {
  /** Keys apart, played minus asked. */
  semitones: number;
  /**
   * Lines-and-spaces apart on the stave, played minus asked. A black key is counted from
   * whichever spelling is nearer. "Played E for G" is -2: a third too low. 0 with some semitones
   * means the right line or space with the wrong sharp or flat, such as F# or Gb for G.
   */
  steps: number;
  /** The right letter in the wrong octave. */
  wrongOctave: boolean;
}

export function distance(asked: Pitch, playedMidi: number): Distance {
  const semitones = playedMidi - asked.midi;
  const target = staffPosition(asked);
  const spellings = [pitchFromMidi(playedMidi, 1), pitchFromMidi(playedMidi, -1)];
  const steps = spellings
    .map((p) => staffPosition(p) - target)
    .reduce((best, s) => (Math.abs(s) < Math.abs(best) ? s : best));
  return { semitones, steps, wrongOctave: semitones !== 0 && semitones % 12 === 0 };
}

/**
 * A sensible spelling for a played key, near the asked note's: a black key is a flat when the
 * asked note is a flat, a sharp when it is a sharp, and otherwise as `preferFlats` says (pass
 * true in flat keys, such as F major, so a played B-flat isn't called A-sharp).
 */
export function spellPlayed(asked: Pitch, playedMidi: number, preferFlats = false): Pitch {
  const sharp = pitchFromMidi(playedMidi, 1);
  const flat = pitchFromMidi(playedMidi, -1);
  if (sharp.name === flat.name) return sharp;
  const flats = asked.alter < 0 || (asked.alter === 0 && preferFlats);
  return flats ? flat : sharp;
}

/** A sensible name for a played key, near the asked note's spelling ("E4", "F#3"). */
export function nameOfPlayed(asked: Pitch, playedMidi: number, preferFlats = false): string {
  return spellPlayed(asked, playedMidi, preferFlats).name;
}
