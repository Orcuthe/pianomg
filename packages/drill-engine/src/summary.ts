import type { DrillNote } from './notes.js';
import { median } from './random.js';
import type { ItemResult } from './session.js';

export interface Confusion {
  expected: DrillNote;
  played: string;
  count: number;
}

/** The end-of-drill debrief, in numbers. The game layer turns it into words and rewards. */
export interface DrillSummary {
  items: number;
  /** Notes asked (a three-note pattern counts three). */
  notes: number;
  /** Share of notes right first time, 0 to 1. The main measure of reading accuracy. */
  firstTryRate: number;
  /** Share of notes found in the end. */
  correctRate: number;
  /** Middle reaction time for correct notes, in seconds. */
  typicalReaction: number | null;
  /** The quickest correct note. */
  fastest: { note: DrillNote; reaction: number } | null;
  /** Correct but slower than the "slow" threshold: known, but not yet instant. */
  slowNotes: DrillNote[];
  /** Not right first time (wrong key or out of time). */
  missedNotes: DrillNote[];
  /**
   * Notes for extra practice next: missed first, then slow. Each note once.
   * This is what feeds a review drill.
   */
  reviewQueue: DrillNote[];
  /** What was played instead, most common first. */
  confusions: Confusion[];
  /**
   * How far off wrong keys were, in lines and spaces: { 1: 6, 2: 3 } means six wrong keys
   * one step away and three a third away. Mostly 1s suggest line/space slips; 2s, miscounting.
   */
  wrongDistances: Record<number, number>;
  /** Right letter, wrong octave (accepted or not). */
  octaveSlips: number;
  timeouts: number;
  fizzles: number;
  /** The most items in a row that were clean. */
  longestStreak: number;
  /** Notes known instantly in this drill (right first time and under the fluent threshold). */
  instantNotes: number;
  duration: number;
}

export function summarise(
  results: readonly ItemResult[],
  context: { duration: number; fizzles: number; slow: number; fluent: number },
): DrillSummary {
  const outcomes = results.flatMap((r) => r.notes);
  const reactions: number[] = [];
  let fastest: DrillSummary['fastest'] = null;
  const slow = new Map<string, DrillNote>();
  const missed = new Map<string, DrillNote>();
  let instant = 0;
  for (const o of outcomes) {
    if (o.correct && o.reaction !== null) {
      reactions.push(o.reaction);
      if (o.firstTry && (!fastest || o.reaction < fastest.reaction)) fastest = { note: o.note, reaction: o.reaction };
      if (o.reaction > context.slow) slow.set(o.note.key, o.note);
      if (o.firstTry && o.reaction <= context.fluent) instant++;
    }
    if (!o.firstTry || !o.correct) missed.set(o.note.key, o.note);
  }

  const confusionMap = new Map<string, Confusion>();
  const wrongDistances: Record<number, number> = {};
  let octaveSlips = outcomes.filter((o) => o.octaveSlip).length;
  for (const w of results.flatMap((r) => r.wrong)) {
    const id = `${w.expected.key}>${w.played}`;
    const entry = confusionMap.get(id) ?? { expected: w.expected, played: w.played, count: 0 };
    entry.count++;
    confusionMap.set(id, entry);
    const d = Math.abs(w.steps);
    wrongDistances[d] = (wrongDistances[d] ?? 0) + 1;
    if (w.wrongOctave) octaveSlips++;
  }

  let streak = 0;
  let longestStreak = 0;
  for (const r of results) {
    streak = r.outcome === 'clean' ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
  }

  const reviewQueue = [...missed.values(), ...[...slow.values()].filter((n) => !missed.has(n.key))];
  const count = outcomes.length;
  return {
    items: results.length,
    notes: count,
    firstTryRate: count === 0 ? 0 : outcomes.filter((o) => o.firstTry && o.correct).length / count,
    correctRate: count === 0 ? 0 : outcomes.filter((o) => o.correct).length / count,
    typicalReaction: median(reactions),
    fastest,
    slowNotes: [...slow.values()],
    missedNotes: [...missed.values()],
    reviewQueue,
    confusions: [...confusionMap.values()].sort((a, b) => b.count - a.count),
    wrongDistances,
    octaveSlips,
    timeouts: results.filter((r) => r.outcome === 'timeout').length,
    fizzles: context.fizzles,
    longestStreak,
    instantNotes: instant,
    duration: context.duration,
  };
}
