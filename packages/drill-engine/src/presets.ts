import type { DrillSettings } from './session.js';

/**
 * Ready-made drill styles: every setting except the notes and the learner's record. Each one
 * trains a different part of reading, and a game gives it a theme. Combine with a note set:
 *
 * ```ts
 * new DrillSession({ ...DRILL_STYLES.accuracy, pool: NOTE_SETS.landmarks(), stats });
 * ```
 */
export const DRILL_STYLES = {
  /**
   * Careful reading, no clock. Wrong keys show what was played and let the learner try again,
   * but only the first try counts towards the score. The place to start any new notes.
   */
  accuracy: {
    selection: 'adaptive',
    timing: { mode: 'untimed' },
    judge: { retries: Infinity },
    end: { items: 20 },
  },
  /**
   * The same, against the clock. The limit follows the learner, so they beat it about four times
   * in five, and tightens as they speed up, down to one second. Turn it on once `readiness()`
   * says the notes are known (about 90% right first time): a clock before that teaches guessing.
   */
  speed: {
    selection: 'adaptive',
    timing: { mode: 'adaptive', start: 3, min: 1, max: 3, factor: 1 },
    judge: { retries: Infinity, fizzle: { wrong: 2, within: 1, cooldown: 1 } },
    end: { items: 20 },
  },
  /** Calm repair of the learner's weakest notes, no clock, a few at a time. */
  review: {
    selection: 'weakest',
    focus: 5,
    timing: { mode: 'untimed' },
    judge: { retries: Infinity },
    end: { items: 12 },
  },
  /** Reading along a line: steps and skips that rise or fall, starting anywhere. Built for streaks. */
  flow: {
    selection: 'shuffle',
    shapes: [
      { shape: { kind: 'pattern', steps: [1, 1], mirror: true }, weight: 2 },
      { shape: { kind: 'pattern', steps: [1, 1, 1], mirror: true } },
      { shape: { kind: 'pattern', steps: [2, 2], mirror: true } },
    ],
    timing: { mode: 'untimed' },
    judge: { retries: Infinity },
    end: { items: 12 },
  },
  /**
   * Quick switching between staves under a fixed clock, with anti-mashing. Use a note set
   * covering both staves. Ends after 30 notes or 6 mistakes.
   */
  switching: {
    selection: 'shuffle',
    timing: { mode: 'limit', seconds: 4 },
    judge: { retries: Infinity, fizzle: { wrong: 2, within: 1, cooldown: 1 } },
    end: { items: 30, mistakes: 6 },
  },
  /**
   * The same letter in different octaves, octave strict. Use a note set with several octaves.
   * On a microphone, very low notes are still accepted in the wrong octave unless
   * `judge.micOctave` is set to 'strict'.
   */
  octaves: {
    selection: 'shuffle',
    shapes: [{ shape: { kind: 'octaves', length: 3 } }],
    timing: { mode: 'untimed' },
    judge: { octave: 'strict', retries: Infinity },
    end: { items: 6 },
  },
} as const satisfies Record<string, Omit<DrillSettings, 'pool' | 'stats'>>;

export type DrillStyleName = keyof typeof DRILL_STYLES;
