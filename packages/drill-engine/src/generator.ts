import { drillNote, inKey, poolInKey, staffPosition, stepFrom, type Clef, type DrillNote, type KeyFifths } from './notes.js';
import { weightedPick, type Random } from './random.js';
import type { StatsBook } from './stats.js';

/**
 * The shape of what is asked.
 * - `single`: one note.
 * - `pattern`: notes one after another, each `steps` lines-and-spaces from the one before, such as
 *   [1, 1] for three rising steps or [2] for a skip of a third. The starting note moves around the
 *   note set, so the pattern has to be read, not remembered. With `mirror`, it may also fall.
 * - `octaves`: the same letter in `length` different octaves, in a random order. For octave work.
 * - `chord`: notes played together, `steps` apart from the lowest, such as [2, 2] for a triad.
 */
export type Shape =
  | { kind: 'single' }
  | { kind: 'pattern'; steps: readonly number[]; mirror?: boolean }
  | { kind: 'octaves'; length: number }
  | { kind: 'chord'; steps: readonly number[] }
  /** Notes on alternate staves, treble then bass or the other way: the jump across the grand stave. */
  | { kind: 'crossing'; length: number };

export interface WeightedShape {
  shape: Shape;
  /** How often, relative to the other shapes. Default 1. */
  weight?: number;
}

/**
 * How starting notes are chosen.
 * - `shuffle`: every note in turn, in a random order, then again. Never the same note twice running.
 * - `weakest`: only the `focus` notes that most need practice (from the learner's record).
 * - `adaptive`: mostly shuffle, with weaker notes coming round more often.
 */
export type Selection = 'shuffle' | 'weakest' | 'adaptive';

/** One thing to play: a note, a run of notes in order, or a chord. */
export interface DrillItem {
  shape: Shape['kind'];
  /** The notes, in the order to play them. For a chord, low to high, all at once. */
  notes: DrillNote[];
}

export interface GeneratorOptions {
  pool: readonly DrillNote[];
  /** A key signature: every note asked is read in the key (F is F♯ in G major). Default none. */
  key?: KeyFifths;
  shapes?: readonly WeightedShape[];
  selection?: Selection;
  /** For `weakest`: how many of the weakest notes to work on. Default 5. */
  focus?: number;
  stats?: StatsBook;
  random: Random;
  now?: () => number;
}

/** Picks what to ask next. Used by `DrillSession`; usable alone for previews and tests. */
export class ItemGenerator {
  private bag: DrillNote[] = [];
  private last: string | null = null;
  private readonly ranges = new Map<Clef, [number, number]>();

  constructor(private options: GeneratorOptions) {
    if (options.pool.length === 0) throw new Error('A drill needs at least one note.');
    if (options.key) this.options = { ...options, pool: poolInKey(options.pool, options.key) };
    for (const note of this.options.pool) {
      const p = staffPosition(note.pitch);
      const [lo, hi] = this.ranges.get(note.clef) ?? [p, p];
      this.ranges.set(note.clef, [Math.min(lo, p), Math.max(hi, p)]);
    }
  }

  next(): DrillItem {
    const shapes = this.options.shapes?.length ? this.options.shapes : [{ shape: { kind: 'single' } as Shape }];
    // Try a few times: some shapes don't fit from some starting notes.
    for (let attempt = 0; attempt < 40; attempt++) {
      const { shape } = weightedPick(shapes, (s) => s.weight ?? 1, this.options.random)!;
      const root = this.pickRoot();
      const built = this.build(shape, root);
      // Steps and chords are counted on the letters, then read in the key.
      const key = this.options.key;
      const item = built && key ? { ...built, notes: built.notes.map((n) => inKey(n, key)) } : built;
      if (item) {
        this.last = root.key;
        return item;
      }
    }
    const root = this.pickRoot();
    this.last = root.key;
    return { shape: 'single', notes: [root] };
  }

  private pickRoot(): DrillNote {
    const { pool, random, stats } = this.options;
    const now = this.options.now?.() ?? Date.now();
    const selection = this.options.selection ?? 'shuffle';
    const notLast = (n: DrillNote) => pool.length === 1 || n.key !== this.last;
    if (selection === 'weakest' && stats) {
      const focus = stats.weakest(pool, Math.max(2, this.options.focus ?? 5), now).filter(notLast);
      return weightedPick(focus, (n) => stats.weakness(n.key, now), random)!;
    }
    if (selection === 'adaptive' && stats && random() < 0.35) {
      return weightedPick(pool.filter(notLast), (n) => stats.weakness(n.key, now) ** 2, random)!;
    }
    if (this.bag.length === 0) {
      this.bag = [...pool];
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!];
      }
      // Don't start the new round with the note that ended the last one.
      if (this.bag.length > 1 && this.bag[this.bag.length - 1]!.key === this.last) {
        [this.bag[0], this.bag[this.bag.length - 1]] = [this.bag[this.bag.length - 1]!, this.bag[0]!];
      }
    }
    return this.bag.pop()!;
  }

  private fits(clef: Clef, position: number): boolean {
    const range = this.ranges.get(clef);
    return !!range && position >= range[0] && position <= range[1];
  }

  private build(shape: Shape, root: DrillNote): DrillItem | null {
    const { random, pool } = this.options;
    switch (shape.kind) {
      case 'single':
        return { shape: 'single', notes: [root] };
      case 'pattern':
      case 'chord': {
        const flip = shape.kind === 'pattern' && shape.mirror && random() < 0.5 ? -1 : 1;
        const out = [root];
        let pitch = root.pitch;
        for (const step of shape.steps) {
          pitch = stepFrom(pitch, step * flip);
          if (!this.fits(root.clef, staffPosition(pitch))) return null;
          out.push(drillNote(pitch, root.clef));
        }
        if (shape.kind === 'chord') out.sort((a, b) => a.pitch.midi - b.pitch.midi);
        return { shape: shape.kind, notes: out };
      }
      case 'octaves': {
        const sameLetter = pool.filter((n) => n.pitch.step === root.pitch.step && n.pitch.alter === root.pitch.alter);
        const byOctave = new Map<number, DrillNote>();
        for (const n of sameLetter) if (!byOctave.has(n.pitch.midi)) byOctave.set(n.pitch.midi, n);
        const choices = [...byOctave.values()];
        if (choices.length < 2) return null;
        const out: DrillNote[] = [];
        for (let i = 0; i < shape.length; i++) {
          const options = choices.filter((n) => n.pitch.midi !== out[out.length - 1]?.pitch.midi);
          out.push(options[Math.floor(random() * options.length)]!);
        }
        return { shape: 'octaves', notes: out };
      }
      case 'crossing': {
        const other = (n: DrillNote) => pool.filter((x) => x.clef !== n.clef && x.pitch.midi !== n.pitch.midi);
        if (!other(root).length) return null;
        const out = [root];
        while (out.length < shape.length) {
          const options = other(out[out.length - 1]!);
          out.push(options[Math.floor(random() * options.length)]!);
        }
        return { shape: 'crossing', notes: out };
      }
    }
  }
}
