import { beatAt, bpmAt, secondsAt, type Hand, type Measure, type Score } from '@pianomg/score-model';
import type {
  CountInProgress,
  AudioClock,
  BeatTrack,
  Instrument,
  Metronome,
  PlayerEvents,
  PlayerState,
  PracticeSettings,
  ScheduledNote,
  TempoInfo,
  Ticker,
} from './types.js';

export interface PlayerOptions {
  /** The audio clock, usually the AudioContext. */
  clock: AudioClock;
  instrument: Instrument;
  metronome?: Metronome;
  /** Defaults to setInterval. Tests pass a manual ticker. */
  ticker?: Ticker;
  /** How far ahead to schedule, in seconds. Default 0.15. */
  lookahead?: number;
  /** How often the scheduler runs, in milliseconds. Default 25. */
  interval?: number;
  /** Delay before the first note after pressing play, in seconds. Default 0.05. */
  startDelay?: number;
}

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 2;
/** Re-planning after a change hands notes over again from this far ahead (seconds): the ones before it carry on. */
const REPLAN_LEAD = 0.03;
/** A note handed over this late (seconds) or more is counted as late: about the most that can't be heard. */
const LATE_SECONDS = 0.02;
const EPSILON = 1e-9;
/** The slowest the music eases to, past a hold, before it stops: an eighth of its speed. */
const EASE_FLOOR = 0.12;
const MIN_NOTE_SECONDS = 0.03;

type Listener<K extends keyof PlayerEvents> = (value: PlayerEvents[K]) => void;

/**
 * Plays a score for practice. Because it plays from notes rather than a recording,
 * slowing down never distorts the sound: notes are simply triggered further apart.
 *
 * Positions are in quarter-note beats, the same units as `@pianomg/score-model`.
 */
export class PracticePlayer {
  readonly score: Score;
  private readonly clock: AudioClock;
  private readonly instrument: Instrument;
  private readonly metronome: Metronome | undefined;
  private readonly ticker: Ticker;
  private readonly lookahead: number;
  private readonly interval: number;
  private readonly startDelay: number;

  private _state: PlayerState = 'stopped';
  private _speed = 1;
  /** Where the pass before ended, while a loop has been scheduled to start again but hasn't yet. */
  /** Loop rounds heard so far, and the times of those planned but not yet heard (see heardRound). */
  private rounds = 0;
  private wrapTimes: number[] = [];
  private wrapFrom: number | null = null;
  private _metronomeOn = false;
  private _countInBars = 0;
  private _loopCountInBars = 0;
  private stopAtLoopEnd = false;
  /** The count-in under way: when its first click sounds, seconds between clicks, clicks in all and in a bar. */
  private counting: { at: number; seconds: number; total: number; perBar: number } | null = null;
  private _loop: { start: number; end: number } | null = null;
  private readonly muted = new Set<Hand>();
  private readonly tracks = new Set<BeatTrack>();
  /** True until the tracks have been handed the stretch after a start, jump or loop. */
  private jumped = true;

  /** Position while not playing. */
  private restBeat = 0;
  /** While playing: the audio time at which `anchorBeat` is (or was) heard. */
  private anchorTime = 0;
  private anchorBeat = 0;
  /** Everything before this beat has been handed to the instrument. */
  private scheduledUntil = 0;
  /** Notes handed to the instrument after their time had passed (heard late, or bunched up): since last taken. */
  private late = { notes: 0, worst: 0 };
  /** While playing, the music goes no further than this beat until it is moved on (Wait mode). */
  private hold: number | null = null;
  /**
   * How far past the hold the music may run on, in beats, slowing as it goes, before it stops: so a note
   * played a little late meets music that is still moving, not music that has jolted to a halt.
   */
  private holdBuffer = 0;
  /** While running on past the hold: the share of the speed left, easing down towards a stop. */
  private ease = 1;

  private readonly listeners: { [K in keyof PlayerEvents]: Set<Listener<K>> } = {
    statechange: new Set(),
    loop: new Set(),
    note: new Set(),
    change: new Set(),
  };

