/**
 * The chase, after Hogwarts Legacy's spell-learning: the pupil's wand races an ember along the spell's path.
 * Everything is measured in beats along the music.
 *
 * - The wand rides the music: it glides on at the round's pace, but can't pass a note not yet played, so a
 *   late note leaves it waiting while the ember closes in.
 * - The ember sleeps until the first note, then comes on at a steady pace, a little behind.
 * - A right note knocks the ember back (a clean one more than a shaky one), but never more than a set distance
 *   behind: rushing earns nothing, since in music rushing is a fault.
 * - A wrong key freezes the wand a moment while the ember keeps coming: the ember gains that much ground at
 *   once (the wand is shown frozen meanwhile), as the next right note would otherwise make up the loss.
 * - Keeping the round's pace keeps the ember at bay; dragging (notes further apart than the music) loses a
 *   little ground with each note, which clean notes win back.
 * - The ember reaching the wand catches it: the spell fizzles, and the pupil starts again at once.
 */

export const CHASE = {
  /** How far behind the wand the ember starts, when it wakes. */
  startGap: 1.25,
  /** The furthest behind the ember can be pushed. */
  maxGap: 1.5,
  /** How far each right note knocks the ember back. */
  knock: { sure: 0.5, wobble: 0.25, stumble: 0.25 },
  /** How long a wrong key freezes the wand: about a third of a second, but never more than half a beat. */
  stallSeconds: 0.35,
  stallBeats: 0.5,
} as const;

export type Knock = keyof typeof CHASE.knock;

export class Chase {
  /** Where the wand is, and the furthest it may glide: the next note not yet played (or the end). */
  wand: number;
  private limit: number;
  /** Where the ember is; null while it sleeps. */
  ember: number | null = null;
  /** Beats of freeze left after a wrong key. */
  private stall = 0;
  caught = false;
  finished = false;

  /** `first`: the first note's beat; `end`: where the path ends (the last note's beat). */
  constructor(
    first: number,
    private readonly end: number,
  ) {
    this.wand = first;
    this.limit = first;
  }

  /** The ember wakes (at the first note, or soon after its time if it isn't played). */
  wake(): void {
    if (this.ember === null) this.ember = this.wand - CHASE.startGap;
  }

  /** Time passes: `beats` of the round's music. Returns true if the ember has just caught the wand. */
  advance(beats: number): boolean {
    if (this.caught || this.finished || beats <= 0) return false;
    if (this.stall > 0) {
      const frozen = Math.min(this.stall, beats);
      this.stall -= frozen;
      this.wand = Math.min(this.wand + (beats - frozen), this.limit);
    } else this.wand = Math.min(this.wand + beats, this.limit);
    if (this.ember !== null) {
      this.ember = Math.max(this.ember + beats, this.wand - CHASE.maxGap);
      if (this.ember >= this.wand - 1e-9) {
        this.caught = true;
        return true;
      }
    }
    return false;
  }

  /**
   * A right note, at `beat`: the wand reaches it (ending any freeze) and may glide on towards `next`, the next
   * note still to play (null: that was the last, and the spell is complete). The ember is knocked back.
   */
  played(beat: number, next: number | null, how: Knock): void {
    if (this.caught || this.finished) return;
    this.stall = 0;
    this.wand = Math.max(this.wand, beat);
    this.limit = next ?? this.end;
    this.wake();
    this.ember = Math.max(this.ember! - CHASE.knock[how], this.wand - CHASE.maxGap);
    if (next === null) {
      this.wand = this.end;
      this.finished = true;
    }
  }

  /**
   * A wrong key: the wand freezes for a moment while the ember comes on. `beatSeconds`: the round's seconds per
   * beat. Returns true if that lets the ember catch the wand.
   */
  wrong(beatSeconds: number): boolean {
    if (this.caught || this.finished) return false;
    const loss = Math.min(CHASE.stallBeats, CHASE.stallSeconds / beatSeconds);
    this.stall = loss;
    if (this.ember === null) return false;
    this.ember += loss;
    if (this.ember >= this.wand - 1e-9) this.caught = true;
    return this.caught;
  }

  get stalled(): boolean {
    return this.stall > 0;
  }

  /** How far ahead of the ember the wand is, in beats (null while the ember sleeps). */
  get gap(): number | null {
    return this.ember === null ? null : this.wand - this.ember;
  }
}
