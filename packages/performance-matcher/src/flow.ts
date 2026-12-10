import type { Hand, NoteEvent, Score } from '@pianomg/score-model';
import type { Grade, HeardNote, NoteResult } from './types.js';

/** How close in time, in seconds, a note must be for each grade. Anything further off is a wrong note. */
export interface TimingWindows {
  perfect: number;
  good: number;
  /** The widest a note can be and still count, as early or late. */
  ok: number;
  /**
   * At slow speeds, the early/late limit grows to at least this fraction of a beat, so a slow beat
   * isn't held to a fast beat's limit. 0 keeps it at `ok` seconds.
   */
  okBeats: number;
}

/** Forgiving defaults for beginners: up to 0.3 s or a third of a beat early or late, whichever is more. */
export const BEGINNER_WINDOWS: TimingWindows = { perfect: 0.08, good: 0.16, ok: 0.3, okBeats: 1 / 3 };

export interface FlowOptions {
  hands?: readonly Hand[];
  windows?: Partial<TimingWindows>;
  /** Ignore heard notes less certain than this, 0 to 1. Default 0.5. */
  minConfidence?: number;
  /**
   * Extra allowance in seconds by source, added to every window. A microphone needs more,
   * since listening takes time and its delay varies. Default `{ mic: 0.08 }`.
   */
  slack?: Record<string, number>;
  /**
   * True while the music has stopped to wait for the player ("wait for me"). A note that was due by then counts as
   * late however close the music's position is, because the music waited for it.
   */
  waiting?: () => boolean;
  /**
   * Which inputs' key releases are judged, by `HeardNote.source`. Default: a digital piano (`midi`) only. A
   * microphone can only guess when a note stops, and screen keys are tapped.
   */
  holds?: (source: string | undefined) => boolean;
}

/** Notes this long or longer (in beats) have their length judged: a minim played as a crotchet isn't right. */
export const HOLD_FROM_BEATS = 1.5;
/** Held for this share of its written length or more: long enough. */
const HOLD_FULL = 0.75;
/** Below this share: cut off very early. Between the two: a little short. */
const HOLD_CUT = 0.45;

/** How long a note was held, as a share of its written length, judged. */
export function holdVerdict(heldBeats: number, writtenBeats: number): 'full' | 'short' | 'cut' {
  const share = writtenBeats > 0 ? heldBeats / writtenBeats : 1;
  return share >= HOLD_FULL ? 'full' : share >= HOLD_CUT ? 'short' : 'cut';
}

/**
 * How the music's beats line up with the clock while it plays, so a note heard at a time can
 * be placed in the score. `playerTimeline` builds one from a `@pianomg/practice-player` PracticePlayer.
 */
export interface Timeline {
  /** The beat being played at a page-clock time in seconds. */
  beatAt(time: number): number;
  /** Seconds per beat at the moment, at the practice speed. */
  secondsPerBeat(): number;
}

/** The parts of a PracticePlayer `playerTimeline` reads. */
export interface PlayerClock {
  readonly position: number;
  readonly tempo: { currentBpm: number };
  /** Seconds the device's sound takes to be heard, if the player knows (PracticePlayer does). */
  soundDelay?: () => number;
}

/**
 * A timeline from a player. `now` must be the clock heard notes use: `performance.now() / 1000` by default.
 * The player's own audio clock is different, so this converts by asking "where is the player right now?".
 */
export function playerTimeline(
  player: PlayerClock,
  now: () => number = () => performance.now() / 1000,
  soundDelay: () => number = () => player.soundDelay?.() ?? 0,
): Timeline {
  const spb = () => 60 / Math.max(1, player.tempo.currentBpm);
  return {
    // Where the music was, as heard, when the note was played: the pupil plays with what they hear, and the sound
    // takes `soundDelay` seconds to leave the device's speaker.
    beatAt: (time) => player.position - (now() - time + soundDelay()) / spb(),
    secondsPerBeat: spb,
  };
}

/**
 * Flow mode: scores playing along at tempo. Each expected note is matched once to the closest
 * heard note of the same pitch inside the timing window. Heard notes that match nothing are wrong
 * notes; expected notes whose window has passed are missed.
 *
 * Call `heard()` for each note, `update()` regularly (each animation frame) so misses are noticed,
 * and `newPass()` when playback loops back so the bars can be played again.
 */
