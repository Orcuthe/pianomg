import type { NoteEvent, Score } from '@pianomg/score-model';
import type { Step, StepOptions } from './types.js';

/** Notes this close together, in beats, count as struck together. A 64th note is 1/16 beat. */
const TOGETHER = 1 / 32;

/**
 * The moments the learner must play, in order: each single note or chord in the chosen hands.
 * Grace notes are left out, since beginners aren't held up by them.
 */
export function buildSteps(score: Score, options: StepOptions = {}): Step[] {
  const hands = new Set(options.hands ?? ['right', 'left']);
  const bars = options.bars;
  const lo = bars ? Math.min(bars[0], bars[1]) : -Infinity;
  const hi = bars ? Math.max(bars[0], bars[1]) : Infinity;
  const steps: Step[] = [];
  let group: NoteEvent[] = [];
  const flush = () => {
    if (group.length === 0) return;
    const first = group[0]!;
    steps.push({
      index: steps.length,
      beat: first.start,
      measureIndex: first.measureIndex,
      notes: group,
      keys: [...new Set(group.map((n) => n.pitch.midi))].sort((a, b) => a - b),
    });
    group = [];
  };
  for (const note of score.notes) {
    if (note.grace || !hands.has(note.hand)) continue;
    if (note.measureIndex < lo || note.measureIndex > hi) continue;
    if (group.length && note.start - group[0]!.start > TOGETHER) flush();
    group.push(note);
  }
  flush();
  return steps;
}
