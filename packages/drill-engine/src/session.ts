import { ItemGenerator, type DrillItem, type Selection, type WeightedShape } from './generator.js';
import { distance, nameOfPlayed, type DrillNote } from './notes.js';
import { percentile, type Random } from './random.js';
import { StatsBook } from './stats.js';
import { summarise, type DrillSummary } from './summary.js';

/** A key the learner pressed. `@pianomg/midi-input` and `@pianomg/mic-input` note events fit as they are. */
export interface PlayedNote {
  midi: number;
  /** Seconds on the same clock as `now` passed to the session (the page clock, `performance.now() / 1000`). */
  time: number;
  /** Note-offs are ignored. */
  type?: 'on' | 'off';
  /** 0 to 1. Default 1. */
  confidence?: number;
  /** "midi", "mic", "keyboard", "screen"… */
  source?: string;
}

/**
 * Whether the octave must be right.
 * - `strict`: the exact key.
 * - `lenient`: the right letter in any octave counts (the slip is still recorded).
 * - `lenient-low`: strict, except lenient for notes below C3, where microphones mishear octaves.
 */
export type OctaveRule = 'strict' | 'lenient' | 'lenient-low';

/**
 * Time pressure.
 * - `untimed`: take as long as needed.
 * - `limit`: a fixed number of seconds for each note.
 * - `adaptive`: starts at `start` seconds, then follows the learner. The limit is set so they would
 *   have beaten it about four times in five recently (times `factor`; under 1 pushes harder),
 *   never below `min` or above `max`. As they speed up, it tightens with them.
 */
export type Timing =
  | { mode: 'untimed' }
  | { mode: 'limit'; seconds: number }
  | { mode: 'adaptive'; start: number; min: number; max: number; factor: number };

export interface JudgeSettings {
  octave: OctaveRule;
  /**
   * A different octave rule when notes come from a microphone. Default `lenient`: microphones
   * often hear a piano note an octave out, and learners rarely play the wrong octave, so a
   * strict rule would mostly mark right notes wrong. Octave drills set it to `strict`.
   */
  micOctave?: OctaveRule;
  /** Wrong keys allowed per note before it counts as missed and the answer is shown. `Infinity` to keep trying. */
  retries: number;
  /** Notes heard with less confidence than this are ignored. Default 0.5. */
  minConfidence: number;
  /**
   * Anti-mashing: `wrong` wrong keys within `within` seconds stops listening for `cooldown`
   * seconds, so careful reading always beats prodding at keys. `null` to turn off.
   */
  fizzle: { wrong: number; within: number; cooldown: number } | null;
  /** Seconds within which a chord's notes count as together. Default 0.15. */
  chordWindow: number;
}

/** When the drill ends: whichever comes first. With none set, it runs until `finish()`. */
export interface EndCondition {
  items?: number;
  /** Checked between items, so the last item is always finished. */
  seconds?: number;
  /** Wrong keys plus timeouts. */
  mistakes?: number;
}

export interface DrillSettings {
  pool: readonly DrillNote[];
  /** A key signature (sharps positive, flats negative): notes are asked as read in the key. */
  key?: number;
  shapes?: readonly WeightedShape[];
  selection?: Selection;
  focus?: number;
  timing?: Timing;
  /**
   * Runs are played to a steady beat, the time limit apart: each note of a run falls due a beat
   * after the one before was due, however early it was played, so the learner reads ahead and
   * keeps going. A note that misses its beat is passed over (a `lapse`) and the run carries on.
   */
  beat?: boolean;
  judge?: Partial<JudgeSettings>;
  end?: EndCondition;
  /** The learner's record. Updated as the drill goes, and used to pick weak notes. */
  stats?: StatsBook;
  /** Default `Math.random`. Pass `seededRandom(n)` for repeatable drills. */
  random?: Random;
  /** Wall-clock time in milliseconds, for the learner's record. Default `Date.now`. */
  clock?: () => number;
}

export const DEFAULT_JUDGE: JudgeSettings = {
  octave: 'strict',
  micOctave: 'lenient',
  retries: Infinity,
  minConfidence: 0.5,
  fizzle: null,
  chordWindow: 0.15,
};

