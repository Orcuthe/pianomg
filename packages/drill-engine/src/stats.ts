import type { DrillNote } from './notes.js';
import { median } from './random.js';

/** Everything remembered about one note, for one learner. Plain data, safe to store as JSON. */
export interface NoteStat {
  key: string;
  /** Times it was asked. */
  seen: number;
  /** Times it was right first time. */
  firstTry: number;
  /** Times it was found in the end, first time or not. */
  correct: number;
  /** Times time ran out. */
  timeouts: number;
  /** Smoothed reaction time in seconds for correct answers (an exponential moving average). */
  speed: number | null;
  /** When it was last asked, in milliseconds since 1970. */
  lastSeen: number | null;
  /** What was played instead, by note name, and how often: { "E4": 3 }. */
  confusions: Record<string, number>;
}

/** What one asking of a note came to. */
export interface NoteAttempt {
  firstTry: boolean;
  correct: boolean;
  timedOut: boolean;
  /** Seconds to the correct key, when it was found. */
  reaction: number | null;
  /** Names of wrong keys played. */
  wrong: readonly string[];
}

export interface StatsOptions {
  /** How quickly the smoothed speed follows new answers, 0 to 1. Default 0.3. */
  speedSmoothing?: number;
  /** Seconds: at or under this, a note is known instantly. Default 1. */
  fluent?: number;
  /** Seconds: over this, a correct note still needs work. Default 2. */
  slow?: number;
}

/**
 * Readiness of a set of notes, used to decide when to turn on time pressure:
 * a timer before notes are known teaches guessing.
 */
export interface Readiness {
  /** Share of asks right first time, across the set. 0 when nothing has been seen. */
  firstTryRate: number;
  /** The middle note's smoothed speed, in seconds. */
  typicalSpeed: number | null;
  /** Share of the set's notes known instantly (fluent speed and mostly right). */
  fluentShare: number;
  /** Notes in the set asked fewer than three times. */
  unseen: number;
  /**
   * True once every note has been met a few times, at least 90% are right first time, and the
   * typical speed is within reach of a clock (no slower than 1.25 × the "slow" threshold, 2.5 s
   * by default). A clock on notes that take longer than that only times them out.
   */
  readyForTiming: boolean;
}

/**
 * A learner's record for every note they have met, which the engine uses to favour weak notes.
 * Notes that are wrong, slow, or not seen for a while come round more often; notes answered
 * correctly and instantly come round less. Keep one per learner.
 */
export class StatsBook {
  private readonly stats = new Map<string, NoteStat>();
  readonly fluent: number;
  readonly slow: number;
  private readonly smoothing: number;

  constructor(options: StatsOptions = {}, saved?: readonly NoteStat[]) {
    this.fluent = options.fluent ?? 1;
    this.slow = options.slow ?? 2;
    this.smoothing = options.speedSmoothing ?? 0.3;
    for (const stat of saved ?? []) this.stats.set(stat.key, { ...stat, confusions: { ...stat.confusions } });
  }

  get(key: string): NoteStat | undefined {
    return this.stats.get(key);
  }

  all(): NoteStat[] {
    return [...this.stats.values()];
  }

  record(key: string, attempt: NoteAttempt, when = Date.now()): NoteStat {
    const stat = this.stats.get(key) ?? { key, seen: 0, firstTry: 0, correct: 0, timeouts: 0, speed: null, lastSeen: null, confusions: {} };
    stat.seen++;
    if (attempt.firstTry) stat.firstTry++;
    if (attempt.correct) stat.correct++;
    if (attempt.timedOut) stat.timeouts++;
    if (attempt.correct && attempt.reaction !== null) {
      stat.speed = stat.speed === null ? attempt.reaction : stat.speed + this.smoothing * (attempt.reaction - stat.speed);
    }
    for (const name of attempt.wrong) stat.confusions[name] = (stat.confusions[name] ?? 0) + 1;
    stat.lastSeen = when;
    this.stats.set(key, stat);
    return stat;
  }

  /**
   * How much a note needs practice, from about 0.2 (known instantly, seen recently) upwards.
   * Unseen notes score 1. Mistakes count most, then slowness, then time since last seen.
   */
  weakness(key: string, now = Date.now()): number {
    const stat = this.stats.get(key);
    if (!stat || stat.seen === 0) return 1;
    // Smoothed towards "half right" so one lucky or unlucky answer doesn't decide it.
    const missRate = (stat.seen - stat.firstTry + 1) / (stat.seen + 2);
    const speed = stat.speed ?? this.slow;
    const slowness = Math.min(1, Math.max(0, (speed - this.fluent) / (this.slow - this.fluent)));
    const days = stat.lastSeen === null ? 7 : (now - stat.lastSeen) / 86_400_000;
    const staleness = Math.min(1, days / 7);
    return 0.2 + 2 * missRate + slowness + 0.3 * staleness;
  }

  /** Whether a note is known instantly: fast and almost always right. */
  isFluent(key: string): boolean {
    const stat = this.stats.get(key);
    if (!stat || stat.seen < 3 || stat.speed === null) return false;
    return stat.speed <= this.fluent && stat.firstTry / stat.seen >= 0.9;
  }

  /** The `count` notes from `notes` that most need practice, weakest first. */
  weakest(notes: readonly DrillNote[], count: number, now = Date.now()): DrillNote[] {
    return [...notes].sort((a, b) => this.weakness(b.key, now) - this.weakness(a.key, now)).slice(0, count);
  }

  /** The most common wrong answers for a note, most common first. */
  confusionsFor(key: string): Array<{ played: string; count: number }> {
    const stat = this.stats.get(key);
    if (!stat) return [];
    return Object.entries(stat.confusions)
      .map(([played, count]) => ({ played, count }))
      .sort((a, b) => b.count - a.count);
  }

  readiness(notes: readonly DrillNote[]): Readiness {
    let seen = 0;
    let firstTry = 0;
    let unseen = 0;
    let fluent = 0;
    const speeds: number[] = [];
    for (const note of notes) {
      const stat = this.stats.get(note.key);
      if (!stat || stat.seen < 3) unseen++;
      if (!stat) continue;
      seen += stat.seen;
      firstTry += stat.firstTry;
      if (stat.speed !== null) speeds.push(stat.speed);
      if (this.isFluent(note.key)) fluent++;
    }
    const firstTryRate = seen === 0 ? 0 : firstTry / seen;
    const typicalSpeed = median(speeds);
    return {
      firstTryRate,
      typicalSpeed,
      fluentShare: notes.length === 0 ? 0 : fluent / notes.length,
      unseen,
      readyForTiming:
        notes.length > 0 && unseen === 0 && firstTryRate >= 0.9 && typicalSpeed !== null && typicalSpeed <= this.slow * 1.25,
    };
  }

  /** Forget everything, for example when a learner asks to start again. */
  clear(): void {
    this.stats.clear();
  }

  toJSON(): NoteStat[] {
    return this.all();
  }

  static fromJSON(saved: unknown, options: StatsOptions = {}): StatsBook {
    if (!Array.isArray(saved)) return new StatsBook(options);
    const valid = saved.filter(
      (s): s is NoteStat => !!s && typeof s === 'object' && typeof (s as NoteStat).key === 'string' && typeof (s as NoteStat).seen === 'number',
    );
    return new StatsBook(options, valid.map((s) => ({ ...s, confusions: s.confusions ?? {} })));
  }
}
