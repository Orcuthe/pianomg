import type { Listening } from './library.js';

/**
 * - `fine`: something has been heard lately, or not long enough has passed to worry.
 * - `quiet`: nothing heard for a while when the pupil should be playing: say "I can't hear you".
 * - `stop`: nothing heard for longer still: stop the music.
 */
export type Silence = 'fine' | 'quiet' | 'stop';

export interface HearingRules {
  /** Seconds of nothing heard, while the pupil should be playing, before saying so. */
  quietAfter: number;
  /** Seconds before stopping. Infinity never stops (Learn the notes waits anyway). */
  stopAfter: number;
  /** Notes that must have gone by unplayed too, so a rest or a slow start isn't taken for silence. */
  minDue: number;
}

/** Play in time: the music moves on, so after a while it slows, then stops. */
export const PLAY_IN_TIME: HearingRules = { quietAfter: 6, stopAfter: 15, minDue: 3 };
/** Learn the notes: the music waits for each note, so there's nothing to stop; just say so, after longer. */
export const LEARN_NOTES: HearingRules = { quietAfter: 12, stopAfter: Infinity, minDue: 0 };

/**
 * Notices when nothing at all is arriving from the piano or microphone while the pupil should be
 * playing. A wrong note still counts as heard: this is about the input, not the playing. Times are
 * in seconds on any steady clock.
 */
export class HearingGuard {
  private armedAt: number | null = null;
  private lastHeard = 0;
  private due = 0;

  constructor(public rules: HearingRules) {}

  /** The pupil should be playing from now (Play pressed, a turn begun). */
  arm(now: number): void {
    if (this.armedAt !== null) return;
    this.armedAt = now;
    this.lastHeard = now;
    this.due = 0;
  }

  /** The pupil isn't expected to play now (paused, the app's own turn). */
  disarm(): void {
    this.armedAt = null;
    this.due = 0;
  }

  get armed(): boolean {
    return this.armedAt !== null;
  }

  /** A note came in from the input, right or wrong. */
  heard(now: number): void {
    this.lastHeard = now;
    this.due = 0;
  }

  /** A note the pupil should have played went by without being played. */
  missed(): void {
    if (this.armedAt !== null) this.due++;
  }

  /** Seconds since anything was heard (or since arming), while armed. */
  silentFor(now: number): number {
    return this.armedAt === null ? 0 : now - this.lastHeard;
  }

  check(now: number): Silence {
    if (this.armedAt === null || this.due < this.rules.minDue) return 'fine';
    const silent = now - this.lastHeard;
    if (silent >= this.rules.stopAfter) return 'stop';
    if (silent >= this.rules.quietAfter) return 'quiet';
    return 'fine';
  }
}

/** "I can't hear you", and what to check, for the input in use. */
export function cantHear(input: Listening, problem: string | null = null): { title: string; text: string; check: string | null } {
  const title = 'I can’t hear you';
  if (input === 'piano') {
    return {
      title,
      text: problem
        ? `No notes are reaching me from the piano. ${problem}`
        : 'No notes are reaching me from the piano. Is it switched on and connected? A Bluetooth piano talks to one tablet at a time, so check another tablet hasn’t got it.',
      check: 'Check the piano',
    };
  }
  if (input === 'mic') {
    return {
      title,
      text: problem
        ? `The microphone isn’t hearing anything. ${problem}`
        : 'The microphone isn’t hearing your notes. Is the tablet near the piano, and is the microphone allowed?',
      check: 'Check the microphone',
    };
  }
  if (input === 'keys') return { title: 'No notes yet', text: 'Tap the keys on the screen, or use the letter keys: A S D F G H J K play C to C.', check: null };
  return { title, text: 'Listening is off. Choose your piano or the microphone under Input.', check: 'Choose an input' };
}