  constructor(score: Score, options: PlayerOptions) {
    this.score = score;
    this.clock = options.clock;
    this.instrument = options.instrument;
    this.metronome = options.metronome;
    this.ticker = options.ticker ?? intervalTicker();
    this.lookahead = options.lookahead ?? 0.15;
    this.interval = options.interval ?? 25;
    this.startDelay = options.startDelay ?? 0.05;
  }

  // ---- reading state -------------------------------------------------------

  get state(): PlayerState {
    return this._state;
  }

  get isPlaying(): boolean {
    return this._state === 'playing' || this._state === 'counting-in';
  }

  /** Current position in quarter-note beats. Read it every animation frame to move a cursor. */
  get position(): number {
    if (!this.isPlaying) return this.restBeat;
    const now = this.clock.currentTime;
    if (now < this.anchorTime) {
      if (this.wrapFrom === null) return this.anchorBeat;
      // A lead-in before the loop comes round again: count down towards the loop's start, so falling
      // notes come down during the clicks.
      const lead = this.counting;
      if (lead && now >= lead.at) return this.anchorBeat - ((this.anchorTime - now) * this.rate * bpmAt(this.score, this.anchorBeat)) / 60;
      // Just before a loop comes round the next pass is already scheduled, but the end of this
      // pass is still being heard: report that, not the loop's start.
      const passEnd = lead ? lead.at : this.anchorTime;
      return Math.max(this.anchorBeat, beatAt(this.score, secondsAt(this.score, this.wrapFrom) - (passEnd - now) * this.rate));
    }
    let beat = this.beatAtTime(now);
    const hold = this.activeHold();
    if (hold !== null && beat > hold) beat = hold;
    if (this._loop && beat >= this._loop.end) beat = this._loop.start + (beat - this._loop.end);
    return Math.min(beat, this.score.duration);
  }

  /**
   * How long, in seconds, the device's sound takes to be heard (to come out of the speaker or headphones). The app
   * sets it: as lined up in Settings, or as the device reports. Everything that follows or judges the music as the
   * pupil hears it uses `heardPosition` and `heardRound`, so the allowance is made here, once.
   */
  soundDelay: () => number = () => 0;

  /** Where the music is as heard: `position`, held back by the sound delay while playing. */
  get heardPosition(): number {
    const at = this.position;
    if (!this.isPlaying) return at;
    return at - this.soundDelay() / (60 / Math.max(1, this.tempo.currentBpm));
  }

  /**
   * How many times the loop has gone round, as heard. It only counts up (from 0 when the player is made), so a
   * follower notes where it starts and counts on from there.
   */
  get heardRound(): number {
    const heardNow = this.clock.currentTime - this.soundDelay();
    while (this.wrapTimes.length && this.wrapTimes[0]! <= heardNow) {
      this.wrapTimes.shift();
      this.rounds++;
    }
    return this.rounds;
  }

  /** Where the music will wait, or null when it plays on freely. See `holdAt`. */
  get holdBeat(): number | null {
    return this.hold;
  }

  /** True while playing but stopped at the hold beat, waiting to be moved on. */
  get waiting(): boolean {
    const hold = this.activeHold();
    return this.isPlaying && hold !== null && this.clock.currentTime >= this.anchorTime && this.beatAtTime(this.clock.currentTime) >= hold - EPSILON;
  }

  /** Index into `score.measures` of the bar at the current position. */
  get measureIndex(): number {
    return measureIndexAt(this.score.measures, this.position);
  }

  get speed(): number {
    return this._speed;
  }

  get tempo(): TempoInfo {
    const targetBpm = bpmAt(this.score, this.position);
    return { targetBpm, currentBpm: targetBpm * this._speed, percent: Math.round(this._speed * 100) };
  }

  get loop(): { start: number; end: number } | null {
    return this._loop ? { ...this._loop } : null;
  }

  get metronomeOn(): boolean {
    return this._metronomeOn;
  }