/** What happened to one note of an item. */
export interface NoteOutcome {
  note: DrillNote;
  firstTry: boolean;
  correct: boolean;
  timedOut: boolean;
  /** Seconds from when the note was due (the prompt, or the previous note) to the right key. */
  reaction: number | null;
  /** Accepted under a lenient octave rule, but in the wrong octave. */
  octaveSlip: boolean;
}

export interface WrongKey {
  /** Which note of the item it was meant to be. */
  noteIndex: number;
  expected: DrillNote;
  midi: number;
  /** A name for what was played, spelled near the expected note, such as "E4". */
  played: string;
  time: number;
  steps: number;
  semitones: number;
  wrongOctave: boolean;
}

/**
 * - `clean`: every note right first time.
 * - `recovered`: every note found, after at least one wrong key.
 * - `missed`: too many wrong keys; the answer was shown.
 * - `timeout`: time ran out.
 */
export type ItemOutcome = 'clean' | 'recovered' | 'missed' | 'timeout';

export interface ItemResult {
  index: number;
  item: DrillItem;
  outcome: ItemOutcome;
  promptTime: number;
  endTime: number;
  /** Seconds allowed per note, or null when untimed. */
  limit: number | null;
  notes: NoteOutcome[];
  wrong: WrongKey[];
}

export type IgnoreReason = 'note-off' | 'unsure' | 'cooldown' | 'before-prompt' | 'not-asking';

export interface DrillEvents {
  /** A new item to show. `limit` is seconds per note, or null when untimed. */
  prompt: { index: number; item: DrillItem; limit: number | null; time: number };
  /** A right key. */
  hit: { item: DrillItem; noteIndex: number; note: DrillNote; reaction: number; octaveSlip: boolean; firstTry: boolean };
  /** A wrong key. `retriesLeft` is Infinity when there is no limit. */
  wrong: WrongKey & { item: DrillItem; retriesLeft: number };
  /** On the beat (`DrillSettings.beat`): a note of a run missed its beat and was passed over. */
  lapse: { item: DrillItem; noteIndex: number; note: DrillNote };
  /** Too many wrong keys too quickly: keys are ignored until `until`. */
  fizzle: { until: number };
  /** A key that was not judged, and why. */
  ignored: { note: PlayedNote; reason: IgnoreReason };
  /** An item is over. Show feedback, then call `next(now)`. */
  itemDone: ItemResult;
  /** The drill is over. */
  finished: DrillSummary;
}

type Listener<K extends keyof DrillEvents> = (value: DrillEvents[K]) => void;

export type DrillState = 'ready' | 'asking' | 'between' | 'finished';

/**
 * One drill: asks items one by one, judges what is played, records the results.
 *
 * It does no drawing, sound or timing of its own. The app shows `prompt`s, passes every
 * key to `heard()`, calls `tick(now)` regularly (each animation frame is fine) for time limits,
 * and calls `next(now)` after showing each `itemDone`'s feedback.
 *
 * ```ts
 * const drill = new DrillSession({ pool: NOTE_SETS.landmarks(), end: { items: 20 } });
 * drill.on('prompt', ({ item }) => showOnStave(item.notes));
 * drill.on('itemDone', (r) => { showFeedback(r); setTimeout(() => drill.next(now()), 800); });
 * input.on('note', (n) => drill.heard(n));
 * drill.start(now());
 * ```
 */
export class DrillSession {
  readonly settings: Required<Omit<DrillSettings, 'stats' | 'judge' | 'focus' | 'shapes' | 'random' | 'clock'>> & {
    judge: JudgeSettings;
  };
  readonly stats: StatsBook;
  readonly results: ItemResult[] = [];
  /** Every key received, judged or not, for replaying or re-scoring later. */
  readonly heardLog: PlayedNote[] = [];
  fizzles = 0;

  private readonly generator: ItemGenerator;
  private readonly clock: () => number;
  private readonly listeners = new Map<keyof DrillEvents, Set<(value: never) => void>>();
  private _state: DrillState = 'ready';
  private startTime = 0;
  private current: {
    index: number;
    item: DrillItem;
    promptTime: number;
    limit: number | null;
    noteIndex: number;
    dueFrom: number;
    /** When the last note was played (or the prompt), for the time each note took on the beat. */
    lastPlayed: number;
    wrongForNote: number;
    notes: NoteOutcome[];
    wrong: WrongKey[];
    chordHeld: Map<number, number>;
  } | null = null;
  private recentWrong: number[] = [];
  private cooldownUntil = -Infinity;
  private recentReactions: number[] = [];
  private mistakes = 0;

