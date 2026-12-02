import type { Pitch, Step } from './types.js';

const STEP_SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const SHARP_SPELLING: Array<[Step, number]> = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
  ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];

const FLAT_SPELLING: Array<[Step, number]> = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
  ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];

export function isStep(value: string): value is Step {
  return value in STEP_SEMITONES;
}

function accidental(alter: number): string {
  if (alter > 0) return '#'.repeat(alter);
  if (alter < 0) return 'b'.repeat(-alter);
  return '';
}

/** Build a pitch from its written spelling. */
export function pitchFromSpelling(step: Step, alter: number, octave: number): Pitch {
  const midi = (octave + 1) * 12 + STEP_SEMITONES[step] + alter;
  return { step, alter, octave, midi, name: `${step}${accidental(alter)}${octave}` };
}

/**
 * Spell a MIDI note number. Uses flats in flat keys (negative `keyFifths`)
 * and sharps otherwise, which is the usual choice when no spelling is written down.
 */
export function pitchFromMidi(midi: number, keyFifths = 0): Pitch {
  const pc = ((midi % 12) + 12) % 12;
  const table = keyFifths < 0 ? FLAT_SPELLING : SHARP_SPELLING;
  const [step, alter] = table[pc]!;
  const octave = Math.floor((midi - STEP_SEMITONES[step] - alter) / 12) - 1;
  return { step, alter, octave, midi, name: `${step}${accidental(alter)}${octave}` };
}
