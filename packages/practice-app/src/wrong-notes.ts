import { spellPlayed } from '@pianomg/drill-engine';
import type { Pitch } from '@pianomg/score-model';
import type { PracticeMode, WrongNotes } from './library.js';

/** A wrong note, ready to show: on the keyboard with its name, and on the music beside the note that was due. */
export interface WrongNote {
  midi: number;
  /** As the learner reads it beside the due note: "E", "F♯", "B♭". */
  label: string;
  pitch: Pitch;
  /** The note that was due, if known, so the music shows the mark on its staff. */
  near?: number;
}

/**
 * Whether to show wrong notes in a practice mode. Learn the notes stops on each note, so there is
 * time to look; in Play in time and Copy me the music has moved on, so only a brief flash of the key
 * (with "both", the default). Listen judges nothing, so there are no wrong notes to show.
 */
export function showsWrongNotes(setting: WrongNotes, mode: PracticeMode): boolean {
  if (mode === 'wait') return setting !== 'off';
  if (mode === 'along' || mode === 'copy') return setting === 'both';
  return false;
}

/** How long a wrong key stays pink, in seconds. Wait for me also clears it on the next right note. */
export const WRONG_NOTE_SECONDS = { wait: 3, along: 0.8, copy: 0.8 } as const;

/**
 * Spell a played key next to the note(s) that were due: the nearest due note sets the staff and,
 * for a black key, sharp or flat (as in the note-reading drill); a flat key signature breaks ties.
 */
export function describeWrong(midi: number, due: readonly Pitch[], keyFifths = 0): WrongNote {
  const asked = due.length ? due.reduce((best, p) => (Math.abs(p.midi - midi) < Math.abs(best.midi - midi) ? p : best)) : undefined;
  const pitch = spellPlayed(asked ?? { step: 'C', alter: 0, octave: 4, midi: 60, name: 'C4' }, midi, keyFifths < 0);
  const sign = pitch.alter > 0 ? '♯'.repeat(pitch.alter) : '♭'.repeat(-pitch.alter);
  return { midi, label: `${pitch.step}${sign}`, pitch, near: asked?.midi };
}
