import type { PlayedKey } from './inputs.js';

/**
 * Overtones the microphone reports alongside a note, or instead of it when the fundamental is weak:
 * an octave, an octave and a fifth, two octaves (semitones above the note played).
 */
export const OVERTONES = [12, 19, 24] as const;

/** For this long after new notes appear, the old ones still ringing aren't taken as answers (seconds). */
export const STALE = 0.4;
/** A strike this unsure… */
export const QUIET = 0.9;
/** …is held back this long, and dropped if a sure note comes meanwhile (seconds). */
export const HOLD = 0.5;
/** How sure a following note must be to replace a held one. */
export const SURE = 0.95;

/**
 * Decides which microphone strikes are answers, and which one note each stands for. Found by
 * replaying a real check-up against what the child actually played (see mic-input/tools/replay.mjs):
 *
 * - **The last note, still ringing.** Just after a new note appears, a strike that is the previous
 *   note (or one of its overtones) is the old note sounding on, or a late report of the answer that
 *   moved the game on, not an answer to the new note. No one reads a new note and plays it that fast.
 * - **Quiet stray sounds.** A strike the listener is unsure of is held back for a moment. If a sure
 *   note follows, the unsure one was the start of it, or a stray, and is dropped; if not, it is
 *   passed on, a little late but with the time it was struck.
 * - **One key per strike.** See `pickOne`.
 */
export class MicJudge {
  private expected: number[] = [];
  private previous: number[] = [];
  private changedAt = -Infinity;
  private held: Array<{ notes: PlayedKey[]; timer: ReturnType<typeof setTimeout> }> = [];

  constructor(
    private readonly emit: (note: PlayedKey) => void,
    private readonly clock: () => number = () => performance.now() / 1000,
  ) {}

  /** The notes now being asked for. */
  expect(midis: readonly number[]): void {
    const next = [...midis];
    const gone = this.expected.filter((m) => !next.includes(m));
    if (gone.length) {
      this.previous = gone;
      this.changedAt = this.clock();
    }
    this.expected = next;
  }

  /** The notes the listener heard from one strike (all with the same time). */
  strike(notes: readonly PlayedKey[]): void {
    if (!notes.length) return;
    const time = notes[0]!.time;
    if (this.isStale(notes, time)) return;
    const sureness = Math.max(...notes.map((n) => n.confidence ?? 1));
    if (sureness < QUIET) {
      const entry = { notes: [...notes], timer: setTimeout(() => this.releaseUpTo(entry), HOLD * 1000) };
      this.held.push(entry);
      return;
    }
    // A sure note: unsure strikes just before it were its start, or strays.
    if (sureness >= SURE) this.held = this.held.filter((h) => (time - h.notes[0]!.time > HOLD ? true : (clearTimeout(h.timer), false)));
    this.release();
    this.emit(pickOne(notes, this.expected));
  }

  /** Pass on every held strike now, oldest first. */
  release(): void {
    const last = this.held.at(-1);
    if (last) this.releaseUpTo(last);
  }

  private releaseUpTo(entry: { notes: PlayedKey[]; timer: ReturnType<typeof setTimeout> }): void {
    const i = this.held.indexOf(entry);
    if (i < 0) return;
    for (const h of this.held.splice(0, i + 1)) {
      clearTimeout(h.timer);
      this.emit(pickOne(h.notes, this.expected));
    }
  }

  private isStale(notes: readonly PlayedKey[], time: number): boolean {
    // Also strikes from just before the change: a late second report of the answer that moved the
    // game on mustn't be judged against the next note.
    if (time - this.changedAt >= STALE) return false;
    return notes.some(
      (n) => !this.expected.includes(n.midi) && this.previous.some((p) => n.midi === p || OVERTONES.some((o) => n.midi - p === o)),
    );
  }
}

/**
 * Of several notes from one strike, the one to judge. The microphone can report a note with its
 * octave or overtones, or with some background sound; one strike is one key.
 *
 * 1. A note being asked for. If several are (two ogres, say), not one that is just an overtone of
 *    another note in the strike: C3 brings G4 with it, and must not hit a G4 ogre too.
 * 2. An overtone of a note asked for, an octave and a fifth up, heard instead of the note itself
 *    (a weak fundamental: B4 heard only as F♯6). It counts as that note.
 * 3. A note asked for in another octave (the engine then decides whether the octave matters).
 * 4. The note nearest one asked for; with nothing asked for, the surest.
 */
export function pickOne(notes: readonly PlayedKey[], expected: readonly number[]): PlayedKey {
  if (notes.length === 1 || expected.length === 0) return [...notes].sort((a, b) => (b.confidence ?? 1) - (a.confidence ?? 1))[0]!;
  const overtoneOfAnother = (n: PlayedKey) => notes.some((o) => OVERTONES.some((d) => n.midi - o.midi === d));
  const exact = notes.filter((n) => expected.includes(n.midi));
  if (exact.length) return exact.find((n) => !overtoneOfAnother(n)) ?? exact[0]!;
  for (const n of notes) {
    const base = expected.find((e) => n.midi - e === 19);
    if (base !== undefined && !notes.some((o) => o.midi === base)) return { ...n, midi: base };
  }
  const sameLetter = notes.find((n) => expected.some((e) => (n.midi - e) % 12 === 0));
  if (sameLetter) return sameLetter;
  const gap = (n: PlayedKey) => Math.min(...expected.map((e) => Math.abs(n.midi - e)));
  return [...notes].sort((a, b) => gap(a) - gap(b) || (b.confidence ?? 1) - (a.confidence ?? 1))[0]!;
}