  get countInBars(): number {
    return this._countInBars;
  }

  /**
   * While counting in, where the count has got to, so a screen can show a countdown: `left` is the clicks
   * still to come counting the one sounding now (4, 3, 2, 1 for a bar of 4/4), `beat` the beat of the bar
   * (1 to `perBar`) and `bar` the bar of the count-in (1 to `bars`). Null when not counting in.
   */
  get countIn(): CountInProgress | null {
    const c = this.counting;
    if (this._state !== 'counting-in' || !c) return null;
    const i = Math.min(c.total - 1, Math.max(0, Math.floor((this.clock.currentTime - c.at) / c.seconds + 1e-6)));
    const beatsLeft =
      this.wrapFrom === null ? Math.max(0, ((this.anchorTime - this.clock.currentTime) * this._speed * bpmAt(this.score, this.anchorBeat)) / 60) : 0;
    return { left: c.total - i, beat: (i % c.perBar) + 1, perBar: c.perBar, bar: Math.floor(i / c.perBar) + 1, bars: c.total / c.perBar, beatsLeft };
  }

  /** All the practice settings at once. */
  get settings(): PracticeSettings {
    return {
      speed: this._speed,
      mutedHands: [...this.muted].sort(),
      loop: this.loop,
      metronome: this._metronomeOn,
      countInBars: this._countInBars,
    };
  }

  isHandMuted(hand: Hand): boolean {
    return this.muted.has(hand);
  }

  on<K extends keyof PlayerEvents>(event: K, listener: Listener<K>): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  /**
   * Add a track, such as a backing track, that plays in time with the music.
   * Returns a function that removes it again.
   */
  addTrack(track: BeatTrack): () => void {
    this.tracks.add(track);
    this.jumped = true;
    return () => {
      if (this.tracks.delete(track)) track.stopAll();
    };
  }

  // ---- transport -----------------------------------------------------------

  play(): void {
    if (this.isPlaying) return;
    const end = this._loop?.end ?? this.score.duration;
    if (this._state === 'ended' || this.restBeat >= end - EPSILON) this.restBeat = this._loop?.start ?? 0;

    const now = this.clock.currentTime;
    let startAt = now + this.startDelay;
    this.counting = null;
    if (this._countInBars > 0 && this.metronome) startAt = this.scheduleCountIn(startAt, this.restBeat, this._countInBars);
    this.anchor(this.restBeat, startAt);
    // Hand the first notes to the instrument before telling anyone it has started: listeners can be
    // slow (redrawing a screen), and the first notes are due only `startDelay` from now.
    const next: PlayerState = startAt > now + this.startDelay + EPSILON ? 'counting-in' : 'playing';
    this._state = next;
    this.ticker.start(() => this.tick(), this.interval);
    this.tick();
    if (this._state === next) this.emit('statechange', next);
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.restBeat = this.position;
    this.halt();
    this.setState('paused');
  }

  /** Stop and go back to the start of the loop, or of the piece. */
  stop(): void {
    this.halt();
    this.restBeat = this._loop?.start ?? 0;
    this.setState('stopped');
  }

