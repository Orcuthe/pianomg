import { notes as drillNotes } from '@pianomg/drill-engine';
import type { Random } from '@pianomg/drill-engine';
import type { Player } from './players.js';
import type { Tune, TuneNote } from './journey.js';

/**
 * The Golem Yard (formerly the Crystal Caves): a rhythm to stomp. The rhythm scrolls by on a
 * one-line stave with the war drum beating every beat, and the child plays it on any key: only
 * when each note starts matters, not which key. Each stomp on time lays a stone in the village
 * wall; a note missed leaves a gap, and a stomp where no note starts makes the golem stumble.
 * Nothing is lost by a slip.
 *
 * Six stages. The first four read rhythm, as in the journeys' tunes: crotchets and minims; rests; quavers;
 * dotted rhythms, each mixing in what came before. The last two train a steady pulse: the drum
 * falls silent for a bar, then for two, and the golem must keep marching on the child's own beat.
 * The tempo creeps up as the child gets steadier.
 */

export type RhythmStage = 1 | 2 | 3 | 4 | 5 | 6;
export const RHYTHM_STAGES: Record<RhythmStage, string> = {
  1: 'Crotchets and minims',
  2: 'Rests',
  3: 'Quavers',
  4: 'Dotted rhythms',
  5: 'Keep the beat when the drum stops',
  6: 'Longer silences',
};

/** The last stage. */
export const RHYTHM_LAST_STAGE: RhythmStage = 6;

/** The rhythms each stage reads: the pulse stages use plainer rhythms, so the beat is the challenge. */
const READS: Record<RhythmStage, 1 | 2 | 3 | 4> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 2, 6: 3 };

/** Bars in a cave's rhythm. */
export const RHYTHM_BARS = 8;

/** A bar's rhythm: lengths in beats, negative for a rest. */
type Bar = readonly number[];

/** Each stage's own bars. Quavers come in pairs on the beat, and nothing crosses the middle of the bar. */
const BARS: Record<1 | 2 | 3 | 4, readonly Bar[]> = {
  1: [
    [1, 1, 1, 1],
    [2, 1, 1],
    [1, 1, 2],
    [2, 2],
    [1, 2, 1],
    [3, 1],
  ],
  2: [
    [1, -1, 1, 1],
    [1, 1, -1, 1],
    [1, 1, 1, -1],
    [2, -1, 1],
    [-1, 1, 1, 1],
    [1, -1, 2],
  ],
  3: [
    [0.5, 0.5, 1, 1, 1],
    [1, 0.5, 0.5, 1, 1],
    [1, 1, 0.5, 0.5, 1],
    [1, 1, 1, 0.5, 0.5],
    [0.5, 0.5, 0.5, 0.5, 2],
    [1, 0.5, 0.5, 2],
    [0.5, 0.5, 1, -1, 1],
  ],
  4: [
    [1.5, 0.5, 1, 1],
    [1, 1, 1.5, 0.5],
    [1.5, 0.5, 2],
    [1.5, 0.5, 1.5, 0.5],
    [2, 1.5, 0.5],
    [-0.5, 0.5, 1, 1, 1],
  ],
};

/** Where a rhythm ends: a held note. */
const LAST_BARS: readonly Bar[] = [[4], [2, 2], [1, 1, 2]];

/** The line the rhythm is written on: a B, the stave's middle line. */
const LINE = drillNotes('treble:B4')[0]!;

/**
 * Make up a rhythm for a stage: eight bars, mostly the stage's own bars with some from earlier
 * stages, never the same bar three times running, starting on a note and ending on a held one.
 * Rests are notes with `child` false (nothing to tap); every other note is the child's.
 */
export function makeRhythm(stage: RhythmStage, random: Random, bars = RHYTHM_BARS): Tune {
  const reads = READS[stage];
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;
  const earlier = ([1, 2, 3, 4] as const).filter((s) => s < reads).flatMap((s) => BARS[s]);
  const chosen: Bar[] = [];
  for (let bar = 0; bar < bars; bar++) {
    if (bar === bars - 1) {
      chosen.push(pick(LAST_BARS));
      continue;
    }
    let b: Bar;
    let tries = 0;
    do {
      b = earlier.length && random() < 0.35 ? pick(earlier) : pick(BARS[reads]);
      tries++;
    } while (tries < 20 && ((bar === 0 && b[0]! < 0) || (bar >= 2 && chosen[bar - 1] === b && chosen[bar - 2] === b)));
    chosen.push(b);
  }
  const notes: TuneNote[] = [];
  chosen.forEach((lengths, bar) => {
    let beat = 0;
    for (const l of lengths) {
      const length = Math.abs(l);
      notes.push({ bar, beat, length, note: LINE, child: l > 0, ...(l < 0 ? { rest: true } : {}) });
      beat += length;
    }
  });
  return { notes, chords: chosen.map(() => ({ root: 0, name: 'C', tones: [0, 4, 7] })) };
}

