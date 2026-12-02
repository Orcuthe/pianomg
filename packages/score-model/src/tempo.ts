import type { Score, TempoMark } from './types.js';

export const DEFAULT_BPM = 120;

/** Sort tempo marks, drop duplicates at the same beat (last one wins) and make sure beat 0 has a tempo. */
export function normalizeTempos(marks: TempoMark[]): TempoMark[] {
  const byStart = new Map<number, number>();
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    if (m.bpm > 0 && Number.isFinite(m.bpm)) byStart.set(m.start, m.bpm);
  }
  const sorted = [...byStart.entries()].map(([start, bpm]) => ({ start, bpm })).sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return [{ start: 0, bpm: DEFAULT_BPM }];
  if (sorted[0]!.start > 0) sorted.unshift({ start: 0, bpm: sorted[0]!.bpm });
  return sorted;
}

/**
 * Time in seconds at a beat, following the score's tempo changes.
 * `speed` scales the whole piece: 0.5 plays at half speed.
 */
export function secondsAt(score: Pick<Score, 'tempos'>, beat: number, speed = 1): number {
  const tempos = score.tempos;
  let seconds = 0;
  for (let i = 0; i < tempos.length; i++) {
    const t = tempos[i]!;
    const next = tempos[i + 1];
    const end = next && next.start < beat ? next.start : beat;
    if (end <= t.start) break;
    seconds += ((end - t.start) * 60) / t.bpm;
    if (!next || next.start >= beat) break;
  }
  return seconds / speed;
}

/** The beat reached after a number of seconds. The inverse of `secondsAt`. */
export function beatAt(score: Pick<Score, 'tempos'>, seconds: number, speed = 1): number {
  const tempos = score.tempos;
  let remaining = seconds * speed;
  for (let i = 0; i < tempos.length; i++) {
    const t = tempos[i]!;
    const next = tempos[i + 1];
    const segmentSeconds = next ? ((next.start - t.start) * 60) / t.bpm : Infinity;
    if (remaining <= segmentSeconds) return t.start + (remaining * t.bpm) / 60;
    remaining -= segmentSeconds;
  }
  return 0;
}

/** The written tempo (quarter notes per minute) in effect at a beat. */
export function bpmAt(score: Pick<Score, 'tempos'>, beat: number): number {
  let bpm = score.tempos[0]?.bpm ?? DEFAULT_BPM;
  for (const t of score.tempos) {
    if (t.start <= beat) bpm = t.bpm;
    else break;
  }
  return bpm;
}
