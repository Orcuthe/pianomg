/**
 * Copy me: learn a piece a little at a time, the way a teacher does at the piano. "Listen to me,
 * now you." The app plays two bars, the pupil copies them, and the coach decides what comes next:
 * the same bars again, a slower go, or on to the next two. The two bars move on one bar at a time
 * (1–2, 2–3, 3–4 …), and once a section's bars are learnt the whole section is played through, so
 * the pupil practises joining a phrase up too.
 *
 * Rules only: no sound, no screen. The state is plain data, so an app can keep it and carry on later.
 */

/** A run of bars (0-based, inclusive) that makes a phrase, such as four bars. */
export interface CoachSection {
  from: number;
  to: number;
}

/** What to play next: two bars (`window`), or a whole section played through (`section`). */
export interface Chunk {
  from: number;
  to: number;
  kind: 'window' | 'section';
  /** Index into the sections: the section the chunk ends in. */
  section: number;
}

export interface CopyMeOptions {
  /** The piece's sections, in order, covering its bars. Each must cover at least one bar. */
  sections: readonly CoachSection[];
  /** Bars played together. Default 2. */
  windowBars?: number;
  /** A try at or above this score (0 to 100) counts as perfect. Default 90. */
  passScore?: number;
  /** Perfect tries in a row to move on. Default 2. */
  passesNeeded?: number;
  /** A try below this score is a poor one. Default 70. */
  poorScore?: number;
  /** Poor tries in a row before slowing down. Default 2. */
  poorInRow?: number;
  /** The speed to start at, as a share of the written speed. Default 0.6. */
  startSpeed?: number;
  /** How much faster after each chunk passed, or slower when stuck. Default 0.1. */
  speedStep?: number;
  /** Never slower than this. Default 0.5. */
  minSpeed?: number;
  /** The speed to work up to: the piece's own. Default 1. */
  targetSpeed?: number;
  /**
   * Bars where the hands being copied have nothing to play (the right hand resting while the left plays an
   * introduction, say). A chunk of nothing but these is left out, and they count as learnt from the start.
   */
  silent?: readonly number[];
}

/** Where Copy me has got to. Plain data: keep it, and pass it back in to carry on. */
export interface CopyMeState {
  /** Index into the chunks. */
  step: number;
  speed: number;
  /** Perfect tries in a row on this chunk. */
  good: number;
  /** Poor tries in a row on this chunk. */
  poor: number;
  /** Bars passed so far (0-based), each once. */
  learnt: number[];
  finished: boolean;
  /**
   * Bars the pupil chose to practise as one chunk (a learnt section, or bars picked with Loop), set aside from where
   * the learning has got to, which carries on once they pass.
   */
  practise?: { from: number; to: number };
}

/** How a try went: 0 to 100, as a play-along report scores the chunk's bars. */
export interface CopyTry {
  score: number;
}

/** What the coach decided after a try. */
export type CopyOutcome =
  /** Not passed yet: the same chunk again. `good` is how many perfect tries in a row so far. */
  | { kind: 'again'; good: number; tryScore: number }
  /** Poor tries in a row: the same chunk again, slower. */
  | { kind: 'slower'; speed: number; tryScore: number }
  /** Passed: on to the next chunk, at `speed`. */
  | { kind: 'passed'; next: Chunk; speed: number; tryScore: number }
  /** Every chunk is passed. */
  | { kind: 'finished'; tryScore: number };

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Every chunk in order: two bars at a time, moving on one bar (1–2, 2–3, 3–4 …), and after the window
 * that reaches the end of a section longer than the window, that whole section played through.
 */
export function copyChunks(sections: readonly CoachSection[], windowBars = 2): Chunk[] {
  if (!sections.length) return [];
  const first = sections[0]!.from;
  const last = sections[sections.length - 1]!.to;
  const size = Math.max(1, Math.floor(windowBars));
  const sectionOf = (bar: number) => Math.max(0, sections.findIndex((s) => bar >= s.from && bar <= s.to));
  const chunks: Chunk[] = [];
  const lastStart = Math.max(first, last - size + 1);
  for (let from = first; from <= lastStart; from++) {
    const to = Math.min(last, from + size - 1);
    const section = sectionOf(to);
    chunks.push({ from, to, kind: 'window', section });
    const s = sections[section]!;
    if (to === s.to && s.to - s.from + 1 > size) chunks.push({ from: s.from, to: s.to, kind: 'section', section });
  }
  return chunks;
}

