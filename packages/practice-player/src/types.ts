import type { Hand } from '@pianomg/score-model';

/** Anything with a steadily increasing time in seconds. An AudioContext works as-is. */
export interface AudioClock {
  readonly currentTime: number;
}

/** A note handed to an instrument, already converted to audio-clock time. */
export interface ScheduledNote {
  /** Id of the note in the score, so views can light it up. */
  id: string;
  midi: number;
  /** Loudness from 0 to 1. */
  velocity: number;
  /** When to start, on the audio clock, in seconds. */
  time: number;
  /** How long to hold, in seconds, already adjusted for practice speed. */
  duration: number;
  hand: Hand;
}

/** Something that makes piano sound. `PianoSampler` is the built-in one. */
export interface Instrument {
  playNote(note: ScheduledNote): void;
  /** Silence everything that is sounding or scheduled, for pause, seek and stop. */
  stopAll(): void;
}

/** Something that makes metronome clicks. `MetronomeClick` is the built-in one. */
export interface Metronome {
  click(time: number, accent: boolean): void;
  stopAll?(): void;
}

/** Calls the player's scheduler regularly. Defaults to setInterval. */
export interface Ticker {
  start(callback: () => void, intervalMs: number): void;
  stop(): void;
}

export type PlayerState = 'stopped' | 'counting-in' | 'playing' | 'paused' | 'ended';

export interface PlayerEvents {
  /** The player started, paused, stopped, finished or began a count-in. */
  statechange: PlayerState;
  /** Playback jumped from the end of the A–B loop back to its start. */
  loop: { start: number; end: number };
  /** A note was handed to the instrument. `time` is on the audio clock. */
  note: ScheduledNote;
  /** Speed, hands, loop, metronome or count-in changed. Lets several controls stay in step. */
  change: PracticeSettings;
}

/** The practice settings a learner can change. */
export interface PracticeSettings {
  speed: number;
  mutedHands: Hand[];
  loop: { start: number; end: number } | null;
  metronome: boolean;
  countInBars: number;
}

export interface TempoInfo {
  /** The tempo written in the score at the current position, in quarter notes per minute. */
  targetBpm: number;
  /** The tempo actually being played: target × speed. */
  currentBpm: number;
  /** Practice speed as a percentage, such as 60. */
  percent: number;
}
