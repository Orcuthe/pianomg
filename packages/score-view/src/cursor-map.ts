/** One place the sheet-music cursor can stop, in score-model beats. */
export interface CursorStep {
  /** Position in quarter-note beats from the start of the piece. */
  beat: number;
  /** 0-based bar index. */
  measureIndex: number;
}

/**
 * The cursor steps in time order, with only the first visit of each beat kept.
 * The renderer walks repeats twice; the timeline plays each bar once, so later visits are dropped.
 */
export function buildCursorMap(steps: readonly CursorStep[]): Array<CursorStep & { step: number }> {
  const seen = new Set<string>();
  const result: Array<CursorStep & { step: number }> = [];
  steps.forEach((s, step) => {
    const key = s.beat.toFixed(6);
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ ...s, step });
  });
  return result.sort((a, b) => a.beat - b.beat);
}

/**
 * Index into a cursor map of the step to show at `beat`: the last one that has started.
 * Before the first note this is the first step.
 */
export function stepIndexAt(map: ReadonlyArray<{ beat: number }>, beat: number): number {
  let lo = 0;
  let hi = map.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (map[mid]!.beat <= beat + 1e-6) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}