  constructor(settings: DrillSettings) {
    this.settings = {
      pool: settings.pool,
      selection: settings.selection ?? 'shuffle',
      timing: settings.timing ?? { mode: 'untimed' },
      judge: { ...DEFAULT_JUDGE, ...settings.judge },
      end: settings.end ?? {},
      beat: settings.beat ?? false,
      key: settings.key ?? 0,
    };
    this.stats = settings.stats ?? new StatsBook();
    this.clock = settings.clock ?? Date.now;
    this.generator = new ItemGenerator({
      pool: settings.pool,
      key: this.settings.key,
      shapes: settings.shapes,
      selection: this.settings.selection,
      focus: settings.focus,
      stats: this.stats,
      random: settings.random ?? Math.random,
      now: this.clock,
    });
    if (this.settings.timing.mode === 'adaptive') {
      // Start from the learner's record, if there is one, so the limit doesn't begin too easy.
      const known = this.stats.readiness(settings.pool).typicalSpeed;
      if (known !== null) this.recentReactions.push(known);
    }
  }

  get state(): DrillState {
    return this._state;
  }

  /** The item being asked, and which of its notes is due. */
  get asking(): { item: DrillItem; noteIndex: number; promptTime: number; limit: number | null } | null {
    if (this._state !== 'asking' || !this.current) return null;
    const { item, noteIndex, promptTime, limit } = this.current;
    return { item, noteIndex, promptTime, limit };
  }

  /** Seconds left for the note that is due, or null when untimed or not asking. Useful for a heat bar. */
  timeLeft(now: number): number | null {
    const c = this.current;
    if (this._state !== 'asking' || !c || c.limit === null) return null;
    return Math.max(0, c.limit - (now - c.dueFrom));
  }

  /** Keys are being ignored after a fizzle until this time. */
  get cooledUntil(): number {
    return this.cooldownUntil;
  }