export class CopyMeCoach {
  private readonly all: Chunk[];
  private readonly sections: readonly CoachSection[];
  private readonly o: Required<Omit<CopyMeOptions, 'sections' | 'silent'>>;
  private readonly silent: ReadonlySet<number>;
  private s: CopyMeState;

  constructor(options: CopyMeOptions, state?: Partial<CopyMeState>) {
    if (!options.sections.length) throw new Error('Copy me needs at least one section');
    for (const sec of options.sections) if (sec.to < sec.from) throw new Error('A section must cover at least one bar');
    this.sections = options.sections;
    this.o = {
      windowBars: options.windowBars ?? 2,
      passScore: options.passScore ?? 90,
      passesNeeded: options.passesNeeded ?? 2,
      poorScore: options.poorScore ?? 70,
      poorInRow: options.poorInRow ?? 2,
      startSpeed: options.startSpeed ?? 0.6,
      speedStep: options.speedStep ?? 0.1,
      minSpeed: options.minSpeed ?? 0.5,
      targetSpeed: options.targetSpeed ?? 1,
    };
    const silent = new Set(options.silent ?? []);
    this.silent = silent;
    const chunks = copyChunks(this.sections, this.o.windowBars);
    // A chunk is left out where there's nothing to play, or where it starts on a bar with nothing to play and
    // the next window covers the rest of it (so bars 2-3 of a two-bar introduction become bars 3-4).
    const bars = (c: Chunk) => Array.from({ length: c.to - c.from + 1 }, (_, k) => c.from + k);
    const playing = chunks.filter((c, i) => {
      if (bars(c).every((b) => silent.has(b))) return false;
      if (c.kind !== 'window' || !silent.has(c.from)) return true;
      const next = chunks.slice(i + 1).find((d) => d.kind === 'window');
      return !next || next.to < c.to;
    });
    // Nothing at all to play: keep the chunks, so there is still somewhere to be.
    this.all = playing.length ? playing : chunks;
    const inSections = (b: number) => this.sections.some((sec) => b >= sec.from && b <= sec.to);
    this.s = {
      step: Math.min(Math.max(0, state?.step ?? 0), this.all.length - 1),
      speed: this.clampSpeed(state?.speed ?? this.o.startSpeed),
      good: state?.good ?? 0,
      poor: state?.poor ?? 0,
      learnt: [...new Set([...(state?.learnt ?? []), ...[...silent].filter(inSections)])].sort((a, b) => a - b),
      finished: state?.finished ?? false,
      ...(state?.practise ? { practise: { ...state.practise } } : {}),
    };
  }

  /** A copy of the state, to keep. */
  get state(): CopyMeState {
    return { ...this.s, learnt: [...this.s.learnt], ...(this.s.practise ? { practise: { ...this.s.practise } } : {}) };
  }

  /** The chunk to play now: bars being practised, or where the learning has got to. */
  get chunk(): Chunk {
    const p = this.s.practise;
    if (p) return { from: p.from, to: p.to, kind: 'section', section: Math.max(0, this.sections.findIndex((s) => p.to >= s.from && p.to <= s.to)) };
    return this.all[this.s.step]!;
  }

  /** True while practising bars the pupil chose, rather than learning. */
  get practising(): boolean {
    return !!this.s.practise;
  }

  /**
   * Practise these bars (0-based, inclusive) as one chunk, copied whole, until passed; then back to where the
   * learning had got to. Used for a section already learnt, and for bars picked with Loop.
   */
  practise(from: number, to: number): Chunk {
    this.s.practise = { from: Math.min(from, to), to: Math.max(from, to) };
    this.resetTries();
    return this.chunk;
  }

  /** Whether every bar from `from` to `to` has been learnt (bars with nothing to play count as learnt). */
  isLearnt(from: number, to: number): boolean {
    for (let b = from; b <= to; b++) if (!this.s.learnt.includes(b) && !this.silent.has(b)) return false;
    return true;
  }

  /** The practice speed for the next try. */
  get speed(): number {
    return this.s.speed;
  }

  get finished(): boolean {
    return this.s.finished && !this.s.practise;
  }

  /** Perfect tries in a row on this chunk, and how many it takes. */
  get tries(): { good: number; needed: number } {
    return { good: this.s.good, needed: this.o.passesNeeded };
  }

