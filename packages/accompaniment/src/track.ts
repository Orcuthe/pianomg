import type { Score } from '@pianomg/score-model';
import type { BeatTrack, TrackWindow } from '@pianomg/practice-player';
import { chordAt, findChords, type ChordSpan, type FindChordsOptions } from './chords.js';
import { makeGroove, type BackingEvent, type BackingPart, type BackingSound } from './groove.js';

/** A backing sound handed to a `BackingInstrument`, already in audio-clock seconds. */
export interface ScheduledBacking {
  sound: BackingSound;
  part: BackingPart;
  midi: number[];
  velocity: number;
  /** When to start, on the audio clock, in seconds. */
  time: number;
  /** How long to hold, in seconds, already adjusted for practice speed. */
  duration: number;
}

/** Something that makes the backing band's sound. `BackingSynth` is the built-in one. */
export interface BackingInstrument {
  play(sound: ScheduledBacking): void;
  stopAll(): void;
  /** Take back the sounds due to start at or after `time`, so they can be scheduled again. */
  cancelFrom?(time: number): void;
}

export type BackingParts = Record<BackingPart, boolean>;

export interface AccompanimentOptions {
  instrument: BackingInstrument;
  /** Which parts play. Default: all three. */
  parts?: Partial<BackingParts>;
  /** Use these chords instead of finding them. */
  chords?: ChordSpan[];
  findChords?: FindChordsOptions;
}

const EPSILON = 1e-6;
const MIN_SECONDS = 0.03;

/**
 * A backing track for a score: it finds the chords, makes a bass, chords and drums groove, and
 * plays it in time with a `PracticePlayer`. Because the player hands it the music a little at a
 * time, it follows the practice speed, the A–B loop and every jump.
 *
 * ```ts
 * const backing = new Accompaniment(score, { instrument: new BackingSynth(context) });
 * player.addTrack(backing);
 * ```
 */
export class Accompaniment implements BeatTrack {
  readonly score: Score;
  readonly chords: ChordSpan[];
  readonly events: BackingEvent[];
  private readonly instrument: BackingInstrument;
  private readonly _parts: BackingParts;

  constructor(score: Score, options: AccompanimentOptions) {
    this.score = score;
    this.instrument = options.instrument;
    this.chords = options.chords ?? findChords(score, options.findChords);
    this.events = makeGroove(score, this.chords);
    this._parts = { bass: true, chords: true, drums: true, ...options.parts };
  }

  get parts(): BackingParts {
    return { ...this._parts };
  }

  /** Turn parts on or off. Takes effect from the next notes scheduled, a fraction of a second later. */
  setParts(parts: Partial<BackingParts>): void {
    Object.assign(this._parts, parts);
  }

  /** True when no part is on. */
  get silent(): boolean {
    return !this._parts.bass && !this._parts.chords && !this._parts.drums;
  }

  /** The chord at a beat, for showing its name. */
  chordAt(beat: number): ChordSpan | undefined {
    return chordAt(this.chords, beat);
  }

  /** Called by the player. */
  schedule(w: TrackWindow): void {
    if (this.silent) return;
    const first = this.firstIndexAt(w.from);
    // After a start, jump or loop, pick up chords and bass notes that should already be sounding.
    if (w.jumped) {
      for (let i = first - 1; i >= 0; i--) {
        const e = this.events[i]!;
        if (e.beat < w.from - 8) break;
        if (e.part === 'drums' || e.beat + e.duration <= w.from + 0.05) continue;
        this.send(e, w.from, w);
      }
    }
    for (let i = first; i < this.events.length; i++) {
      const e = this.events[i]!;
      if (e.beat >= w.to - EPSILON) break;
      this.send(e, e.beat, w);
    }
  }

  cancelFrom(time: number): void {
    this.instrument.cancelFrom?.(time);
  }

  stopAll(): void {
    this.instrument.stopAll();
  }

  private send(e: BackingEvent, from: number, w: TrackWindow) {
    if (!this._parts[e.part]) return;
    const stop = Math.min(e.beat + e.duration, w.end);
    if (stop <= from + EPSILON) return;
    const time = w.timeOfBeat(from);
    this.instrument.play({
      sound: e.sound,
      part: e.part,
      midi: e.midi,
      velocity: e.velocity,
      time,
      duration: Math.max(MIN_SECONDS, w.timeOfBeat(stop) - time),
    });
  }

  /** Index of the first event at or after a beat. */
  private firstIndexAt(beat: number): number {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid]!.beat < beat - EPSILON) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