/**
 * The bars in which the drum falls silent: none before stage 5. Stage 5 has two silent bars,
 * stage 6 two silent stretches of two bars. Never the first two bars (the beat must be set
 * first) nor the last (the drum comes back to finish), and the drum always plays for at least a
 * bar between silences so the child can check their beat against it.
 */
export function silentBars(stage: RhythmStage, random: Random, bars = RHYTHM_BARS): Set<number> {
  const silent = new Set<number>();
  if (stage < 5) return silent;
  const length = stage === 5 ? 1 : 2;
  const first = 2;
  const last = bars - 2; // the latest bar a silence may cover
  // Two stretches, with at least one drummed bar between them: every way they fit, one chosen.
  const ways: Array<[number, number]> = [];
  for (let a = first; a + length - 1 <= last; a++)
    for (let b = a + length + 1; b + length - 1 <= last; b++) ways.push([a, b]);
  if (!ways.length) return silent;
  const [a, b] = ways[Math.floor(random() * ways.length)]!;
  for (let i = 0; i < length; i++) {
    silent.add(a + i);
    silent.add(b + i);
  }
  return silent;
}

// ---- Judging ----

export type TapResult = 'sure' | 'wobble' | 'missed';

/** Seconds either side: within `sure` is spot on, within `early`/`late` a wobble. Narrowed for quick notes. */
export const TAP_WINDOWS = { sure: 0.1, early: 0.25, late: 0.3 };

/**
 * How far each note's window reaches, in seconds: the usual windows, narrowed so it never reaches
 * more than halfway to the note before or after, so a tap can't be claimed by two notes.
 */
export function tapWindows(due: readonly number[], i: number): { sure: number; early: number; late: number } {
  const before = i > 0 ? due[i]! - due[i - 1]! : Infinity;
  const after = i < due.length - 1 ? due[i + 1]! - due[i]! : Infinity;
  const early = Math.min(TAP_WINDOWS.early, before / 2);
  const late = Math.min(TAP_WINDOWS.late, after / 2);
  return { sure: Math.min(TAP_WINDOWS.sure, early, late), early, late };
}

/**
 * Judge the tap for note `i` (due at `due[i]`, page-clock seconds) from the taps heard (any key),
 * taking the one nearest its beat in its window that no earlier note has claimed. Marks the tap
 * used. Returns the result and how early (negative) or late it was.
 */
export function judgeTap(due: readonly number[], i: number, taps: readonly number[], used: Set<number>): { result: TapResult; offset: number | null } {
  const at = due[i]!;
  const w = tapWindows(due, i);
  let best = -1;
  taps.forEach((t, k) => {
    if (used.has(k) || t < at - w.early || t > at + w.late) return;
    if (best < 0 || Math.abs(t - at) < Math.abs(taps[best]! - at)) best = k;
  });
  if (best < 0) return { result: 'missed', offset: null };
  used.add(best);
  const offset = taps[best]! - at;
  return { result: Math.abs(offset) <= w.sure ? 'sure' : 'wobble', offset };
}

/** Taps no note claimed, from just before the first note to just after the last: taps where nothing starts. */
export function strayTaps(due: readonly number[], taps: readonly number[], used: ReadonlySet<number>): number {
  if (!due.length) return 0;
  const from = due[0]! - TAP_WINDOWS.early;
  const to = due[due.length - 1]! + TAP_WINDOWS.late;
  return taps.filter((t, k) => !used.has(k) && t >= from && t <= to).length;
}

export interface RhythmScore {
  taps: number;
  /** In the bars the drum was silent: how many notes, how many on time, and the typical timing. */
  silent?: { notes: number; onTime: number; typicalOffset: number | null };
  counts: Record<TapResult, number>;
  /** Taps where no note started. */
  strays: number;
  /** 0 to 1: spot on counts fully, a wobble 0.7, a miss nothing; each stray tap takes off half a note. */
  score: number;
  stars: 1 | 2 | 3;
  /** Typical timing, in seconds: negative is early. */
  typicalOffset: number | null;
}

const TAP_VALUE: Record<TapResult, number> = { sure: 1, wobble: 0.7, missed: 0 };

/** The typical (middle) timing of some results, in seconds: negative is early. */
function typical(results: ReadonlyArray<{ offset: number | null }>): number | null {
  const offsets = results.map((r) => r.offset).filter((o): o is number => o !== null).sort((a, b) => a - b);
  return offsets.length ? offsets[Math.floor(offsets.length / 2)]! : null;
}

/**
 * Score a rhythm. `inSilence`, when given, says which results fell in bars where the drum was
 * silent, for the report on keeping the beat.
 */
