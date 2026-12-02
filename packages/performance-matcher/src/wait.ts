import type { Hand, Score } from '@pianomg/score-model';
import { buildSteps } from './steps.js';
import type { HeardNote, Step } from './types.js';

export interface WaitModeOptions {
  /** The hands the learner plays. Default both. */
  hands?: readonly Hand[];
  /** Practise only these bars, round and round (0-based, inclusive). */
  loopBars?: readonly [number, number] | null;
  /** Ignore heard notes less certain than this, 0 to 1. Default 0.5. Matters for the microphone. */
  minConfidence?: number;
  /**
   * After a step is done, notes from it heard again within this many seconds are not counted as wrong.
   * A microphone can hear a note twice, and chords are often rolled. Default 0.25.
   */
  graceTime?: number;
}

/** How a bar went in Wait mode. */
export interface WaitBarResult {
  measureIndex: number;
  /** Steps finished in this bar. */
  steps: number;
  /** Wrong notes played in this bar. */
  wrong: number;
  /** Seconds spent waiting in this bar, from each step becoming current to it being played. */
  seconds: number;
}

export type WaitVerdict = 'correct' | 'wrong' | 'ignored';

export interface WaitEvents {
  /** A right note. `remaining` are the keys still needed for this step. */
  correct: { midi: number; step: Step; remaining: number[] };
  /** A note that isn't in the current step. */
  wrong: { midi: number; step: Step };
  /** The learner finished `step`; `next` is now waiting (undefined at the very end). */
  step: { step: Step; next: Step | undefined };
  /** Went from the end of the loop back to its start. */
  loop: { from: number; to: number };
  /** Reached the end of the piece (not called when looping). */
  finished: { bars: WaitBarResult[] };
}

type Listener<K extends keyof WaitEvents> = (value: WaitEvents[K]) => void;

/**
 * Wait mode: the music waits on each note or chord until the learner plays it.
 * Wrong notes are counted but never block. Feed it every heard note with `heard()`.
 *
 * It has `position` and `settings` like a player, so `@pianomg/score-view` and
 * `@pianomg/piano-roll` can follow it with their `follow()` methods.
 */
export class WaitMode {
  readonly score: Score;
  private options: Required<Omit<WaitModeOptions, 'loopBars' | 'hands'>> & { hands: Hand[]; loopBars: [number, number] | null };
  private steps: Step[] = [];
  private index = 0;
  private remaining = new Set<number>();
  private stepStarted: number | undefined;
  private lastDone: { step: Step; time: number } | undefined;
  private bars = new Map<number, WaitBarResult>();
  private readonly listeners: { [K in keyof WaitEvents]: Set<Listener<K>> } = {
    correct: new Set(),
    wrong: new Set(),
    step: new Set(),
    loop: new Set(),
    finished: new Set(),
  };

  constructor(score: Score, options: WaitModeOptions = {}) {
    this.score = score;
    this.options = {
      hands: [...(options.hands ?? ['right', 'left'])],
      loopBars: options.loopBars ? [Math.min(...options.loopBars), Math.max(...options.loopBars)] : null,
      minConfidence: options.minConfidence ?? 0.5,
      graceTime: options.graceTime ?? 0.25,
    };
    this.rebuild();
  }

  on<K extends keyof WaitEvents>(event: K, listener: Listener<K>): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  /** All the steps, in order. */
  get allSteps(): readonly Step[] {
    return this.steps;
  }

  /** The step waiting to be played, or undefined when the piece is finished. */
  get current(): Step | undefined {
    return this.steps[this.index];
  }

  /** Keys of the current step still to be pressed. */
  get waitingFor(): number[] {
    return [...this.remaining].sort((a, b) => a - b);
  }

  get finished(): boolean {
    return this.index >= this.steps.length;
  }

  /** Where the music is waiting, in beats. Views follow this. */
  get position(): number {
    return this.current?.beat ?? this.score.duration;
  }

  /** For views: the hands the learner isn't playing (drawn faded), and the loop in beats. */
  get settings(): { mutedHands: Hand[]; loop: { start: number; end: number } | null } {
    const mutedHands = (['right', 'left'] as const).filter((h) => !this.options.hands.includes(h));
    return { mutedHands, loop: this.loopBeats() };
  }

  /** How each bar has gone so far. */
  get results(): WaitBarResult[] {
    return [...this.bars.values()].sort((a, b) => a.measureIndex - b.measureIndex).map((b) => ({ ...b }));
  }

