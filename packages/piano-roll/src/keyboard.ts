import type { Score } from '@pianomg/score-model';

/** One key on the drawn keyboard, in CSS pixels from the left edge. */
export interface KeyRect {
  midi: number;
  x: number;
  width: number;
  black: boolean;
}

/** The 88 keys of a full piano: A0 (21) to C8 (108). */
export const FULL_RANGE: readonly [number, number] = [21, 108];

const BLACK = new Set([1, 3, 6, 8, 10]);
/** Black keys sit off-centre between white keys, as on a real keyboard. Offsets are in white-key widths. */
const BLACK_OFFSET: Record<number, number> = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 };
const BLACK_WIDTH = 0.6;

export function isBlackKey(midi: number): boolean {
  return BLACK.has(((midi % 12) + 12) % 12);
}

/**
 * The range of keys a score needs, widened a little and to white keys at both ends,
 * and to at least two octaves so a short piece still looks like a keyboard.
 */
export function fitRange(score: Score, padding = 2, minKeys = 25): [number, number] {
  if (score.notes.length === 0) return [48, 72];
  let low = Infinity;
  let high = -Infinity;
  for (const note of score.notes) {
    low = Math.min(low, note.pitch.midi);
    high = Math.max(high, note.pitch.midi);
  }
  low -= padding;
  high += padding;
  while (high - low + 1 < minKeys) {
    low--;
    if (high - low + 1 < minKeys) high++;
  }
  low = Math.max(FULL_RANGE[0], low);
  high = Math.min(FULL_RANGE[1], high);
  while (isBlackKey(low) && low > FULL_RANGE[0]) low--;
  while (isBlackKey(high) && high < FULL_RANGE[1]) high++;
  return [low, high];
}

/** Lays out the keys from `low` to `high` across `width` pixels. White keys share the width equally. */
export function keyboardLayout(low: number, high: number, width: number): KeyRect[] {
  const whites: number[] = [];
  for (let m = low; m <= high; m++) if (!isBlackKey(m)) whites.push(m);
  const whiteWidth = width / Math.max(1, whites.length);
  const keys: KeyRect[] = [];
  let whiteIndex = 0;
  for (let m = low; m <= high; m++) {
    if (!isBlackKey(m)) {
      keys.push({ midi: m, x: whiteIndex * whiteWidth, width: whiteWidth, black: false });
      whiteIndex++;
    } else {
      // A black key sits on the line between the white key below it and the next one.
      const centre = (whiteIndex + (BLACK_OFFSET[m % 12] ?? 0)) * whiteWidth;
      const w = whiteWidth * BLACK_WIDTH;
      keys.push({ midi: m, x: centre - w / 2, width: w, black: true });
    }
  }
  return keys;
}
