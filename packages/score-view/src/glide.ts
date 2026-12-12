/** A drawn note on the scrolling line: when it is due (in drawn beats) and where it is drawn (x, at zoom 1). */
export interface Knot {
  beat: number;
  x: number;
}

/**
 * Where the scrolling music should be at each moment so that every drawn note reaches the place marker exactly when
 * it is due. Notes within a bar are engraved for reading, not spaced by time, so a steady slide across the bar
 * brings some early and some late. This passes through each note's place at its beat, on a smooth curve that never
 * runs backwards (monotone cubic, Fritsch–Carlson), so the speed changes gently rather than jerking at each note.
 */
export class Glide {
  private readonly beats: number[] = [];
  private readonly xs: number[] = [];
  private readonly slopes: number[] = [];

  constructor(knots: readonly Knot[]) {
    // In time order; notes at the same moment are one place (their middle); a place behind the last is dropped.
    const sorted = [...knots].filter((k) => Number.isFinite(k.beat) && Number.isFinite(k.x)).sort((a, b) => a.beat - b.beat);
    for (let i = 0; i < sorted.length; ) {
      let j = i;
      let sum = 0;
      while (j < sorted.length && sorted[j]!.beat - sorted[i]!.beat < 1e-6) sum += sorted[j++]!.x;
      const x = sum / (j - i);
      const last = this.xs[this.xs.length - 1];
      if (last === undefined || x > last + 1e-6) {
        this.beats.push(sorted[i]!.beat);
        this.xs.push(x);
      }
      i = j;
    }
    const n = this.beats.length;
    if (n < 2) return;
    const secant: number[] = [];
    for (let i = 0; i < n - 1; i++) secant.push((this.xs[i + 1]! - this.xs[i]!) / (this.beats[i + 1]! - this.beats[i]!));
    for (let i = 0; i < n; i++) {
      if (i === 0) this.slopes.push(secant[0]!);
      else if (i === n - 1) this.slopes.push(secant[n - 2]!);
      else this.slopes.push((secant[i - 1]! + secant[i]!) / 2);
    }
    // Keep each stretch from overshooting, so the music never slides backwards.
    for (let i = 0; i < n - 1; i++) {
      const a = this.slopes[i]! / secant[i]!;
      const b = this.slopes[i + 1]! / secant[i]!;
      const h = a * a + b * b;
      if (h > 9) {
        const t = 3 / Math.sqrt(h);
        this.slopes[i] = t * a * secant[i]!;
        this.slopes[i + 1] = t * b * secant[i]!;
      }
    }
  }

  /** The first and last notes' beats, or null with fewer than two notes. */
  get range(): [number, number] | null {
    return this.beats.length < 2 ? null : [this.beats[0]!, this.beats[this.beats.length - 1]!];
  }

  /** Where the music is at `beat`, or null outside the first and last notes. */
  at(beat: number): number | null {
    const n = this.beats.length;
    if (n < 2 || beat < this.beats[0]! - 1e-9 || beat > this.beats[n - 1]! + 1e-9) return null;
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.beats[mid]! <= beat) lo = mid;
      else hi = mid - 1;
    }
    const b0 = this.beats[lo]!;
    const h = this.beats[lo + 1]! - b0;
    const t = Math.min(1, Math.max(0, (beat - b0) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * this.xs[lo]! +
      (t3 - 2 * t2 + t) * h * this.slopes[lo]! +
      (-2 * t3 + 3 * t2) * this.xs[lo + 1]! +
      (t3 - t2) * h * this.slopes[lo + 1]!
    );
  }
}
