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
export function nameOfPlayed(asked: Pitch, playedMidi: number): string {
  return spellPlayed(asked, playedMidi).name;
}