  on<K extends keyof DrillEvents>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(listener as (value: never) => void);
    return () => set.delete(listener as (value: never) => void);
  }

  start(now: number): void {
    if (this._state !== 'ready') return;
    this.startTime = now;
    this._state = 'between';
    this.next(now);
  }

  /** Ask the next item, or finish if the drill is over. */
  next(now: number): void {
    if (this._state !== 'between') return;
    const end = this.settings.end;
    if (
      (end.items !== undefined && this.results.length >= end.items) ||
      (end.seconds !== undefined && now - this.startTime >= end.seconds) ||
      (end.mistakes !== undefined && this.mistakes >= end.mistakes)
    ) {
      this.finish(now);
      return;
    }
    const item = this.generator.next();
    const limit = this.currentLimit();
    this.current = {
      index: this.results.length,
      item,
      promptTime: now,
      limit,
      noteIndex: 0,
      dueFrom: now,
      lastPlayed: now,
      wrongForNote: 0,
      notes: item.notes.map((note) => ({ note, firstTry: true, correct: false, timedOut: false, reaction: null, octaveSlip: false })),
      wrong: [],
      chordHeld: new Map(),
    };
    this._state = 'asking';
    this.emit('prompt', { index: this.current.index, item, limit, time: now });
  }

  /** Pass every key the learner plays. */
  heard(note: PlayedNote): void {
    this.heardLog.push(note);
    if (note.type === 'off') return this.emit('ignored', { note, reason: 'note-off' });
    const c = this.current;
    if (this._state !== 'asking' || !c) return this.emit('ignored', { note, reason: 'not-asking' });
    if ((note.confidence ?? 1) < this.settings.judge.minConfidence) return this.emit('ignored', { note, reason: 'unsure' });
    if (note.time < this.cooldownUntil) return this.emit('ignored', { note, reason: 'cooldown' });
    // Allow a little for clocks that disagree, but not keys pressed for the previous item.
    if (note.time < c.promptTime - 0.05) return this.emit('ignored', { note, reason: 'before-prompt' });
    if (this.timedOut(note.time)) {
      this.tick(note.time);
      return;
    }
    if (c.item.shape === 'chord') this.judgeChord(note);
    else this.judgeNext(note);
  }

  /** Call regularly with the current time, so time limits run out. */
  tick(now: number): void {
    const c = this.current;
    if (this._state !== 'asking' || !c || !this.timedOut(now)) return;
    // On the beat, a late note is passed over and the run carries on with the next.
    if (this.settings.beat && c.item.shape !== 'chord' && c.limit !== null && c.noteIndex < c.item.notes.length - 1) {
      const outcome = c.notes[c.noteIndex]!;
      outcome.timedOut = true;
      outcome.firstTry = false;
      this.recentReactions.push(c.limit * 1.3);
      this.mistakes++;
      this.emit('lapse', { item: c.item, noteIndex: c.noteIndex, note: outcome.note });
      c.noteIndex++;
      c.dueFrom += c.limit;
      c.wrongForNote = 0;
      return this.tick(now);
    }
    const due = c.item.shape === 'chord' ? c.notes.filter((n) => !n.correct) : [c.notes[c.noteIndex]!];
    for (const outcome of due) {
      outcome.timedOut = true;
      outcome.firstTry = false;
    }
    // Count a timeout as slower than the limit. Learning only from notes that beat the clock
    // would tighten it every time, until nothing could.
    if (c.limit !== null) this.recentReactions.push(c.limit * 1.3);
    this.mistakes++;
    this.endItem('timeout', now);
  }

  /** End the drill now (for example, the learner leaves). */
  finish(now: number): DrillSummary {
    if (this._state === 'asking') this.current = null;
    const summary = this.summary(now);
    if (this._state !== 'finished') {
      this._state = 'finished';
      this.emit('finished', summary);
    }
    return summary;
  }

  summary(now: number): DrillSummary {
    return summarise(this.results, {
      duration: now - this.startTime,
      fizzles: this.fizzles,
      slow: this.stats.slow,
      fluent: this.stats.fluent,
    });
  }

  private timedOut(now: number): boolean {
    const c = this.current;
    return !!c && c.limit !== null && now - c.dueFrom > c.limit;
  }

  private currentLimit(): number | null {
    const timing = this.settings.timing;
    if (timing.mode === 'untimed') return null;
    if (timing.mode === 'limit') return timing.seconds;
    const usual = percentile(this.recentReactions.slice(-10), 0.8);
    if (usual === null) return timing.start;
    return Math.min(timing.max, Math.max(timing.min, usual * timing.factor));
  }

  private octaveRule(source: string | undefined): OctaveRule {
    const j = this.settings.judge;
    return source === 'mic' ? (j.micOctave ?? j.octave) : j.octave;
  }

  /** 'exact', 'octave' (accepted as a slip) or null (wrong). */
  private matches(expected: DrillNote, played: PlayedNote): 'exact' | 'octave' | null {
    if (played.midi === expected.pitch.midi) return 'exact';
    const sameLetter = (played.midi - expected.pitch.midi) % 12 === 0;
    if (!sameLetter) return null;
    const rule = this.octaveRule(played.source);
    if (rule === 'lenient' || (rule === 'lenient-low' && expected.pitch.midi < 48)) return 'octave';
    return null;
  }

  private judgeNext(played: PlayedNote) {
    const c = this.current!;
    const expected = c.item.notes[c.noteIndex]!;
    const match = this.matches(expected, played);
    if (!match) return this.wrongKey(played, c.noteIndex, expected);
    const outcome = c.notes[c.noteIndex]!;
    outcome.correct = true;
    outcome.octaveSlip = match === 'octave';
    // On the beat, a note's time is since the last one played: reading ahead counts as quick.
    outcome.reaction = Math.max(0, played.time - (this.settings.beat ? c.lastPlayed : c.dueFrom));
    this.recentReactions.push(outcome.reaction);
    this.emit('hit', { item: c.item, noteIndex: c.noteIndex, note: expected, reaction: outcome.reaction, octaveSlip: outcome.octaveSlip, firstTry: outcome.firstTry });
    c.noteIndex++;
    c.lastPlayed = played.time;
    c.dueFrom = this.settings.beat && c.limit !== null ? c.dueFrom + c.limit : played.time;
    c.wrongForNote = 0;
    if (c.noteIndex >= c.item.notes.length) this.endItem(c.notes.every((n) => n.firstTry) ? 'clean' : 'recovered', played.time);
  }

  private judgeChord(played: PlayedNote) {
    const c = this.current!;
    const index = c.item.notes.findIndex((n) => this.matches(n, played) !== null);
    if (index < 0) {
      // Measure the wrong key against the nearest chord note.
      const nearest = c.item.notes.reduce((best, n) =>
        Math.abs(n.pitch.midi - played.midi) < Math.abs(best.pitch.midi - played.midi) ? n : best,
      );
      return this.wrongKey(played, c.item.notes.indexOf(nearest), nearest);
    }
    // Forget notes from too long ago: a chord's notes come together.
    for (const [i, t] of c.chordHeld) if (played.time - t > this.settings.judge.chordWindow) c.chordHeld.delete(i);
    c.chordHeld.set(index, played.time);
    const outcome = c.notes[index]!;
    outcome.octaveSlip = this.matches(outcome.note, played) === 'octave';
    if (c.chordHeld.size < c.item.notes.length) return;
    const first = Math.min(...c.chordHeld.values());
    const reaction = Math.max(0, first - c.dueFrom);
    c.notes.forEach((n, i) => {
      n.correct = true;
      n.reaction = reaction;
      this.emit('hit', { item: c.item, noteIndex: i, note: n.note, reaction, octaveSlip: n.octaveSlip, firstTry: n.firstTry });
    });
    this.recentReactions.push(reaction);
    this.endItem(c.notes.every((n) => n.firstTry) ? 'clean' : 'recovered', played.time);
  }

  private wrongKey(played: PlayedNote, noteIndex: number, expected: DrillNote) {
    const c = this.current!;
    const d = distance(expected.pitch, played.midi);
    const wrong: WrongKey = {
      noteIndex,
      expected,
      midi: played.midi,
      played: nameOfPlayed(expected.pitch, played.midi, this.settings.key < 0),
      time: played.time,
      ...d,
    };
    c.wrong.push(wrong);
    this.mistakes++;
    if (c.item.shape === 'chord') c.notes.forEach((n) => (n.firstTry = false));
    else c.notes[noteIndex]!.firstTry = false;
    c.wrongForNote++;
    const retries = this.settings.judge.retries;
    this.emit('wrong', { ...wrong, item: c.item, retriesLeft: Math.max(0, retries - c.wrongForNote) });

    const fizzle = this.settings.judge.fizzle;
    if (fizzle) {
      this.recentWrong = [...this.recentWrong.filter((t) => played.time - t <= fizzle.within), played.time];
      if (this.recentWrong.length >= fizzle.wrong) {
        this.recentWrong = [];
        this.cooldownUntil = played.time + fizzle.cooldown;
        this.fizzles++;
        this.emit('fizzle', { until: this.cooldownUntil });
        // A cooldown shouldn't also eat the time limit.
        if (c.limit !== null) c.dueFrom += fizzle.cooldown;
      }
    }
    if (c.wrongForNote > retries) this.endItem('missed', played.time);
  }

  private endItem(outcome: ItemOutcome, now: number) {
    const c = this.current!;
    const result: ItemResult = {
      index: c.index,
      item: c.item,
      outcome,
      promptTime: c.promptTime,
      endTime: now,
      limit: c.limit,
      notes: c.notes,
      wrong: c.wrong,
    };
    const when = this.clock();
    c.notes.forEach((n, i) => {
      // Notes after the one that was missed or timed out were never reached: don't record them.
      if (c.item.shape !== 'chord' && !n.correct && !n.timedOut && i > c.noteIndex) return;
      this.stats.record(
        n.note.key,
        { firstTry: n.firstTry && n.correct, correct: n.correct, timedOut: n.timedOut, reaction: n.reaction, wrong: c.wrong.filter((w) => w.noteIndex === i).map((w) => w.played) },
        when,
      );
    });
    this.results.push(result);
    this.current = null;
    this._state = 'between';
    this.emit('itemDone', result);
  }

  private emit<K extends keyof DrillEvents>(event: K, value: DrillEvents[K]) {
    for (const listener of this.listeners.get(event) ?? []) (listener as Listener<K>)(value);
  }
}