  toggle(): void {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  /** Jump to a beat. Keeps playing if playing. */
  seek(beat: number): void {
    const target = clamp(beat, 0, this.score.duration);
    if (!this.isPlaying) {
      this.restBeat = target;
      if (this._state === 'ended') this.setState('paused');
      return;
    }
    this.silence();
    this.counting = null;
    this.anchor(target, this.clock.currentTime + this.startDelay);
    if (this._state === 'counting-in') this.setState('playing');
    this.tick();
  }

  /**
   * Let the music play only as far as `beat`, then wait there, still "playing", until the hold is
   * moved on or cleared with null. Notes on the hold beat itself wait too, so they sound with the
   * learner's. Notes already ringing carry on. This is how Wait mode makes the music wait for the
   * learner: hold at the note they are due to play, and move the hold on when they play it.
   */
  holdAt(beat: number | null, buffer = 0): void {
    // The same hold again (callers may set it every frame): nothing to change, and the music's easing towards
    // the stop must carry on, not start again at full speed.
    const next = beat === null ? null : clamp(beat, 0, this.score.duration);
    if (next === this.hold && (next === null || Math.abs(Math.max(0, buffer) - this.holdBuffer) < 1e-9)) return;
    const was = this.activeHold();
    const waiting = was !== null && this.waiting;
    // Moved on (or let go) while easing past the old hold: back to full speed from here.
    if (!waiting) this.setEase(1);
    this.hold = beat === null ? null : clamp(beat, 0, this.score.duration);
    this.holdBuffer = beat === null ? 0 : Math.max(0, buffer);
    // Waiting at the old hold and now free to go further: carry on from there, a moment from now.
    if (waiting && (this.hold === null || this.hold > was + EPSILON)) {
      this.ease = 1;
      this.anchor(was, this.clock.currentTime + this.startDelay);
      if (this._state === 'counting-in') this.setState('playing');
      this.tick();
    }
  }

  /** Jump to the start of a bar (0-based index into `score.measures`). */
  seekToBar(measureIndex: number): void {
    const m = this.score.measures[clamp(measureIndex, 0, this.score.measures.length - 1)];
    this.seek(m?.start ?? 0);
  }

  // ---- practice settings ---------------------------------------------------

  /** Practice speed: 1 is the written tempo, 0.5 half speed. Clamped to 0.1–2. */
  setSpeed(speed: number): void {
    const next = clamp(speed, MIN_SPEED, MAX_SPEED);
    if (next === this._speed) return;
    if (this.isPlaying && this.clock.currentTime >= this.anchorTime) {
      // Re-anchor at the current moment so the position doesn't jump.
      const now = this.clock.currentTime;
      const beat = this.beatAtTime(now);
      this._speed = next;
      this.anchorBeat = beat;
      this.anchorTime = now;
    } else {
      this._speed = next;
    }
    this.replan();
    this.changed();
  }

  /** Set speed from a tempo in quarter notes per minute, relative to the tempo written at the current position. */
  setTargetBpm(bpm: number): void {
    this.setSpeed(bpm / bpmAt(this.score, this.position));
  }

  /** Silence one hand, so the learner can play it while hearing the other. */
  setHandMuted(hand: Hand, muted: boolean): void {
    if (muted === this.muted.has(hand)) return;
    if (muted) this.muted.add(hand);
    else this.muted.delete(hand);
    this.replan();
    this.changed();
  }

  /**
   * Notes handed over late since last asked (heard late, or bunched up with others), and the worst by how much
   * (seconds); then start counting again. A busy device that can't keep the scheduler running shows here.
   */
  takeLateness(): { notes: number; worst: number } {
    const late = { notes: this.late.notes, worst: Math.round(this.late.worst * 1000) / 1000 };
    this.late = { notes: 0, worst: 0 };
    return late;
  }

  /**
   * Playing, and the speed or the hands heard changed: take back what was handed over to start from a moment
   * from now, and hand it over again as things now are. (Notes are handed over `lookahead` ahead, so without this
   * that much would play at the old speed, or in the old hands.)
   */
  private replan(): void {
    if (!this.isPlaying) return;
    const now = this.clock.currentTime;
    // Counting in, or a loop's next round still to come: from where the music (re)starts.
    const from = now < this.anchorTime ? this.anchorTime - 1e-4 : now + REPLAN_LEAD;
    const fromBeat = now < this.anchorTime ? this.anchorBeat : this.beatAtTime(from);
    if (fromBeat >= this.scheduledUntil - EPSILON) return;
    // Only when everything handed notes can take them back: otherwise they would be heard twice.
    if (!this.instrument.cancelFrom || (this.metronome && !this.metronome.cancelFrom) || [...this.tracks].some((t) => !t.cancelFrom)) return;
    this.instrument.cancelFrom?.(from);
    this.metronome?.cancelFrom?.(from);
    for (const track of this.tracks) track.cancelFrom?.(from);
    this.scheduledUntil = fromBeat;
    this.tick();
  }

  /** Loop between two beats. Playback jumps back to `start` on reaching `end`. */
  setLoop(start: number, end: number): void {
    const a = clamp(Math.min(start, end), 0, this.score.duration);
    const b = clamp(Math.max(start, end), 0, this.score.duration);
    if (b - a < EPSILON) return;
    if (this._loop && Math.abs(this._loop.start - a) < EPSILON && Math.abs(this._loop.end - b) < EPSILON) return;
    this._loop = { start: a, end: b };
    const pos = this.position;
    if (pos < a - EPSILON || pos >= b) this.seek(a);
    this.changed();
  }

  /** Loop whole bars, from the start of `fromIndex` to the end of `toIndex` (0-based, inclusive). */
  setLoopBars(fromIndex: number, toIndex: number): void {
    const measures = this.score.measures;
    const first = measures[clamp(Math.min(fromIndex, toIndex), 0, measures.length - 1)];
    const last = measures[clamp(Math.max(fromIndex, toIndex), 0, measures.length - 1)];
    if (first && last) this.setLoop(first.start, last.start + last.duration);
  }

  clearLoop(): void {
    if (!this._loop) return;
    this._loop = null;
    this.changed();
  }

  setMetronome(on: boolean): void {
    if (on === this._metronomeOn) return;
    this._metronomeOn = on;
    this.changed();
  }

  /** Bars of clicks before each time a loop comes round, so the learner can get ready. 0 (the default) goes straight round. */
  setLoopCountIn(bars: number): void {
    const next = Math.max(0, Math.floor(bars));
    if (next === this._loopCountInBars) return;
    this._loopCountInBars = next;
    this.changed();
  }

  /**
   * With true, the music ends at the loop's end (state `ended`) instead of going round, and Play starts
   * the loop again. Turn it on during a pass to make that pass the last, as Copy me does after the pupil's try.
   */
  setStopAtLoopEnd(on: boolean): void {
    this.stopAtLoopEnd = on;
  }

  get loopCountInBars(): number {
    return this._loopCountInBars;
  }

  /** Bars of metronome clicks before playback starts. 0 turns the count-in off. */
  setCountIn(bars: number): void {
    const next = Math.max(0, Math.floor(bars));
    if (next === this._countInBars) return;
    this._countInBars = next;
    this.changed();
  }

  /** Stop playback and release the timer. Call when the player is no longer needed. */
  dispose(): void {
    this.halt();
    this.tracks.clear();
    for (const set of Object.values(this.listeners)) set.clear();
  }

  // ---- scheduling ----------------------------------------------------------

  /** Hand everything due before now + lookahead to the instrument. Runs every `interval` ms. */
  private tick(): void {
    if (!this.isPlaying) return;
    const now = this.clock.currentTime;
    if (this._state === 'counting-in' && now >= this.anchorTime) {
      this.counting = null;
      this.setState('playing');
    }
    // A loop's lead-in: the end of the pass has been heard and the clicks have begun.
    if (this._state === 'playing' && this.counting && now >= this.counting.at && now < this.anchorTime) this.setState('counting-in');
    // Past the hold with a buffer: slow down as the stop comes nearer (the nearer, the slower), so the
    // music eases to a halt rather than stopping dead.
    if (this.hold !== null && this.holdBuffer > 0 && this._state === 'playing' && now >= this.anchorTime && this.wrapFrom === null) {
      const at = this.beatAtTime(now);
      if (at > this.hold) {
        const left = Math.max(0, this.hold + this.holdBuffer - at) / this.holdBuffer;
        const ease = Math.max(EASE_FLOOR, left);
        if (ease < this.ease - 0.04 || ease === EASE_FLOOR) this.setEase(ease);
      }
    }
    const horizon = now + this.lookahead;

    for (let guard = 0; guard < 1000; guard++) {
      const end = this._loop?.end ?? this.score.duration;
      const horizonBeat = horizon < this.anchorTime ? this.anchorBeat : this.beatAtTime(horizon);
      const active = this.activeHold();
      const hold = active !== null && active < end - EPSILON ? active : null;
      const windowEnd = Math.min(horizonBeat, end, hold ?? Infinity);
      if (windowEnd > this.scheduledUntil) {
        this.scheduleNotes(this.scheduledUntil, windowEnd, end);
        if (this._metronomeOn && this.metronome) this.scheduleClicks(this.scheduledUntil, windowEnd);
        this.scheduleTracks(this.scheduledUntil, windowEnd, end);
        this.scheduledUntil = windowEnd;
      }
      if (horizonBeat < end - EPSILON || hold !== null) return;

      if (this._loop && this.stopAtLoopEnd) {
        // One pass only: end at the loop's end instead of going round.
        if (now >= this.timeOfBeat(end)) {
          this.halt();
          this.restBeat = this._loop.start;
          this.setState('ended');
        }
        return;
      }
      if (this._loop) {
        const loop = this._loop;
        let at = this.timeOfBeat(loop.end);
        const wrapAt = at;
        if (this._loopCountInBars > 0 && this.metronome) at = this.scheduleCountIn(at, loop.start, this._loopCountInBars);
        this.anchor(loop.start, at);
        this.wrapFrom = loop.end;
        // Heard going round when the end of this pass is heard (see heardRound).
        this.wrapTimes.push(wrapAt);
        this.emit('loop', { ...loop });
        continue;
      }
      if (now >= this.timeOfBeat(end)) {
        this.halt();
        this.restBeat = this.score.duration;
        this.setState('ended');
      }
      return;
    }
  }

  private scheduleTracks(from: number, to: number, end: number): void {
    const jumped = this.jumped;
    this.jumped = false;
    for (const track of this.tracks) {
      track.schedule({ from, to, end, jumped, speed: this.rate, timeOfBeat: (beat) => this.timeOfBeat(beat) });
    }
  }

  private scheduleNotes(from: number, to: number, end: number): void {
    for (const n of this.score.notes) {
      if (n.start < from - EPSILON) continue;
      if (n.start >= to - EPSILON) break;
      if (this.muted.has(n.hand)) continue;
      const stop = Math.min(n.start + n.duration, end);
      const note: ScheduledNote = {
        id: n.id,
        midi: n.pitch.midi,
        velocity: n.velocity,
        time: this.timeOfBeat(n.start),
        duration: Math.max(MIN_NOTE_SECONDS, this.timeOfBeat(stop) - this.timeOfBeat(n.start)),
        hand: n.hand,
        ...(n.tap ? { tap: true } : {}),
      };
      const lag = this.clock.currentTime - note.time;
      if (lag > LATE_SECONDS) {
        this.late.notes++;
        this.late.worst = Math.max(this.late.worst, lag);
      }
      // An unpitched note (a click, a knock) is a tap, not a piano note.
      if (n.tap) this.metronome?.tap?.(note.time, note.velocity);
      else this.instrument.playNote(note);
      this.emit('note', note);
    }
  }

  private scheduleClicks(from: number, to: number): void {
    const measures = this.score.measures;
    for (let i = measureIndexAt(measures, from); i < measures.length; i++) {
      const m = measures[i]!;
      if (m.start >= to - EPSILON) break;
      const step = 4 / m.timeSignature.beatType;
      // Count beats from the end of a pickup bar so its clicks line up with the full bars.
      const offset = m.implicit || m.duration < (m.timeSignature.beats * step) - EPSILON ? m.duration % step : 0;
      for (let b = m.start + offset; b < m.start + m.duration - EPSILON; b += step) {
        if (b < from - EPSILON || b >= to - EPSILON) continue;
        // Silent while a note is held under a pause, so the click doesn't hurry it.
        if (this.score.holds?.some((h) => b > h.start + EPSILON && b < h.end - EPSILON)) continue;
        const beatNumber = Math.round((b - m.start - offset) / step);
        const accent = beatNumber === 0 && !m.implicit;
        this.metronome!.click(this.timeOfBeat(b), accent);
      }
    }
  }

  /** Schedule the count-in clicks starting at `at` and return when the music should start. */
  private scheduleCountIn(at: number, beat: number, bars: number): number {
    const m = this.score.measures[measureIndexAt(this.score.measures, beat)];
    const beats = m?.timeSignature.beats ?? 4;
    const step = 4 / (m?.timeSignature.beatType ?? 4);
    const clickSeconds = (step * 60) / bpmAt(this.score, beat) / this.rate;
    const total = bars * beats;
    this.counting = { at, seconds: clickSeconds, total, perBar: beats };
    for (let i = 0; i < total; i++) this.metronome!.click(at + i * clickSeconds, i % beats === 0);
    return at + total * clickSeconds;
  }

  // ---- time conversion -----------------------------------------------------

  private anchor(beat: number, time: number): void {
    // Going round again later than this was planned before this new place to play from: it won't happen now.
    if (this.wrapTimes.length) this.wrapTimes = this.wrapTimes.filter((t) => t <= time);
    // A new place to play from (a start, a seek, a loop coming round): full speed.
    this.ease = 1;
    this.anchorBeat = beat;
    this.anchorTime = time;
    this.scheduledUntil = beat;
    this.jumped = true;
    this.wrapFrom = null;
  }

  private timeOfBeat(beat: number): number {
    return this.anchorTime + (secondsAt(this.score, beat) - secondsAt(this.score, this.anchorBeat)) / this.rate;
  }

  private beatAtTime(time: number): number {
    return beatAt(this.score, secondsAt(this.score, this.anchorBeat) + (time - this.anchorTime) * this.rate);
  }

  /** The speed the music moves at now: the practice speed, eased while running on past a hold. */
  private get rate(): number {
    return this._speed * this.ease;
  }

  /** Change the easing, from the current moment, so the place doesn't jump. */
  private setEase(ease: number): void {
    if (Math.abs(ease - this.ease) < 1e-6) return;
    const now = this.clock.currentTime;
    if (this.isPlaying && now >= this.anchorTime && this.wrapFrom === null) {
      this.anchorBeat = this.beatAtTime(now);
      this.anchorTime = now;
    }
    this.ease = ease;
  }

  // ---- helpers -------------------------------------------------------------

  /**
   * Where the music stops for the hold (the hold, and any buffer past it), unless the hold is behind where
   * playback started from (as just before a loop comes round).
   */
  private activeHold(): number | null {
    if (this.hold === null) return null;
    const stop = Math.min(this.score.duration, this.hold + this.holdBuffer);
    return stop >= this.anchorBeat - EPSILON ? stop : null;
  }

  private halt(): void {
    this.counting = null;
    this.ticker.stop();
    this.silence();
  }

  private silence(): void {
    this.instrument.stopAll();
    this.metronome?.stopAll?.();
    for (const track of this.tracks) track.stopAll();
  }

  private setState(state: PlayerState): void {
    if (state === this._state) return;
    this._state = state;
    this.emit('statechange', state);
  }

  private changed(): void {
    this.emit('change', this.settings);
  }

  private emit<K extends keyof PlayerEvents>(event: K, value: PlayerEvents[K]): void {
    for (const listener of this.listeners[event]) listener(value);
  }
}

function measureIndexAt(measures: Measure[], beat: number): number {
  let index = 0;
  for (let i = 0; i < measures.length; i++) {
    if (measures[i]!.start <= beat + EPSILON) index = i;
    else break;
  }
  return index;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function intervalTicker(): Ticker {
  let handle: ReturnType<typeof setInterval> | undefined;
  return {
    start(callback, intervalMs) {
      if (handle !== undefined) clearInterval(handle);
      handle = setInterval(callback, intervalMs);
    },
    stop() {
      if (handle !== undefined) clearInterval(handle);
      handle = undefined;
    },
  };
}
