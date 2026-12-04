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

describe('forged item wording', () => {
  it('explains the grade, cracks and cooling, and what to do next', async () => {
    const { forgedLines } = await import('../src/text.js');
    const summary = { notes: 8, firstTryRate: 0.75, confusions: [], wrongDistances: {}, missedNotes: [], slowNotes: [], reviewQueue: [] } as never;
    const lines = forgedLines(
      { quality: 'tempered', edge: null, hot: true, darkQuench: true, metal: 'iron' },
      { notes: 8, cracks: 1, cooled: 2, typicalReaction: 1.6, accuracy: 5 / 6 },
      { ...(summary as object), typicalReaction: 1.6, fastest: null, timeouts: 2, fizzles: 0, octaveSlips: 0, longestStreak: 3, instantNotes: 0, items: 8, correctRate: 1, duration: 20 } as never,
      { open: true, reason: '' },
    );
    expect(lines[0]).toBe('5 of 6 notes struck true first time (83%).');
    expect(lines).toContain('The steel cracked once: a wrong key costs quality.');
    expect(lines.some((l) => l.startsWith('The metal cooled twice. It only needed reheating'))).toBe(true);
    expect(lines).toContain('No edge this time: an edge needs at least 85% struck true.');
    expect(lines.some((l) => l.startsWith('Dark-quenched'))).toBe(true);
  });
});

describe('one strike, one note', () => {
  it('keeps the note being asked for, else the same letter, else the nearest', async () => {
    const { pickOne } = await import('../src/inputs.js');
    const n = (midi: number, confidence = 0.9) => ({ type: 'on' as const, midi, time: 1, source: 'mic', confidence });
    expect(pickOne([n(72), n(60)], [60]).midi).toBe(60); // the note and its octave
    expect(pickOne([n(67), n(55, 0.6)], [55, 64]).midi).toBe(55);
    expect(pickOne([n(79), n(65)], [67]).midi).toBe(79); // same letter, octave out: the microphone's usual slip
    expect(pickOne([n(50), n(65)], [64]).midi).toBe(65); // nearest the boulder
    expect(pickOne([n(50, 0.6), n(65, 0.95)], []).midi).toBe(65); // nothing asked: the surest
  });
});

describe('microphone check-up', () => {
  it('goes up the white keys and back down, the turns not repeated', async () => {
    const { checkupPrompts } = await import('../src/diag.js');
    const once = checkupPrompts('middle', 1).map((n) => n.pitch.name);
    expect(once).toHaveLength(29);
    expect(once.slice(0, 3)).toEqual(['C3', 'D3', 'E3']);
    expect(once[14]).toBe('C5');
    expect(once.at(-1)).toBe('C3');
    expect(checkupPrompts('middle', 2)).toHaveLength(57);
    expect(checkupPrompts('wide', 1)).toHaveLength(57);
  });

  it('keeps a steady beat: three to count in, play, hold, let go, a quiet gap', async () => {
    const { schedule } = await import('../src/diag.js');
    const [a, b] = schedule(2, 10, 0.5);
    expect(a).toEqual({ readyAt: 10, cueAt: 11.5, letGoAt: 12.5, endAt: 13 });
    expect(b!.readyAt).toBe(13);
  });

  it('judges the first note in answer time, counts notes in the gaps, and writes a report that can be pasted', async () => {
    const { checkupReport, verdict, encodeWav } = await import('../src/diag.js');
    const { parseNote } = await import('@pianomg/drill-engine');
    const h = (midi: number, at = 0.5, confidence = 0.9) => ({ midi, at, confidence, velocity: 0.6 });
    const c4 = parseNote('C4');
    const times = { readyAt: 0, cueAt: 1.8, letGoAt: 3, endAt: 3.6 };
    const entries = [
      { index: 0, expected: c4, ...times, raw: [h(60), h(72, 0.5, 0.6)], picked: [h(60)] },
      { index: 1, expected: c4, ...times, raw: [h(72)], picked: [h(72)] },
      { index: 2, expected: c4, ...times, raw: [h(64, -1.2), h(62)], picked: [h(64, -1.2), h(62)] }, // a stray while counting in
      { index: 3, expected: c4, ...times, raw: [], picked: [] },
    ];
    expect(entries.map(verdict)).toEqual(['right', 'octave', 'near', 'nothing']);
    const report = checkupReport(entries, { started: new Date(0), device: 'Test tablet', microphone: 'Built-in', sampleRate: 48000, roomThreshold: 1.2, range: 'middle', rounds: 1, pace: 'steady' });
    expect(report).toContain('Right: 1 of 4 (25%)');
    expect(report).toContain('Octave out: 1. Next-door note: 1. Other wrong note: 0. Nothing heard: 1.');
    expect(report).toContain('Heard in the quiet gaps, where there should be nothing: 1 note (around 1 of 4 notes)');
    expect(report).toContain('From "Play!" to the note heard: typically 0.50 s');
    expect(report).toMatch(/C4\s+1\/4\s+heard C5, D4, nothing/);
    expect(report).toMatch(/1 C4\s+right\s+C4\* 0\.90 @0\.50s \| C5 0\.60 @0\.50s/);
    expect(report).toMatch(/E4\* 0\.90 @-1\.20s \(gap\)/);
    const wav = encodeWav(new Float32Array([0, 0.5, -1]), 48000);
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF');
    expect(wav.length).toBe(44 + 6);
  });
});
