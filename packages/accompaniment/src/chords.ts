import type { Measure, Score } from '@pianomg/score-model';

export type ChordQuality = 'major' | 'minor' | 'diminished';

/** The chord heard over one stretch of the piece. */
export interface ChordSpan {
  /** Start, in quarter-note beats from the start of the piece. */
  start: number;
  /** Length in quarter-note beats. */
  duration: number;
  /** 0-based index into `score.measures`. */
  measureIndex: number;
  /** Pitch class of the root: 0 = C, 1 = C#/Db ... 11 = B. */
  root: number;
  quality: ChordQuality;
  /** Readable name such as "C", "Am" or "Bdim", spelled to suit the key. */
  name: string;
  /** Pitch classes of the chord, root first. */
  tones: number[];
  /**
   * True when the bar has no notes of its own and the chord was carried over from before.
   * A groove can still play over it, so a rest bar doesn't drop out.
   */
  carried: boolean;
}

export interface FindChordsOptions {
  /**
   * Allow two chords in a bar when the music clearly changes half way through.
   * Default true. Bars of 3/4 and shorter always get one chord.
   */
  splitBars?: boolean;
}

const SHAPES: Record<ChordQuality, number[]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  diminished: [0, 3, 6],
};
const TONE_WEIGHT = [1, 0.85, 0.75];
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const EPSILON = 1e-6;

/**
 * Find a simple chord for each bar (or half bar) of a piece, for a backing track to play.
 *
 * It weighs every note sounding in the stretch by how long it sounds, gives extra weight to the
 * lowest note and to notes on the downbeat, and picks the major, minor or diminished triad that
 * explains the most. Chords that belong to the key win ties, so beginner pieces get the I, IV and
 * V chords a teacher would play. Bars with no notes keep the chord before them.
 */
export function findChords(score: Score, options: FindChordsOptions = {}): ChordSpan[] {
  const split = options.splitBars ?? true;
  const spans: ChordSpan[] = [];
  let previous: Found | null = null;

  for (const measure of score.measures) {
    const segments = split ? halves(measure) : [[measure.start, measure.duration] as const];
    const whole = best(weigh(score, measure.start, measure.duration), measure.keyFifths);
    let picks = [{ start: measure.start, duration: measure.duration, chord: whole }];
    if (segments.length === 2 && whole) {
      const parts = segments.map(([start, duration]) => ({ start, duration, chord: best(weigh(score, start, duration), measure.keyFifths) }));
      // Two chords only when both halves clearly have their own, different, chord.
      const [a, b] = parts;
      if (a!.chord && b!.chord && a!.chord.id !== b!.chord.id && a!.chord.fit > 0.55 && b!.chord.fit > 0.55 && a!.chord.fit + b!.chord.fit > 2 * whole.fit + 0.2) {
        picks = parts;
      }
    }
    for (const pick of picks) {
      const found: Found | null = pick.chord ? describe(pick.chord.root, pick.chord.quality, measure.keyFifths) : null;
      // A bar with no notes (or only rests) carries the last chord on.
      const chord: Found | null = found ?? previous;
      if (!chord) continue;
      const last = spans.at(-1);
      if (last && last.name === chord.name && Math.abs(last.start + last.duration - pick.start) < EPSILON && last.measureIndex === measure.index) {
        last.duration += pick.duration;
        continue;
      }
      spans.push({ ...chord, start: pick.start, duration: pick.duration, measureIndex: measure.index, carried: !found });
      previous = chord;
    }
  }

  // Bars before the first chord (a silent opening) take the first chord found.
  if (spans.length) {
    const first = spans[0]!;
    for (let i = first.measureIndex - 1; i >= 0; i--) {
      const m = score.measures[i]!;
      spans.unshift({ ...first, start: m.start, duration: m.duration, measureIndex: i, carried: true });
    }
  }
  return spans;
}

