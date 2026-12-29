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

/** How much longer a held note (under a pause, a fermata) lasts: half as long again. */
export const HOLD_STRETCH = 1.5;

/**
 * Pauses (fermatas): each note under one is held half as long again, by slowing the music while it sounds. Notes
 * starting together share one pause, as long as the longest of them. Returns the tempos with the pauses in, and
 * where they are.
 */
export function holdPauses(
  tempos: TempoMark[],
  notes: ReadonlyArray<{ start: number; duration: number; articulations?: readonly string[] }>,
): { tempos: TempoMark[]; holds: Array<{ start: number; end: number }> } {
  const spans: Array<{ start: number; end: number }> = [];
  for (const n of notes) {
    if (!n.articulations?.includes('fermata') || n.duration <= 0) continue;
    const same = spans.find((s) => Math.abs(s.start - n.start) < 1e-6);
    if (same) same.end = Math.max(same.end, n.start + n.duration);
    else spans.push({ start: n.start, end: n.start + n.duration });
  }
  if (!spans.length) return { tempos, holds: [] };
  // Overlapping pauses become one.
  spans.sort((a, b) => a.start - b.start);
  const holds: Array<{ start: number; end: number }> = [];
  for (const s of spans) {
    const last = holds[holds.length - 1];
    if (last && s.start <= last.end + 1e-6) last.end = Math.max(last.end, s.end);
    else holds.push({ ...s });
  }
  const written = { tempos };
  const held = (beat: number) => holds.some((h) => beat >= h.start - 1e-6 && beat < h.end - 1e-6);
  const points = [...new Set([...tempos.map((t) => t.start), ...holds.flatMap((h) => [h.start, h.end])])].sort((a, b) => a - b);
  const out: TempoMark[] = [];
  for (const start of points) {
    const bpm = bpmAt(written, start) / (held(start) ? HOLD_STRETCH : 1);
    if (out.length && Math.abs(out[out.length - 1]!.bpm - bpm) < 1e-9) continue;
    out.push({ start, bpm });
  }
  return { tempos: normalizeTempos(out), holds };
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