export class FlowScorer {
  readonly score: Score;
  private readonly expected: NoteEvent[];
  private readonly windows: TimingWindows;
  private readonly minConfidence: number;
  private readonly slack: Record<string, number>;
  private matched = new Set<string>();
  /** Notes played (not just settled as missed), so playing one twice is still a wrong note. */
  private played = new Set<string>();
  private _results: NoteResult[] = [];
  private listeners = new Set<(result: NoteResult) => void>();
  private readonly waiting: () => boolean;
  private readonly judgesHolds: (source: string | undefined) => boolean;
  /** Right notes being held, by key: their result, and where the note's written length ends. */
  private holding = new Map<number, { result: NoteResult; note: NoteEvent }>();
  /** Notes let go while the sustain pedal was down: held until it comes up. */
  private pedalled: Array<{ result: NoteResult; note: NoteEvent }> = [];
  private pedalDown = false;
  private holdListeners = new Set<(result: NoteResult) => void>();

  constructor(
    score: Score,
    private readonly timeline: Timeline,
    options: FlowOptions = {},
  ) {
    this.score = score;
    const hands = new Set(options.hands ?? ['right', 'left']);
    // A key shared by two voices (one notehead with two stems) is played once, so expect it once.
    const seen = new Set<string>();
    this.expected = score.notes.filter((n) => {
      if (n.grace || !hands.has(n.hand)) return false;
      const key = `${n.hand}:${n.pitch.midi}:${n.start.toFixed(4)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    this.windows = { ...BEGINNER_WINDOWS, ...options.windows };
    this.minConfidence = options.minConfidence ?? 0.5;
    this.slack = { mic: 0.08, ...options.slack };
    this.waiting = options.waiting ?? (() => false);
    this.judgesHolds = options.holds ?? ((source) => source === 'midi');
  }

  /** Be told each time a held note is settled (let go, or held to its end): `result.hold` says how it went. */
  onHold(listener: (result: NoteResult) => void): () => void {
    this.holdListeners.add(listener);
    return () => this.holdListeners.delete(listener);
  }

  /** A key let go. Settles how long its note was held, unless the sustain pedal is down (then when it comes up). */
  release(note: HeardNote): NoteResult | null {
    const held = this.holding.get(note.midi);
    if (!held) return null;
    this.holding.delete(note.midi);
    if (this.pedalDown) {
      this.pedalled.push(held);
      return null;
    }
    return this.settleHold(held, this.timeline.beatAt(note.time));
  }

  /** The sustain pedal: notes let go while it's down are held until it comes up. */
  pedal(down: boolean, time: number): void {
    this.pedalDown = down;
    if (down) return;
    const at = this.timeline.beatAt(time);
    for (const held of this.pedalled.splice(0)) this.settleHold(held, at);
  }

  private settleHold(held: { result: NoteResult; note: NoteEvent }, at: number): NoteResult {
    const { result, note } = held;
    const end = note.start + note.duration;
    const to = Math.min(at, end);
    result.hold = { from: result.hold?.from ?? note.start, to, verdict: holdVerdict(to - note.start, note.duration) };
    for (const listener of this.holdListeners) listener(result);
    return result;
  }

  /**
   * For "wait for me": the earliest expected note from `from` on that hasn't been played (or settled), where the
   * music should wait, and the start of the next expected note after it. Null when there's nothing left.
   */
  due(from: number): { beat: number; next: number | null } | null {
    let beat: number | null = null;
    for (const n of this.expected) {
      if (n.start < from - 1e-9) continue;
      if (beat === null) {
        if (!this.matched.has(n.id)) beat = n.start;
      } else if (n.start > beat + 1e-6) return { beat, next: n.start };
    }
    return beat === null ? null : { beat, next: null };
  }

  /**
   * How far past a due note the music may run on, in beats, before it waits: inside the early/late limit, so a note
   * the music waits for is never called missed while it waits, and one played within it is timed as usual.
   */
  waitBuffer(): number {
    const spb = this.timeline.secondsPerBeat();
    return (0.9 * this.okSeconds(spb)) / spb;
  }

  /** Every result so far, in the order they were decided. */
  get results(): NoteResult[] {
    return [...this._results];
  }

  /** Listen for each result as it is decided, to show it straight away. */
  onResult(listener: (result: NoteResult) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  heard(note: HeardNote): NoteResult | null {
    if (note.type === 'off' || (note.confidence ?? 1) < this.minConfidence) return null;
    const spb = this.timeline.secondsPerBeat();
    const beat = this.timeline.beatAt(note.time);
    const extra = this.slack[note.source ?? ''] ?? 0;
    const ok = this.okSeconds(spb);
    const okBeats = (ok + extra) / spb;
    let best: NoteEvent | undefined;
    let bestDistance = Infinity;
    for (const n of this.expected) {
      if (n.start > beat + okBeats) break; // sorted by start
      if (n.pitch.midi !== note.midi || this.matched.has(n.id)) continue;
      const distance = Math.abs(n.start - beat);
      if (distance <= okBeats && distance < bestDistance) {
        best = n;
        bestDistance = distance;
      }
    }
    if (!best) {
      const wrong: NoteResult = { grade: 'wrong', midi: note.midi, measureIndex: measureAt(this.score, beat), beat };
      // The right key, a little too early or late (up to a beat beyond the limit): say so, and don't count it against them twice.
      const near = this.expected.find((n) => n.pitch.midi === note.midi && !this.played.has(n.id) && Math.abs(n.start - beat) <= okBeats + 1);
      if (near) wrong.rightKey = beat < near.start ? 'early' : 'late';
      return this.record(wrong);
    }
    this.matched.add(best.id);
    this.played.add(best.id);
    const offset = (beat - best.start) * spb;
    // The music stopped to wait for this note: it was late, whatever the position says.
    const waitedFor = this.waiting() && best.start <= beat + 1e-6;
    // A long note (from a dotted crotchet) on an input whose releases can be trusted: how long it's held is judged too.
    const judged = best.duration >= HOLD_FROM_BEATS - 1e-9 && !best.articulations.some((a) => a.startsWith('stacc') || a === 'spiccato') && this.judgesHolds(note.source);
    const result: NoteResult = {
      grade: waitedFor ? 'late' : grade(offset, this.windows, extra),
      midi: note.midi,
      measureIndex: best.measureIndex,
      noteId: best.id,
      offset,
      beat: best.start,
      ...(judged ? { hold: { from: Math.max(beat, best.start), to: null } } : {}),
    };
    if (judged) this.holding.set(note.midi, { result, note: best });
    return this.record(result);
  }

  /** Mark notes whose window has passed as missed. `beat` defaults to now on the timeline. */
  update(beat = this.timeline.beatAt(performance.now() / 1000)): NoteResult[] {
    // Wait out the widest allowance (a microphone's), so a late note heard by one isn't called missed first.
    const spb = this.timeline.secondsPerBeat();
    const okBeats = (this.okSeconds(spb) + this.maxSlack) / spb;
    // Still held at the end of its written length: held in full.
    for (const [midi, held] of this.holding) {
      if (held.note.start + held.note.duration > beat) continue;
      this.holding.delete(midi);
      this.settleHold(held, held.note.start + held.note.duration);
    }
    const missed: NoteResult[] = [];
    for (const n of this.expected) {
      if (n.start + okBeats >= beat) break;
      if (this.matched.has(n.id)) continue;
      this.matched.add(n.id);
      missed.push(this.record({ grade: 'missed', midi: n.pitch.midi, measureIndex: n.measureIndex, noteId: n.id, beat: n.start }));
    }
    return missed;
  }

  /**
   * Playback looped back: settle the bars just played, then let notes from `start` to `end`
   * be played again. Results from earlier passes are kept.
   */
  newPass(start: number, end: number): void {
    // Settle every note before the loop end (those notes can't be played any more this pass).
    const spb = this.timeline.secondsPerBeat();
    this.update(end + (this.okSeconds(spb) + this.maxSlack) / spb - 1e-6);
    for (const n of this.expected) if (n.start >= start - 1e-9 && n.start < end) { this.matched.delete(n.id); this.played.delete(n.id); }
  }

  /** Stop following holds of notes from `from` on (played again from there). */
  private forgetHolds(from: number) {
    for (const [midi, held] of this.holding) if (held.note.start >= from) this.holding.delete(midi);
    this.pedalled = this.pedalled.filter((h) => h.note.start < from);
  }

  /**
   * The music went back to `beat` (back to the start, a tap on an earlier bar, or Play again
   * after the end): notes from there on can be played again, and what was played from there on
   * before is forgotten, so the new attempt is scored afresh. Without this, every note already
   * played would stay used up and anything played again would count as a wrong note.
   */
  rewind(beat: number): void {
    const from = beat - 1e-6;
    for (const n of this.expected) if (n.start >= from) { this.matched.delete(n.id); this.played.delete(n.id); }
    this._results = this._results.filter((r) => r.beat < from);
    this.forgetHolds(from);
  }

  /** Settle everything still open, at the end of a run. */
  finish(): NoteResult[] {
    return this.update(Infinity);
  }

  /** The early/late limit in seconds at the current speed. */
  private okSeconds(spb: number): number {
    return Math.max(this.windows.ok, this.windows.okBeats * spb);
  }

  private get maxSlack(): number {
    return Math.max(0, ...Object.values(this.slack));
  }

  private record(result: NoteResult): NoteResult {
    this._results.push(result);
    for (const listener of this.listeners) listener(result);
    return result;
  }
}

function grade(offset: number, w: TimingWindows, extra: number): Grade {
  const d = Math.abs(offset);
  if (d <= w.perfect + extra) return 'perfect';
  if (d <= w.good + extra) return 'good';
  return offset < 0 ? 'early' : 'late';
}

function measureAt(score: Score, beat: number): number {
  let index = 0;
  for (const m of score.measures) {
    if (m.start <= beat + 1e-9) index = m.index;
    else break;
  }
  return index;
}