/** The chord sounding at a beat, if any. */
export function chordAt(chords: readonly ChordSpan[], beat: number): ChordSpan | undefined {
  let lo = 0;
  let hi = chords.length - 1;
  let found: ChordSpan | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = chords[mid]!;
    if (c.start <= beat + EPSILON) {
      found = c;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found && beat < found.start + found.duration - EPSILON ? found : undefined;
}

/** Readable chord name, such as "F#m", spelled with sharps or flats to suit the key signature. */
export function chordName(root: number, quality: ChordQuality, keyFifths = 0): string {
  const names = keyFifths < 0 ? FLAT_NAMES : SHARP_NAMES;
  return names[((root % 12) + 12) % 12]! + (quality === 'minor' ? 'm' : quality === 'diminished' ? 'dim' : '');
}

// ---- inside -----------------------------------------------------------------

type Found = Pick<ChordSpan, 'root' | 'quality' | 'name' | 'tones'>;

function describe(root: number, quality: ChordQuality, keyFifths: number): Found {
  return { root, quality, name: chordName(root, quality, keyFifths), tones: SHAPES[quality].map((i) => (root + i) % 12) };
}

/** The two halves of a bar of 4/4, 2/2, 6/8 or 12/8; a single stretch for anything else. */
function halves(m: Measure): Array<readonly [number, number]> {
  const { beats, beatType } = m.timeSignature;
  const full = (beats * 4) / beatType;
  const splittable = (beats === 4 || beats === 2 && beatType === 2 || beats === 6 && beatType === 8 || beats === 12 && beatType === 8);
  if (!splittable || m.duration < full - EPSILON) return [[m.start, m.duration]];
  const half = m.duration / 2;
  return [
    [m.start, half],
    [m.start + half, half],
  ];
}

/** How much each pitch class is heard between two beats. */
function weigh(score: Score, start: number, duration: number): number[] | null {
  const end = start + duration;
  const weights = new Array<number>(12).fill(0);
  let lowest: { midi: number; pc: number } | null = null;
  let any = false;
  for (const n of score.notes) {
    if (n.start >= end - EPSILON) break;
    if (n.grace || n.tap) continue;
    const overlap = Math.min(end, n.start + n.duration) - Math.max(start, n.start);
    if (overlap <= EPSILON) continue;
    any = true;
    const pc = n.pitch.midi % 12;
    const onDownbeat = Math.abs(n.start - start) < EPSILON;
    weights[pc]! += overlap * (onDownbeat ? 1.4 : 1);
    if (!lowest || n.pitch.midi < lowest.midi) lowest = { midi: n.pitch.midi, pc };
  }
  if (!any) return null;
  weights[lowest!.pc]! += duration * 0.35;
  return weights;
}

interface Candidate {
  id: string;
  root: number;
  quality: ChordQuality;
  /** How well it explains the notes, 0 to about 1. */
  fit: number;
}

function best(weights: number[] | null, keyFifths: number): Candidate | null {
  if (!weights) return null;
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= EPSILON) return null;
  const tonic = (((keyFifths * 7) % 12) + 12) % 12;
  let top: (Candidate & { score: number }) | null = null;
  for (const quality of Object.keys(SHAPES) as ChordQuality[]) {
    for (let root = 0; root < 12; root++) {
      const tones = SHAPES[quality].map((i) => (root + i) % 12);
      let inside = 0;
      tones.forEach((pc, i) => (inside += weights[pc]! * TONE_WEIGHT[i]!));
      const outside = total - tones.reduce((sum, pc) => sum + weights[pc]!, 0);
      const fit = (inside - 0.7 * outside) / total;
      // Favour the chords of the key: I, IV and V most, then vi and ii, then iii; diminished rarely.
      const degree = (root - tonic + 12) % 12;
      const inKey =
        quality === 'major' ? ({ 0: 0.12, 5: 0.1, 7: 0.1 } as Record<number, number>)[degree] ?? -0.04
        : quality === 'minor' ? ({ 9: 0.07, 2: 0.05, 4: 0.03 } as Record<number, number>)[degree] ?? -0.04
        : degree === 11 ? 0 : -0.15;
      // Prefer a root that is actually played.
      const rootHeard = weights[root]! > EPSILON ? 0.05 : -0.1;
      const score = fit + inKey + rootHeard;
      if (!top || score > top.score + EPSILON) top = { id: `${root}${quality}`, root, quality, fit, score };
    }
  }
  return top;
}
