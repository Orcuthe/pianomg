import { describe, expect, it } from 'vitest';
import { DRILL_STYLES, DrillSession, NOTE_SETS, StatsBook, notes, seededRandom, simulate } from '@pianomg/drill-engine';
import { debrief, keyName, mistakePattern, noteLabel, readinessText } from '../src/text.js';

describe('debrief wording', () => {
  it('names notes the way a learner reads them', () => {
    expect(noteLabel(notes('bass:C4')[0]!)).toBe('middle C (bass)');
    expect(noteLabel(notes('F#3')[0]!)).toBe('F♯3');
    expect(noteLabel(notes('Bb2')[0]!)).toBe('B♭2');
    expect(keyName(61)).toBe('C♯4');
  });

  it('sums up a drill in short plain lines', () => {
    const drill = new DrillSession({ ...DRILL_STYLES.accuracy, pool: NOTE_SETS.landmarks(), random: seededRandom(1) });
    const lines = debrief(simulate(drill, { accuracy: 0.8, reaction: 1.3, octaveSlips: 0 }, { random: seededRandom(2) }));
    expect(lines[0]).toMatch(/^\d+ of 20 right first time \(\d+%\)\.$/);
    expect(lines[1]).toMatch(/^Typical answer \d\.\d s\. Quickest: .+ in \d\.\d s\.$/);
    expect(lines.some((l) => l.startsWith('Needs work:'))).toBe(true);
  });

  it('spots a pattern in how far off mistakes were', () => {
    expect(mistakePattern({ 1: 5, 2: 1 })).toMatch(/next door/);
    expect(mistakePattern({ 2: 4, 1: 1 })).toMatch(/count lines and spaces/);
    expect(mistakePattern({ 7: 2, 1: 1, 3: 1 })).toMatch(/wrong octave/);
    expect(mistakePattern({ 1: 1, 2: 1 })).toBeNull();
  });

  it('says why the clock should wait', () => {
    const pool = NOTE_SETS.landmarks();
    const stats = new StatsBook();
    expect(readinessText(stats.readiness(pool), pool.length)).toMatch(/^New notes/);
    simulate(new DrillSession({ ...DRILL_STYLES.accuracy, pool, stats, random: seededRandom(3), end: { items: 30 } }), { accuracy: 0.7, reaction: 1 }, { random: seededRandom(4) });
    expect(readinessText(stats.readiness(pool), pool.length)).toMatch(/Not ready for the clock yet: \d+% right first time \(aim for 90%\)/);
  });
});
