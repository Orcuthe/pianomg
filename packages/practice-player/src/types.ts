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
  /** An unpitched note (a finger click, a knock): sounded as a tap by the metronome, not as a piano note. */
  tap?: boolean;
}

/** Something that makes piano sound. `PianoSampler` is the built-in one. */
export interface Instrument {
  playNote(note: ScheduledNote): void;
  /** Silence everything that is sounding or scheduled, for pause, seek and stop. */
  stopAll(): void;
  /**
   * Take back the notes handed over to start at or after `time` (audio clock), leaving those already sounding,
   * so they can be handed over again: after a speed change, or a hand muted or unmuted, while playing. Without
   * it, notes already handed over play as first planned.
   */
  cancelFrom?(time: number): void;
}

/** Something that makes metronome clicks. `MetronomeClick` is the built-in one. */
export interface Metronome {
  click(time: number, accent: boolean): void;
  /** An unpitched note in the music, such as a finger click: a short, dry knock. Silent if not given. */
  tap?(time: number, velocity: number): void;
  stopAll?(): void;
  /** As `Instrument.cancelFrom`, for clicks and taps. */
  cancelFrom?(time: number): void;
}

/** The stretch of the piece a track is asked to schedule, from `BeatTrack.schedule`. */
export interface TrackWindow {
  /** Schedule what starts at or after this beat... */
  from: number;
  /** ...and before this one. */
  to: number;
  /** Where playback loops back or ends: cut anything that would ring past it. */
  end: number;
  /**
   * True when playback has just started, jumped, or looped back to `from`. Sounds that began
   * earlier and are still meant to be held (such as a chord) can be started part-way through.
   */
  jumped: boolean;
  /** Practice speed, 1 = as written. */
  speed: number;
  /** Converts a beat to audio-clock time, at the current speed. */
  timeOfBeat(beat: number): number;
}

/**
 * Extra sound that follows the player, such as a backing track. The player hands each track
 * the same stretches of the piece as it hands the instrument, so it follows the speed, the loop
 * and every jump, and silences it on pause and stop.
 */
export interface BeatTrack {
  schedule(window: TrackWindow): void;
  stopAll(): void;
  /** As `Instrument.cancelFrom`. Without it, the track's notes already scheduled play as first planned. */
  cancelFrom?(time: number): void;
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

/** How far a count-in has got. See `PracticePlayer.countIn`. */
export interface CountInProgress {
  /** Clicks still to come, counting the one sounding now. */
  left: number;
  /** Beat of the bar, from 1. */
  beat: number;
  perBar: number;
  /** Bar of the count-in, from 1. */
  bar: number;
  bars: number;
  /**
   * Quarter-note beats until the music starts, counting smoothly down, for a view that moves the music in during
   * the count-in. 0 during a loop's lead-in, where `position` itself already counts down to the loop's start.
   */
  beatsLeft: number;
}

export interface TempoInfo {
  /** The tempo written in the score at the current position, in quarter notes per minute. */
  targetBpm: number;
  /** The tempo actually being played: target × speed. */
  currentBpm: number;
  /** Practice speed as a percentage, such as 60. */
  percent: number;
}
