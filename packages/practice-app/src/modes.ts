import type { PracticeMode } from './library.js';

/**
 * The practice modes, each a stage of learning a piece, named for what it is for. Each says who sets
 * the pace and whether it is marked, and the app tells the pupil, by name, who does what.
 */
export interface ModeInfo {
  name: string;
  /** The name it had before December 2026, shown as a subtitle for a while so nobody gets lost. Empty for a new mode. */
  was: string;
  icon: string;
  /** Who sets the pace, and whether it is marked, in a few words. */
  about: string;
  /** Needs the app to hear the pupil (an input other than None). */
  marked: boolean;
}

export const MODES: Record<PracticeMode, ModeInfo> = {
  listen: { name: 'Listen', was: 'Hear it', icon: '🎧', about: 'I play the music, both hands or one. Not marked. To play along, choose Play Along.', marked: false },
  copy: { name: 'Copy Me', was: '', icon: '🦜', about: 'Turn about: I play a few bars, then you copy them, moving on a bar at a time. Starts slowly. Shows bars learnt, not stars.', marked: true },
  // Not offered as an exercise since December 2026: Play Along's "At My Own Pace" switch (and Show me, which waits).
  wait: { name: 'At My Own Pace', was: 'Learn the Notes', icon: '👣', about: 'You set the pace: the music waits for each note. Up to 2 stars.', marked: true },
  along: { name: 'Play Along', was: '', icon: '🥁', about: 'The music keeps time, at your speed, or waits for each note at your own pace. Marked on notes and timing; 3 stars at 100% speed.', marked: true },
};

/** The exercises offered. Learn the Notes became Play Along's "At My Own Pace" switch (December 2026). */
export const MODE_ORDER: PracticeMode[] = ['listen', 'copy', 'along'];

/** What the app says when a mode starts: who does what, by name when it knows the pupil's. */
/** Who does what, in a line. `bars`: Copy Me's bars now, such as "bars 3–4" (else "a few bars"). */
export function modeLine(mode: PracticeMode, name: string | null, bars?: string): string {
  const rest =
    mode === 'listen' ? 'you listen while I play.'
    : mode === 'copy' ? `I’ll play ${bars ?? 'a few bars'}, then you copy ${bars?.startsWith('bar ') ? 'it' : 'them'}.`
    : mode === 'wait' ? 'you play, and I’ll wait for each note.'
    : 'we’ll play together, and I’ll keep time.';
  const who = name?.trim();
  return who ? `${who}, ${rest}` : rest[0]!.toUpperCase() + rest.slice(1);
}

/** Why only Listen is offered when the app can't hear the pupil. */
export const LISTENING_OFF_LINE = 'Listening is off, so I can’t hear you. I’ll play and you can join in.';

/** What this go must reach, for the goal line. */
export interface GoalContext {
  /** Copy Me: good tries in a row needed to move on. */
  copyNeeded?: number;
  /** Learn the Notes or Play Along on a loop: the score a round must reach (90 on a Carry on step, else 100). Null without a loop. */
  target?: number | null;
}

/** "once", "twice", "three times": how many times, in words a child reads at a glance. */
export function times(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}

/** What's left to do, said when a good go is one of several needed in a row: "Once more!", "Twice more!". */
export function moreToGo(left: number): string {
  return left === 1 ? 'Once more!' : left === 2 ? 'Twice more!' : `${left} more times!`;
}

/**
 * What success is in this mode, said before the pupil starts and kept on screen while they play. Pupils
 * see words, not percentages, so a pass mark is named by the word its rounds earn ("Great!" is 90 or more).
 */
export function goalLine(mode: PracticeMode, ctx: GoalContext = {}): string {
  if (mode === 'listen') return '';
  if (mode === 'copy') {
    const n = ctx.copyNeeded ?? 2;
    return `To move on: copy it right ${times(n)} in a row (a “Great!” each time).`;
  }
  const target = ctx.target ?? null;
  if (target === null) {
    return mode === 'wait'
      ? 'Play to the end, at your own pace. Right notes, in time, earn stars, up to 2.'
      : 'Play to the end. Right notes, in time, earn stars; 3 stars needs full speed.';
  }
  const what = 'right and in time';
  return target >= 100
    ? `To finish: one round with every note ${what}.`
    : `To master it: one “Great!” round, with nearly every note ${what}.`;
}

/** After a round that hasn't reached the goal: what will. */
export function roundAgainLine(_mode: 'wait' | 'along', target: number): string {
  if (target >= 100) return 'Every note right and in time finishes it. Round again!';
  return 'A “Great!” round masters it. Round again!';
}
