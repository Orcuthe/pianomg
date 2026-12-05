/**
 * Copy me: learn a piece a little at a time, the way a teacher does at the piano. "Listen to me,
 * now you." The app plays a chunk (to start, one bar), the pupil copies it, and the coach decides
 * what comes next: the same chunk again, a slower try, a try that waits on a troublesome note, or
 * the next chunk. Bars chain into phrases (1, 2, 1–2, 3, 2–3, …), then the whole section.
 *
 * Rules only: no sound, no screen. The state is plain data, so an app can keep it and carry on later.
 */

/** A run of bars (0-based, inclusive) that is learnt as one piece, such as a four-bar phrase. */
export interface CoachSection {
  from: number;
  to: number;
}

/** What to play next. `kind` says why it is in the order: a new bar, two bars joined, or the whole section. */
export interface Chunk {
  from: number;
  to: number;
  kind: 'bar' | 'join' | 'section';
  /** Index into the sections. */
  section: number;
}

export interface CopyMeOptions {
  /** The piece's sections, in order. Each must cover at least one bar. */
  sections: readonly CoachSection[];
  /** A try at or above this score (0 to 100) is a good one. Default 90. */
  passScore?: number;
  /** Good tries in a row to pass a chunk. Default 2. */
  passesNeeded?: number;
  /** A try below this score is a poor one. Default 70. */
  poorScore?: number;
  /** Poor tries in a row before slowing down. Default 2. */
  poorInRow?: number;
  /** How much slower (or faster) each step is, as a share of the written speed. Default 0.1. */
  speedStep?: number;
  /** Never slower than this. Default 0.5. */
  minSpeed?: number;
  /** The speed to work up to: the piece's own. Default 1. */
  targetSpeed?: number;
  /** Times the same note can go wrong before a try waits on it. Default 2. */
  troubleLimit?: number;
}

/** Where Copy me has got to. Plain data: keep it, and pass it back in to carry on. */
export interface CopyMeState {
  section: number;
  /** Index into the section's chunks. */
  step: number;
  speed: number;
  /** Good tries in a row on this chunk. */
  good: number;
  /** Poor tries in a row on this chunk. */
  poor: number;
  /** Bars passed so far (0-based), each once. */
  learnt: number[];
  /** How many times each note (by score note id) has gone wrong on this chunk. */
  troubles: Record<string, number>;
  /** Notes the next try waits on, as Learn the notes does, before going back to time. */
  waitOn: string[];
  /** The whole section was just passed below the target speed: offer it again, faster. */
  offerFaster: boolean;
  finished: boolean;
}

/** How a try went. */
export interface CopyTry {
  /** 0 to 100, as a play-along report scores the chunk's bars. */
  score: number;
  /** Notes (by score note id) missed or played wrong. */
  troubleNotes?: readonly string[];
}

/** What the coach decided after a try. */
export type CopyOutcome =
  /** Not passed yet: the same chunk again. `good` says how many good tries in a row so far. */
  | { kind: 'again'; good: number; tryScore: number }
  /** Two poor tries in a row: the same chunk again, slower. */
  | { kind: 'slower'; speed: number; tryScore: number }
  /** The same note keeps going wrong: the next try waits for it. */
  | { kind: 'wait'; notes: string[]; tryScore: number }
  /** Passed: on to the next chunk. */
  | { kind: 'passed'; next: Chunk; tryScore: number }
  /** The whole section is passed. With `canGoFaster`, offer it again at `fasterSpeed`, or move on with `next()`. */
  | { kind: 'section'; canGoFaster: boolean; fasterSpeed: number; tryScore: number }
  /** Every section is passed at the target speed. */
  | { kind: 'finished'; tryScore: number };

const round = (n: number) => Math.round(n * 100) / 100;

/** The order chunks come in within one section: 1, 2, 1–2, 3, 2–3, …, then the whole section. */
export function sectionChunks(section: CoachSection, index: number): Chunk[] {
  const chunks: Chunk[] = [];
  for (let bar = section.from; bar <= section.to; bar++) {
    chunks.push({ from: bar, to: bar, kind: 'bar', section: index });
    if (bar > section.from) chunks.push({ from: bar - 1, to: bar, kind: 'join', section: index });
  }
  // Two bars are already whole once joined; longer sections end with the whole section.
  if (section.to - section.from >= 2) chunks.push({ from: section.from, to: section.to, kind: 'section', section: index });
  else if (chunks.length > 1) chunks[chunks.length - 1] = { ...chunks[chunks.length - 1]!, kind: 'section' };
  return chunks;
}

export class CopyMeCoach {
  private readonly sections: readonly CoachSection[];
  private readonly o: Required<Omit<CopyMeOptions, 'sections'>>;
  private s: CopyMeState;

  constructor(options: CopyMeOptions, state?: Partial<CopyMeState> & { speed?: number }) {
    if (!options.sections.length) throw new Error('Copy me needs at least one section');
    for (const sec of options.sections) if (sec.to < sec.from) throw new Error('A section must cover at least one bar');
    this.sections = options.sections;
    this.o = {
      passScore: options.passScore ?? 90,
      passesNeeded: options.passesNeeded ?? 2,
      poorScore: options.poorScore ?? 70,
      poorInRow: options.poorInRow ?? 2,
      speedStep: options.speedStep ?? 0.1,
      minSpeed: options.minSpeed ?? 0.5,
      targetSpeed: options.targetSpeed ?? 1,
      troubleLimit: options.troubleLimit ?? 2,
    };
    const section = Math.min(Math.max(0, state?.section ?? 0), this.sections.length - 1);
    const step = Math.min(Math.max(0, state?.step ?? 0), sectionChunks(this.sections[section]!, section).length - 1);
    this.s = {
      section,
      step,
      speed: this.clampSpeed(state?.speed ?? this.o.targetSpeed),
      good: state?.good ?? 0,
      poor: state?.poor ?? 0,
      learnt: [...(state?.learnt ?? [])],
      troubles: { ...state?.troubles },
      waitOn: [...(state?.waitOn ?? [])],
      offerFaster: state?.offerFaster ?? false,
      finished: state?.finished ?? false,
    };
  }

