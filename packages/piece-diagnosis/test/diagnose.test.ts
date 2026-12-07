import { describe, expect, it } from 'vitest';
import type { NoteResult, Grade } from '@pianomg/performance-matcher';
import type { Score, Section } from '@pianomg/score-model';
import { diagnoseSection, runScore, type Run } from '../src/index.js';
import { score } from './build.js';

// Two bars a beat apart in each hand: right hand C D E F | G A B C, left hand C3 on every beat.
const s: Score = score([
  ...[60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => [m, i] as [number, number]),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((b) => [48, b] as [number, number]),
]);
const section: Section = { index: 0, label: 'A', from: 0, to: 1, firstNumber: '1', lastNumber: '2' };

/** Results for every note, `perfect` unless `grade` says otherwise for that note. */
function play(grade: (n: Score['notes'][number]) => Grade | null = () => 'perfect', extra: NoteResult[] = [], offset: (n: Score['notes'][number]) => number = () => 0): NoteResult[] {
  const out: NoteResult[] = s.notes.map((n) => {
    const g = grade(n) ?? 'perfect';
    return { grade: g, midi: n.pitch.midi, measureIndex: n.measureIndex, noteId: n.id, beat: n.start, ...(g === 'missed' ? {} : { offset: offset(n) }) };
  });
  return [...out, ...extra];
}
const run = (results: NoteResult[], more: Partial<Run> = {}): Run => ({ results, speed: 1, hands: ['right', 'left'], ...more });
const kinds = (d: ReturnType<typeof diagnoseSection>) => d.problems.map((p) => p.kind);

describe('why a section went wrong', () => {
  it('finds nothing in a clean run', () => {
    const d = diagnoseSection(s, section, [run(play())]);
    expect(d.score).toBe(100);
    expect(d.problems).toEqual([]);
  });

  it('wrong notes in the same bars twice: notes not learnt, sure', () => {
    const bar2wrong = play(
      (n) => (n.measureIndex === 1 && n.hand === 'right' && n.start < 7 ? 'missed' : null),
      [{ grade: 'wrong', midi: 66, measureIndex: 1, beat: 4.1 }],
    );
    const once = diagnoseSection(s, section, [run(bar2wrong)]);
    expect(once.problems[0]).toMatchObject({ kind: 'notes', fix: 'copyMe', bars: [1, 1], confidence: 'likely', found: 'Bar 2 had wrong notes' });
    const twice = diagnoseSection(s, section, [run(bar2wrong), run(bar2wrong)]);
    expect(twice.problems[0]).toMatchObject({ kind: 'notes', confidence: 'sure' });
  });

  it('one hand clean, the other not: the weak hand', () => {
    const d = diagnoseSection(s, section, [run(play((n) => (n.hand === 'left' && n.start % 2 === 0 ? 'missed' : null)))]);
    expect(d.problems.find((p) => p.kind === 'weakHand')).toMatchObject({ hand: 'left', fix: 'handAlone' });
  });

  it('right notes, uneven timing: rhythm', () => {
    const d = diagnoseSection(s, section, [run(play((n) => (n.start % 2 ? 'late' : n.start % 4 === 2 ? 'early' : null)))]);
    expect(kinds(d)).toEqual(['rhythm']);
    expect(d.problems[0]!.fix).toBe('tapRhythm');
  });

  it('a hold-up into the next bar: the joins', () => {
    const d = diagnoseSection(s, section, [run(play((n) => (n.start === 4 ? 'late' : null)))]);
    expect(d.problems[0]).toMatchObject({ kind: 'join', bars: [0, 1], found: 'There was a hold-up going into bar 2', fix: 'joinTheJoins' });
  });

  it('falls apart after a slip: recovery', () => {
    const d = diagnoseSection(s, section, [run(play((n) => (n.start >= 5 ? 'missed' : null)), { hands: ['right'] })]);
    expect(kinds(d)).toContain('recovery');
  });

  it('fine slowly, not at full speed: speed', () => {
    const slow = run(play(), { speed: 0.8 });
    const fast = run(play((n) => (n.start % 2 ? 'late' : n.start === 2 || n.start === 6 ? 'missed' : null)), { speed: 1 });
    expect(runScore(fast.results)).toBeLessThan(70);
    expect(kinds(diagnoseSection(s, section, [slow, fast]))).toContain('speed');
    // Without a good slow run, it isn't a speed problem.
    expect(kinds(diagnoseSection(s, section, [fast]))).not.toContain('speed');
  });

  it('chords apart between the hands, on a digital piano only: coordination', () => {
    const apart = play(() => 'good', [], (n) => (n.hand === 'left' ? 0.09 : 0));
    expect(kinds(diagnoseSection(s, section, [run(apart, { source: 'midi' })]))).toContain('coordination');
    expect(kinds(diagnoseSection(s, section, [run(apart, { source: 'mic' })]))).not.toContain('coordination');
  });

  it('gives at most two problems, the most important first', () => {
    const messy = play((n) => (n.measureIndex === 1 && n.hand === 'left' ? 'missed' : n.start % 2 ? 'late' : null));
    const d = diagnoseSection(s, section, [run(messy)]);
    expect(d.problems.length).toBeLessThanOrEqual(2);
    expect(d.problems[0]!.kind).toBe('notes');
  });
});