export function scoreRhythm(results: ReadonlyArray<{ result: TapResult; offset: number | null }>, strays: number, inSilence?: readonly boolean[]): RhythmScore {
  const counts: Record<TapResult, number> = { sure: 0, wobble: 0, missed: 0 };
  for (const r of results) counts[r.result]++;
  const n = results.length;
  const raw = results.reduce((s, r) => s + TAP_VALUE[r.result], 0) - strays * 0.5;
  const score = n ? Math.max(0, raw / n) : 0;
  const quiet = inSilence ? results.filter((_, i) => inSilence[i]) : [];
  return {
    taps: n,
    counts,
    strays,
    score,
    stars: score >= 0.9 ? 3 : score >= 0.7 ? 2 : 1,
    typicalOffset: typical(results),
    ...(quiet.length ? { silent: { notes: quiet.length, onTime: quiet.filter((r) => r.result !== 'missed').length, typicalOffset: typical(quiet) } } : {}),
  };
}

// ---- Progress ----

export interface RhythmProgress {
  stage: RhythmStage;
  /** Crotchet beats a minute. */
  tempo: number;
  best: number;
}

export const RHYTHM_START_TEMPO = 60;
export const RHYTHM_TOP_TEMPO = 100;

/** Kept under `caves` in saves, from when the yard was the Crystal Caves. */
export function rhythmProgress(player: Player): RhythmProgress {
  return player.caves ?? { stage: 1, tempo: RHYTHM_START_TEMPO, best: 0 };
}

/** As the journeys: three stars moves on a stage (or, at the last, speeds up); two or more nudges the tempo up. */
export function recordRhythm(player: Player, score: RhythmScore): { stageUp: boolean; tempoUp: boolean } {
  const p = { ...rhythmProgress(player) };
  let stageUp = false;
  let tempoUp = false;
  if (score.stars === 3 && p.stage < RHYTHM_LAST_STAGE) {
    p.stage = (p.stage + 1) as RhythmStage;
    p.tempo = RHYTHM_START_TEMPO;
    p.best = 0;
    stageUp = true;
  } else {
    if (score.stars >= 2 && p.tempo < RHYTHM_TOP_TEMPO) {
      p.tempo = Math.min(RHYTHM_TOP_TEMPO, p.tempo + 6);
      tempoUp = true;
    }
    p.best = Math.max(p.best, score.stars);
  }
  player.caves = p;
  return { stageUp, tempoUp };
}

/** Gold for a round in the yard, the golem's builder's wages: two for each stone laid spot on, one for a wobble. */
export const rhythmGold = (score: RhythmScore): number => score.counts.sure * 2 + score.counts.wobble;

/** Stones laid in the village wall: one for each note on time or nearly. */
export const wallStones = (score: RhythmScore): number => score.counts.sure + score.counts.wobble;

/** The wall's stretches, and the stones each takes: the wall grows round the village as stones are laid. */
export const WALL_STRETCHES = [
  { stones: 0, name: 'Footings' },
  { stones: 60, name: 'A low wall' },
  { stones: 180, name: 'A wall to the gate' },
  { stones: 400, name: 'Half way round' },
  { stones: 750, name: 'Most of the way round' },
  { stones: 1200, name: 'All the way round' },
  { stones: 2000, name: 'With battlements' },
] as const;

/** How far the wall has come: the stretch reached, and the stones to the next. */
export function wallProgress(stones: number): { name: string; stretch: number; of: number; toNext: number | null; fraction: number } {
  let i = 0;
  while (i + 1 < WALL_STRETCHES.length && stones >= WALL_STRETCHES[i + 1]!.stones) i++;
  const next = WALL_STRETCHES[i + 1];
  const top = WALL_STRETCHES[WALL_STRETCHES.length - 1]!.stones;
  return { name: WALL_STRETCHES[i]!.name, stretch: i, of: WALL_STRETCHES.length - 1, toNext: next ? next.stones - stones : null, fraction: Math.min(1, stones / top) };
}

/** Three stars finds a blueprint scrap one time in two. */
export const rhythmScraps = (score: RhythmScore, random: Random): number => (score.stars === 3 && random() < 0.5 ? 1 : 0);

export function parseRhythmProgress(data: unknown): RhythmProgress | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const v = data as Partial<RhythmProgress>;
  const stage = [1, 2, 3, 4, 5, 6].includes(v.stage as number) ? (v.stage as RhythmStage) : 1;
  const tempo = typeof v.tempo === 'number' ? Math.max(RHYTHM_START_TEMPO, Math.min(RHYTHM_TOP_TEMPO, Math.round(v.tempo))) : RHYTHM_START_TEMPO;
  return { stage, tempo, best: typeof v.best === 'number' ? Math.max(0, Math.min(3, v.best)) : 0 };
}

