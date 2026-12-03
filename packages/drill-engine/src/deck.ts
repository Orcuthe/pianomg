import { NoteNameError, parseNote, type DrillNote } from './notes.js';

/**
 * A lesson deck: a named set of notes, such as a teacher's "This week: bass G2 to D3".
 * Small enough to send as a file or a QR code.
 *
 * ```json
 * { "format": "pianomg-lesson-deck", "version": 1, "name": "This week", "notes": ["bass:G2", "bass:A2", "B2"] }
 * ```
 */
export interface LessonDeck {
  name: string;
  notes: DrillNote[];
}

export const DECK_FORMAT = 'pianomg-lesson-deck';

export class DeckError extends Error {}

export function serialiseDeck(deck: LessonDeck): string {
  return JSON.stringify({ format: DECK_FORMAT, version: 1, name: deck.name, notes: deck.notes.map((n) => n.key) });
}

/** Read a deck from JSON, or from a plain list of note names ("G2 A2 B2", commas or spaces). */
export function parseDeck(text: string, fallbackName = 'My notes'): LessonDeck {
  const trimmed = text.trim();
  let name = fallbackName;
  let names: unknown;
  if (trimmed.startsWith('{')) {
    let data: { format?: unknown; name?: unknown; notes?: unknown };
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new DeckError("This lesson deck file is damaged and can't be read.");
    }
    if (data.format !== DECK_FORMAT) throw new DeckError("This file isn't a PianOMG lesson deck.");
    if (typeof data.name === 'string' && data.name.trim()) name = data.name.trim();
    names = data.notes;
  } else {
    names = trimmed.split(/[\s,;]+/).filter(Boolean);
  }
  if (!Array.isArray(names) || names.length === 0) throw new DeckError('A lesson deck needs at least one note.');
  const notes: DrillNote[] = [];
  const seen = new Set<string>();
  for (const n of names) {
    if (typeof n !== 'string') throw new DeckError('Lesson deck notes must be note names, such as G4 or bass:C4.');
    try {
      const note = parseNote(n);
      if (!seen.has(note.key)) notes.push(note);
      seen.add(note.key);
    } catch (error) {
      if (error instanceof NoteNameError) throw new DeckError(error.message);
      throw error;
    }
  }
  return { name, notes };
}
