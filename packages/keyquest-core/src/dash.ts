import { NOTE_SETS, drillNote, parseNote, type DrillNote, type DrillSettings, type ItemResult, type StatsBook } from '@pianomg/drill-engine';
import type { Player } from './players.js';

/**
 * Key Dash: a deck of notes, one at a time in random order, as fast as you can read them. The
 * clock runs from the first note to the last; each wrong key adds a penalty and the same note
 * stays until it is found, in the right octave. Stars come from the average time per note.
 */

export type DashLevelId = 'landmarks' | 'neighbours' | 'treble' | 'bass' | 'middle' | 'grand';

export interface DashLevel {
  id: DashLevelId;
  name: string;
  about: string;
  notes: () => DrillNote[];
}

export const DASH_LEVELS: readonly DashLevel[] = [
  { id: 'landmarks', name: 'Landmarks', about: 'Bass F, middle C and treble G', notes: NOTE_SETS.landmarks },
  { id: 'neighbours', name: 'Landmark neighbours', about: 'The landmarks and the notes either side', notes: NOTE_SETS.landmarksAndNeighbours },
  { id: 'treble', name: 'Treble stave', about: 'Middle C to A5', notes: NOTE_SETS.treble },
  { id: 'bass', name: 'Bass stave', about: 'F2 to middle C', notes: NOTE_SETS.bass },
  { id: 'middle', name: 'Middle of the keyboard', about: 'Both staves, C3 to G4', notes: NOTE_SETS.middle },
  { id: 'grand', name: 'Whole grand stave', about: 'Both staves with ledger lines, C2 to C6', notes: NOTE_SETS.grandStaff },
];

export const dashLevel = (id: DashLevelId): DashLevel => DASH_LEVELS.find((l) => l.id === id)!;

/** Notes in one dash. */
export const DASH_LENGTH = 20;
/** Seconds added to the clock for each wrong key. */
export const DASH_PENALTY = 1;
/** Seconds without the right note before the landmark hint appears (when hints are on). */
export const DASH_HINT_AFTER = 3;

/** Average seconds per note for each star, from two to five. One star is for finishing. */
export const STAR_TIMES: readonly [number, number, number, number] = [3.5, 2.5, 1.5, 1];

/** Stars for an average time per note: 1 to 5. Three are shown out of three; 4 and 5 are bonus. */
export function dashStars(perNote: number): number {
  let stars = 1;
  for (const t of STAR_TIMES) if (perNote <= t + 1e-9) stars++;
  return stars;
}

/** The drill: the level's notes shuffled so each comes round evenly, no clock per note, retries until found. In a key, the notes are read in it. */
export function dashDrill(notes: readonly DrillNote[], stats?: StatsBook, key = 0): DrillSettings {
  return {
    pool: notes,
    ...(key ? { key } : {}),
    selection: 'shuffle',
    timing: { mode: 'untimed' },
    judge: { retries: Infinity },
    end: { items: DASH_LENGTH },
    stats,
  };
}

export interface DashScore {
  /** Seconds reading, from each note appearing to its right key, plus penalties. */
  time: number;
  notes: number;
  wrong: number;
  penalty: number;
  perNote: number;
  stars: number;
  /** Notes found with no wrong key first. */
  clean: number;
}

/** Score a finished dash from the drill's results. */
export function scoreDash(results: readonly ItemResult[]): DashScore {
  let reading = 0;
  let wrong = 0;
  let clean = 0;
  for (const r of results) {
    for (const n of r.notes) reading += n.reaction ?? 0;
    wrong += r.wrong.length;
    if (r.outcome === 'clean') clean++;
  }
  const notes = results.length;
  const penalty = wrong * DASH_PENALTY;
  const time = reading + penalty;
  const perNote = notes ? time / notes : 0;
  return { time, notes, wrong, penalty, perNote, stars: notes ? dashStars(perNote) : 0, clean };
}

export interface DashBest {
  time: number;
  stars: number;
}

/** Keys a dash can be in, beyond none: one to three sharps or flats. */
export const DASH_KEYS: readonly number[] = [1, -1, 2, -2, 3, -3];

/** Where a level's best is kept: the level alone, or the level in a key ("treble@1" for the treble stave in G major). */
export const dashBestId = (level: DashLevelId, key = 0): string => (key ? `${level}@${key}` : level);

/** Record a finished dash. Returns true when it beats the player's best time on that level (in that key). */
export function recordDash(player: Player, level: DashLevelId, score: DashScore, key = 0): boolean {
  if (score.notes < DASH_LENGTH) return false;
  const id = dashBestId(level, key);
  const best = player.dash[id];
  if (best && best.time <= score.time) return false;
  player.dash[id] = { time: Math.round(score.time * 10) / 10, stars: score.stars };
  return true;
}

/** Landmark notes the hints read from: the Cs, treble G and bass F. */
export const LANDMARKS: readonly string[] = ['C2', 'C3', 'F3', 'C4', 'G4', 'C5', 'C6'];

/**
 * The landmark to read `note` from: the nearest one on the same stave, by lines and spaces.
 * Middle C counts on either stave. Null when the note is a landmark itself.
 */
export function dashHint(note: DrillNote): DrillNote | null {
  const position = (n: { step: string; octave: number }) => n.octave * 7 + 'CDEFGAB'.indexOf(n.step);
  const here = position(note.pitch);
  let best: { n: DrillNote; d: number } | null = null;
  for (const name of LANDMARKS) {
    const pitch = parseNote(name).pitch;
    // Treble landmarks for treble notes, bass for bass; middle C for both.
    if (name !== 'C4' && (note.clef === 'treble') !== position(pitch) > position(parseNote('C4').pitch)) continue;
    const d = Math.abs(position(pitch) - here);
    if (!best || d < best.d) best = { n: drillNote(pitch, note.clef), d };
  }
  if (!best || best.d === 0) return null;
  return best.n;
}

/** Read the saved bests back, keeping what is valid. */
export function parseDashBests(data: unknown): Player['dash'] {
  const out: Player['dash'] = {};
  if (!data || typeof data !== 'object') return out;
  for (const l of DASH_LEVELS) {
    for (const key of [0, ...DASH_KEYS]) {
      const id = dashBestId(l.id, key);
      const v = (data as Record<string, Partial<DashBest>>)[id];
      if (v && typeof v.time === 'number' && v.time > 0 && typeof v.stars === 'number') out[id] = { time: v.time, stars: Math.max(1, Math.min(5, Math.round(v.stars))) };
    }
  }
  return out;
}