  /** Bars learnt so far, of the bars in all the sections: "6 of 16". */
  get progress(): { learnt: number; total: number } {
    // Bars with nothing to play aren't counted either way.
    const total = this.sections.reduce((n, sec) => n + sec.to - sec.from + 1, 0) - [...this.silent].filter((b) => this.sections.some((sec) => b >= sec.from && b <= sec.to)).length;
    return { learnt: this.s.learnt.filter((b) => !this.silent.has(b)).length, total };
  }

  /**
   * What `record` would decide for a try with this score, without recording it: whether the same bars
   * come round again, or the pupil moves on (or slows down). Lets an app stop the music at the end of a
   * try that will move on, instead of going round.
   */
  preview(score: number): CopyOutcome['kind'] {
    const tryScore = Math.round(score);
    if (tryScore >= this.o.passScore) {
      if (this.s.good + 1 < this.o.passesNeeded) return 'again';
      if (this.s.practise) return this.s.finished ? 'finished' : 'passed';
      return this.s.step + 1 < this.all.length ? 'passed' : 'finished';
    }
    const poor = tryScore < this.o.poorScore ? this.s.poor + 1 : 0;
    return poor >= this.o.poorInRow && this.s.speed > this.o.minSpeed + 1e-9 ? 'slower' : 'again';
  }

  /** Mark a try at the current chunk and decide what comes next. */
  record(attempt: CopyTry): CopyOutcome {
    const tryScore = Math.round(attempt.score);
    if (tryScore >= this.o.passScore) {
      this.s.good++;
      this.s.poor = 0;
      if (this.s.good >= this.o.passesNeeded) return this.pass(tryScore);
      return { kind: 'again', good: this.s.good, tryScore };
    }
    this.s.good = 0;
    if (tryScore < this.o.poorScore) this.s.poor++;
    else this.s.poor = 0;
    if (this.s.poor >= this.o.poorInRow && this.s.speed > this.o.minSpeed + 1e-9) {
      this.s.poor = 0;
      this.s.speed = this.clampSpeed(this.s.speed - this.o.speedStep);
      return { kind: 'slower', speed: this.s.speed, tryScore };
    }
    return { kind: 'again', good: 0, tryScore };
  }

  /** Skip this chunk. Returns the next, or null at the end. */
  next(): Chunk | null {
    this.resetTries();
    // Practising chosen bars: back to where the learning had got to.
    if (this.s.practise) {
      delete this.s.practise;
      return this.s.finished ? null : this.chunk;
    }
    if (this.s.step + 1 < this.all.length) {
      this.s.step++;
      return this.chunk;
    }
    this.s.finished = true;
    return null;
  }

  /** Start from the first chunk of a section (0-based), as when the pupil picks one. */
  goToSection(index: number): Chunk {
    const sec = this.sections[Math.min(Math.max(0, index), this.sections.length - 1)]!;
    const step = this.all.findIndex((c) => c.from >= sec.from);
    this.s.step = step < 0 ? this.all.length - 1 : step;
    this.s.finished = false;
    delete this.s.practise;
    this.resetTries();
    return this.chunk;
  }

  /** Set the practice speed by hand. */
  setSpeed(speed: number): void {
    this.s.speed = this.clampSpeed(speed);
  }

  private pass(tryScore: number): CopyOutcome {
    const chunk = this.chunk;
    for (let bar = chunk.from; bar <= chunk.to; bar++) if (!this.s.learnt.includes(bar)) this.s.learnt.push(bar);
    this.s.learnt.sort((a, b) => a - b);
    // Each step passed, a little faster, up to the piece's own speed.
    this.s.speed = this.clampSpeed(this.s.speed + this.o.speedStep);
    if (this.s.practise) {
      const next = this.next();
      return next ? { kind: 'passed', next, speed: this.s.speed, tryScore } : { kind: 'finished', tryScore };
    }
    const next = this.next();
    if (!next) return { kind: 'finished', tryScore };
    return { kind: 'passed', next, speed: this.s.speed, tryScore };
  }

  private resetTries() {
    this.s.good = 0;
    this.s.poor = 0;
  }

  private clampSpeed(speed: number): number {
    return round(Math.min(this.o.targetSpeed, Math.max(this.o.minSpeed, speed)));
  }
}
