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
  listen: { name: 'Listen', was: 'Hear it', icon: '🎧', about: 'I play the music. Not marked. Tick Join in to play your part with me.', marked: false },
  copy: { name: 'Copy me', was: '', icon: '🦜', about: 'Turn about, two bars at a time: I play them, then you copy them, moving on a bar at a time. Starts slowly. Shows bars learnt, not stars.', marked: true },
  wait: { name: 'Learn the notes', was: 'Wait for me', icon: '👣', about: 'You set the pace: the music waits for each note. Marked on the notes, up to 2 stars.', marked: true },
  along: { name: 'Play in time', was: 'Play along', icon: '🥁', about: 'The music keeps time, at your speed. Marked on notes and timing; 3 stars at 100% speed.', marked: true },
};

export const MODE_ORDER: PracticeMode[] = ['listen', 'copy', 'wait', 'along'];

/** What the app says when a mode starts: who does what, by name when it knows the pupil's. */
export function modeLine(mode: PracticeMode, name: string | null, joinIn = false): string {
  const rest =
    mode === 'listen' ? (joinIn ? 'play your part with me.' : 'you listen while I play.')
    : mode === 'copy' ? 'I’ll play two bars, then you copy them.'
    : mode === 'wait' ? 'you play, and I’ll wait for each note.'
    : 'we’ll play together, and I’ll keep time.';
  const who = name?.trim();
  return who ? `${who}, ${rest}` : rest[0]!.toUpperCase() + rest.slice(1);
}

/** Why only Listen is offered when the app can't hear the pupil. */
export const LISTENING_OFF_LINE = 'Listening is off, so I can’t hear you. I’ll play and you can join in.';
