import type { Score } from '@pianomg/score-model';
import type { NoteResult } from './types.js';

/** How one bar went, on a 0 to 100 scale. */
export interface BarReport {
  measureIndex: number;
  /** The bar number as printed. */
  measureNumber: string;
  score: number;
  /** Notes (Flow mode) or steps (Wait mode) played right. */
  right: number;
  /** Wrong notes played. */
  wrong: number;
  /** Notes not played in time (Flow mode only). */
  missed: number;
  /** Right notes that were early or late (Flow mode only). */
  offBeat: number;
  /** Right notes bang on the beat, graded Perfect (Flow mode only). */
  perfect: number;
  /** Long notes let go too soon (a little short, or cut off very early): only where note lengths are judged. */
  shortHeld?: number;
}

export interface Report {
  /** 0 to 100 across every bar played. Perfect and Good notes both count in full. */
  overall: number;
  /** Notes graded Perfect, and notes to play, across every bar (Flow mode; 0 in Wait mode). */
  perfect: number;
  notes: number;
  bars: BarReport[];
  /** Up to three bars that need the most work, worst first. */
  weakest: BarReport[];
  /** Bars to loop next (0-based, inclusive), or null when everything went well. */
  suggestedLoop: { from: number; to: number } | null;
  /** Practice speed to suggest for that loop, such as 0.75. */
  suggestedSpeed: number | null;
  /** One or two friendly sentences for the learner. */
  summary: string;
}

/** A bar counts as needing work below this score. */
const GOOD_ENOUGH = 90;

/** Turn Flow mode results into a report. */
export function flowReport(score: Score, results: readonly NoteResult[]): Report {
  const bars = new Map<number, { points: number; expected: number; right: number; wrong: number; missed: number; offBeat: number; perfect: number; shortHeld: number }>();
  const bar = (i: number) => {
    let b = bars.get(i);
    if (!b) bars.set(i, (b = { points: 0, expected: 0, right: 0, wrong: 0, missed: 0, offBeat: 0, perfect: 0, shortHeld: 0 }));
    return b;
  };
  for (const r of results) {
    const b = bar(r.measureIndex);
    // A long note let go too soon: a quarter of the note off if a little short, half if cut off very early.
    const verdict = r.hold?.verdict;
    if (verdict === 'short' || verdict === 'cut') {
      b.points -= verdict === 'cut' ? 0.5 : 0.25;
      b.shortHeld++;
    }
    switch (r.grade) {
      case 'perfect':
        b.points += 1;
        b.expected++;
        b.right++;
        b.perfect++;
        break;
      case 'good':
        // On time: full marks. Perfect is a bonus to celebrate, not a cost to Good.
        b.points += 1;
        b.expected++;
        b.right++;
        break;
      case 'early':
      case 'late':
        // Still the right note, just not on the beat: counts, but not as perfect.
        b.points += 0.75;
        b.expected++;
        b.right++;
        b.offBeat++;
        break;
      case 'missed':
        b.expected++;
        b.missed++;
        break;
      case 'wrong':
        // The right key at the wrong time costs nothing more: its note already counts as missed.
        if (!r.rightKey) b.wrong++;
        break;
    }
  }
  const reports = [...bars.entries()].map(([i, b]) => {
    // A wrong note costs a quarter of a note: enough to notice, not enough to discourage.
    const raw = b.expected ? (b.points - 0.25 * b.wrong) / b.expected : b.wrong ? 0 : 1;
    const report = toBar(score, i, raw, b.right, b.wrong, b.missed, b.offBeat, b.perfect);
    return b.shortHeld ? { ...report, shortHeld: b.shortHeld } : report;
  });
  return finish(reports);
}


function toBar(score: Score, i: number, raw: number, right: number, wrong: number, missed: number, offBeat: number, perfect: number): BarReport {
  return {
    measureIndex: i,
    measureNumber: score.measures[i]?.number ?? String(i + 1),
    score: Math.round(100 * Math.max(0, Math.min(1, raw))),
    right,
    wrong,
    missed,
    offBeat,
    perfect,
  };
}

function finish(bars: BarReport[]): Report {
  bars.sort((a, b) => a.measureIndex - b.measureIndex);
  const weight = (b: BarReport) => Math.max(1, b.right + b.missed);
  const total = bars.reduce((s, b) => s + weight(b), 0);
  const overall = total ? Math.round(bars.reduce((s, b) => s + b.score * weight(b), 0) / total) : 0;
  const weakest = bars
    .filter((b) => b.score < GOOD_ENOUGH)
    .sort((a, b) => a.score - b.score || a.measureIndex - b.measureIndex)
    .slice(0, 3);
  let suggestedLoop: Report['suggestedLoop'] = null;
  let suggestedSpeed: number | null = null;
  const worst = weakest[0];
  if (worst) {
    // Loop the worst bar, with a weak neighbour if there is one, since trouble often spans a bar line.
    const weak = (i: number) => bars.find((b) => b.measureIndex === i && b.score < GOOD_ENOUGH);
    const before = weak(worst.measureIndex - 1);
    const after = weak(worst.measureIndex + 1);
    const partner = !before ? after : !after ? before : before.score <= after.score ? before : after;
    suggestedLoop = {
      from: Math.min(worst.measureIndex, partner?.measureIndex ?? worst.measureIndex),
      to: Math.max(worst.measureIndex, partner?.measureIndex ?? worst.measureIndex),
    };
    suggestedSpeed = worst.score < 50 ? 0.6 : worst.score < 75 ? 0.75 : 0.9;
  }
  const perfect = bars.reduce((n, b) => n + b.perfect, 0);
  const notes = bars.reduce((n, b) => n + b.right + b.missed, 0);
  return { overall, perfect, notes, bars, weakest, suggestedLoop, suggestedSpeed, summary: summarise(overall, bars, suggestedLoop, suggestedSpeed) };
}

function summarise(overall: number, bars: BarReport[], loop: Report['suggestedLoop'], speed: number | null): string {
  if (bars.length === 0) return 'Nothing played yet.';
  const opening = overall >= 95 ? 'Brilliant!' : overall >= 80 ? 'Great playing!' : overall >= 60 ? 'Good work.' : 'A good start.';
  const short = bars.reduce((n, b) => n + (b.shortHeld ?? 0), 0);
  const hold = short ? ` ${short === 1 ? 'One long note was' : `${short} long notes were`} let go too soon: hold each for its full length.` : '';
  if (!loop || speed === null) return `${opening} Every bar went well.${hold}`;
  const name = (i: number) => bars.find((b) => b.measureIndex === i)?.measureNumber ?? String(i + 1);
  const which = loop.from === loop.to ? `bar ${name(loop.from)}` : `bars ${name(loop.from)} and ${name(loop.to)}`;
  return `${opening} Next, try looping ${which} at ${Math.round(speed * 100)}% speed.${hold}`;
}