  /** Handle a note from any input. Returns what it counted as. */
  heard(note: HeardNote): WaitVerdict {
    if (note.type === 'off' || (note.confidence ?? 1) < this.options.minConfidence) return 'ignored';
    const step = this.current;
    if (!step) return 'ignored';
    this.stepStarted ??= note.time;
    if (this.remaining.has(note.midi)) {
      this.remaining.delete(note.midi);
      const remaining = this.waitingFor;
      this.emit('correct', { midi: note.midi, step, remaining });
      if (remaining.length === 0) this.complete(step, note.time);
      return 'correct';
    }
    // Pressed again, or still ringing from the step just finished: not a mistake.
    if (step.keys.includes(note.midi)) return 'ignored';
    const last = this.lastDone;
    if (last && last.step.keys.includes(note.midi) && note.time - last.time <= this.options.graceTime) return 'ignored';
    this.bar(step.measureIndex).wrong++;
    this.emit('wrong', { midi: note.midi, step });
    return 'wrong';
  }

  /** Move on without playing the current step, as when a learner gives up on a chord. */
  skip(): void {
    const step = this.current;
    if (step) this.advance(step);
  }

  /** Go back to the step before. */
  back(): void {
    const first = this.firstIndex();
    if (this.index > first) this.goTo(this.index - 1);
  }

  /** Start again from the first step (of the loop, if looping), keeping the results. */
  restart(): void {
    this.goTo(this.firstIndex());
  }

  /** Clear the results too. */
  reset(): void {
    this.bars.clear();
    this.restart();
  }

  /** Jump to the first step in a bar. */
  seekToBar(measureIndex: number): void {
    const i = this.steps.findIndex((s) => s.measureIndex >= measureIndex);
    this.goTo(i < 0 ? this.steps.length : i);
  }

  /** Loop bars `from` to `to`, or pass null to play to the end. */
  setLoopBars(range: readonly [number, number] | null): void {
    this.options.loopBars = range ? [Math.min(...range), Math.max(...range)] : null;
    const beat = this.position;
    if (range) {
      const step = this.current;
      const [from, to] = this.options.loopBars!;
      if (!step || step.measureIndex < from || step.measureIndex > to) return this.seekToBar(from);
    }
    this.goTo(Math.max(0, this.steps.findIndex((s) => s.beat >= beat - 1e-9)));
  }

  /** Change which hands the learner plays. Starts the current bar again. */
  setHands(hands: readonly Hand[]): void {
    const bar = this.current?.measureIndex ?? 0;
    this.options.hands = [...hands];
    this.rebuild();
    this.seekToBar(bar);
  }

  get hands(): Hand[] {
    return [...this.options.hands];
  }

  // ---- inside -------------------------------------------------------------

  private rebuild() {
    this.steps = buildSteps(this.score, { hands: this.options.hands });
    this.goTo(this.firstIndex());
  }

  private complete(step: Step, time: number) {
    const bar = this.bar(step.measureIndex);
    bar.steps++;
    if (this.stepStarted !== undefined) bar.seconds += Math.max(0, time - this.stepStarted);
    this.lastDone = { step, time };
    this.advance(step, time);
  }

  private advance(step: Step, time?: number) {
    let next = this.index + 1;
    const loop = this.options.loopBars;
    const nextStep = this.steps[next];
    if (loop && (!nextStep || nextStep.measureIndex > loop[1])) {
      next = this.firstIndex();
      this.goTo(next, time);
      this.emit('step', { step, next: this.current });
      this.emit('loop', { from: loop[0], to: loop[1] });
      return;
    }
    this.goTo(next, time);
    this.emit('step', { step, next: this.current });
    if (this.finished) this.emit('finished', { bars: this.results });
  }

  private goTo(index: number, time?: number) {
    this.index = Math.max(0, Math.min(index, this.steps.length));
    this.remaining = new Set(this.current?.keys ?? []);
    // The clock for the next step starts when the last one was done, or at its first note.
    this.stepStarted = time;
  }

  private firstIndex(): number {
    const loop = this.options.loopBars;
    if (!loop) return 0;
    const i = this.steps.findIndex((s) => s.measureIndex >= loop[0]);
    return i < 0 ? 0 : i;
  }

  private loopBeats(): { start: number; end: number } | null {
    const loop = this.options.loopBars;
    if (!loop) return null;
    const first = this.score.measures[loop[0]];
    const last = this.score.measures[loop[1]];
    return first && last ? { start: first.start, end: last.start + last.duration } : null;
  }

  private bar(measureIndex: number): WaitBarResult {
    let bar = this.bars.get(measureIndex);
    if (!bar) {
      bar = { measureIndex, steps: 0, wrong: 0, seconds: 0 };
      this.bars.set(measureIndex, bar);
    }
    return bar;
  }

  private emit<K extends keyof WaitEvents>(event: K, value: WaitEvents[K]) {
    for (const listener of this.listeners[event]) listener(value);
  }
}