  /** A copy of the state, to keep. */
  get state(): CopyMeState {
    return { ...this.s, learnt: [...this.s.learnt], troubles: { ...this.s.troubles }, waitOn: [...this.s.waitOn] };
  }

  /** The chunk to play now. */
  get chunk(): Chunk {
    return this.chunks()[this.s.step]!;
  }

  /** The practice speed for the next try. */
  get speed(): number {
    return this.s.speed;
  }

  /** Notes the next try waits on, until they are played. */
  get waitOn(): string[] {
    return [...this.s.waitOn];
  }

  get finished(): boolean {
    return this.s.finished;
  }

  /** Bars learnt so far, of the bars in all the sections: "6 of 16". */
  get progress(): { learnt: number; total: number } {
    const total = this.sections.reduce((n, sec) => n + sec.to - sec.from + 1, 0);
    return { learnt: this.s.learnt.length, total };
  }

  /** Whereabouts in the section: "chunk 3 of 7". */
  get place(): { step: number; steps: number; section: number; sections: number } {
    return { step: this.s.step + 1, steps: this.chunks().length, section: this.s.section + 1, sections: this.sections.length };
  }

  /** Mark a try at the current chunk and decide what comes next. */
  record(attempt: CopyTry): CopyOutcome {
    const tryScore = Math.round(attempt.score);
    // A try that waited on a note gets the pupil there; it isn't a fair test, so it counts neither way.
    const helped = this.s.waitOn.length > 0;
    this.s.waitOn = [];
    if (helped) return { kind: 'again', good: this.s.good, tryScore };

    if (tryScore >= this.o.passScore) {
      this.s.good++;
      this.s.poor = 0;
      if (this.s.good >= this.o.passesNeeded) return this.pass(tryScore);
      return { kind: 'again', good: this.s.good, tryScore };
    }
    this.s.good = 0;
    for (const id of attempt.troubleNotes ?? []) this.s.troubles[id] = (this.s.troubles[id] ?? 0) + 1;
    const stuck = Object.entries(this.s.troubles)
      .filter(([, n]) => n >= this.o.troubleLimit)
      .map(([id]) => id);
    if (tryScore < this.o.poorScore) this.s.poor++;
    else this.s.poor = 0;
    if (this.s.poor >= this.o.poorInRow && this.s.speed > this.o.minSpeed + 1e-9) {
      this.s.poor = 0;
      this.s.speed = this.clampSpeed(this.s.speed - this.o.speedStep);
      return { kind: 'slower', speed: this.s.speed, tryScore };
    }
    if (stuck.length) {
      this.s.waitOn = stuck;
      for (const id of stuck) delete this.s.troubles[id];
      return { kind: 'wait', notes: [...stuck], tryScore };
    }
    return { kind: 'again', good: 0, tryScore };
  }

  /** After a section is passed: the same section again, a step faster. */
  faster(): Chunk {
    this.s.speed = this.clampSpeed(this.s.speed + this.o.speedStep);
    this.s.offerFaster = false;
    this.resetTries();
    return this.chunk;
  }

  /** Move on: after a section is passed, to the next section; otherwise skip this chunk. */
  next(): Chunk | null {
    this.s.offerFaster = false;
    this.resetTries();
    const chunks = this.chunks();
    if (this.s.step + 1 < chunks.length) {
      this.s.step++;
      return this.chunk;
    }
    if (this.s.section + 1 < this.sections.length) {
      this.s.section++;
      this.s.step = 0;
      return this.chunk;
    }
    this.s.finished = true;
    return null;
  }

  /** Start again from the first chunk of a section (0-based), as when the pupil picks one. */
  goToSection(index: number): Chunk {
    this.s.section = Math.min(Math.max(0, index), this.sections.length - 1);
    this.s.step = 0;
    this.s.finished = false;
    this.s.offerFaster = false;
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
    if (chunk.kind === 'section' || this.chunks().length === 1) {
      const canGoFaster = this.s.speed < this.o.targetSpeed - 1e-9;
      this.resetTries();
      if (canGoFaster) {
        this.s.offerFaster = true;
        return { kind: 'section', canGoFaster, fasterSpeed: this.clampSpeed(this.s.speed + this.o.speedStep), tryScore };
      }
      if (this.s.section + 1 >= this.sections.length) {
        this.s.finished = true;
        return { kind: 'finished', tryScore };
      }
      return { kind: 'section', canGoFaster, fasterSpeed: this.s.speed, tryScore };
    }
    const next = this.next()!;
    return { kind: 'passed', next, tryScore };
  }

  private resetTries() {
    this.s.good = 0;
    this.s.poor = 0;
    this.s.troubles = {};
    this.s.waitOn = [];
  }

  private chunks(): Chunk[] {
    return sectionChunks(this.sections[this.s.section]!, this.s.section);
  }

  private clampSpeed(speed: number): number {
    return round(Math.min(this.o.targetSpeed, Math.max(this.o.minSpeed, speed)));
  }
}
