import { parseMusicXml } from '@pianomg/score-model';
import { describe, expect, it } from 'vitest';
import { FlowScorer, buildSteps, flowReport, playerTimeline, type NoteResult, type Timeline } from '../src/index.js';

// Three bars of 4/4 at 120 bpm (0.5 s a beat).
// Bar 1: right C5 D5 E5 F5 over a left C3+G3 chord (whole). Bar 2: right G5 (whole), left E3. Bar 3: right C5 E5 (halves), left C3.
const n = (step: string, octave: number, dur: number, staff: number, chord = false) =>
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${dur}</duration><staff>${staff}</staff></note>`;
const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>
${n('C', 5, 1, 1)}${n('D', 5, 1, 1)}${n('E', 5, 1, 1)}${n('F', 5, 1, 1)}<backup><duration>4</duration></backup>${n('C', 3, 4, 2)}${n('G', 3, 4, 2, true)}</measure>
<measure number="2">${n('G', 5, 4, 1)}<backup><duration>4</duration></backup>${n('E', 3, 4, 2)}</measure>
<measure number="3">${n('C', 5, 2, 1)}${n('E', 5, 2, 1)}<backup><duration>4</duration></backup>${n('C', 3, 4, 2)}</measure>
</part></score-partwise>`;
const score = parseMusicXml(xml);
const C3 = 48, E3 = 52, G3 = 55, C5 = 72, D5 = 74, E5 = 76, F5 = 77, G5 = 79;

describe('steps', () => {
  it('groups chords and follows the chosen hands', () => {
    expect(buildSteps(score).map((s) => s.keys)).toEqual([[C3, G3, C5], [D5], [E5], [F5], [E3, G5], [C3, C5], [E5]]);
    expect(buildSteps(score, { hands: ['left'] }).map((s) => s.keys)).toEqual([[C3, G3], [E3], [C3]]);
    expect(buildSteps(score, { hands: ['right'], bars: [1, 1] }).map((s) => [s.beat, s.keys])).toEqual([[4, [G5]]]);
  });
});

describe('Flow mode', () => {
  // A fixed timeline: beat 0 at time 10 s, 0.5 s a beat.
  const timeline: Timeline = { beatAt: (t) => (t - 10) / 0.5, secondsPerBeat: () => 0.5 };
  const at = (beat: number) => 10 + beat * 0.5;

  it('grades notes by timing', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    expect(f.heard({ midi: C5, time: at(0) + 0.02 })?.grade).toBe('perfect');
    expect(f.heard({ midi: D5, time: at(1) - 0.12 })?.grade).toBe('good');
    expect(f.heard({ midi: E5, time: at(2) + 0.25 })).toMatchObject({ grade: 'late', offset: expect.closeTo(0.25, 5) });
    expect(f.heard({ midi: F5, time: at(3) - 0.2 })?.grade).toBe('early');
  });

  it('calls unexpected notes wrong and late-coming windows missed', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    expect(f.heard({ midi: 61, time: at(0) })?.grade).toBe('wrong');
    expect(f.heard({ midi: D5, time: at(2) })?.grade).toBe('wrong'); // D5 was due a beat earlier: too far off
    const missed = f.update(2.5); // E5 at beat 2 is still inside its window
    expect(missed.map((r) => r.midi)).toEqual([C5, D5]);
  });

  it('waits: names the note due next, and counts a note the music stopped for as late', () => {
    let waiting = false;
    const f = new FlowScorer(score, timeline, { hands: ['right'], waiting: () => waiting });
    expect(f.due(0)).toEqual({ beat: 0, next: 1 });
    f.heard({ midi: C5, time: at(0) });
    expect(f.due(0)).toEqual({ beat: 1, next: 2 });
    // Inside the limit, so a note waited for is never called missed while the music waits.
    expect(f.waitBuffer()).toBeGreaterThan(0);
    expect(f.update(1 + f.waitBuffer())).toEqual([]);
    waiting = true;
    expect(f.heard({ midi: D5, time: at(1) + 0.05 })?.grade).toBe('late');
    waiting = false;
    expect(f.heard({ midi: E5, time: at(2) + 0.02 })?.grade).toBe('perfect');
  });

  it('matches each expected note once', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    expect(f.heard({ midi: C5, time: at(0) })?.grade).toBe('perfect');
    expect(f.heard({ midi: C5, time: at(0) + 0.05 })?.grade).toBe('wrong');
  });

  it('expects a note two voices share only once', () => {
    const first = score.notes.find((x) => x.pitch.midi === C5)!;
    const shared = { ...score, notes: [first, { ...first, id: 'shared', voice: '2' }, ...score.notes.filter((x) => x !== first)] };
    const f = new FlowScorer(shared, timeline, { hands: ['right'] });
    expect(f.heard({ midi: C5, time: at(0) })?.grade).toBe('perfect');
    expect(f.update(1).filter((r) => r.midi === C5)).toEqual([]);
  });

  it('says when a wrong note was the right key at the wrong time, and counts its note missed only once', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    // D5 is due at beat 1: half a second late is past the limit, but it was the right key.
    expect(f.heard({ midi: D5, time: at(1) + 0.5 })).toMatchObject({ grade: 'wrong', rightKey: 'late' });
    expect(f.heard({ midi: 61, time: at(1) })?.rightKey).toBeUndefined();
    f.update(3);
    const bar = flowReport(score, f.results.filter((r) => r.measureIndex === 0)).bars[0]!;
    // C5 and D5 missed, the stray key costs a quarter, the late D5 costs nothing more.
    expect(bar.wrong).toBe(1);
  });

  it('still calls a second press of a played note wrong', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    f.heard({ midi: C5, time: at(0) });
    expect(f.heard({ midi: C5, time: at(0) + 0.45 })?.rightKey).toBeUndefined();
  });

  it('allows a third of a beat early or late at slow speeds', () => {
    // 1.5 s a beat: the limit is 0.5 s, not 0.3 s.
    const slow: Timeline = { beatAt: (t) => (t - 10) / 1.5, secondsPerBeat: () => 1.5 };
    const f = new FlowScorer(score, slow, { hands: ['right'] });
    expect(f.heard({ midi: C5, time: 10 + 0.45 })?.grade).toBe('late');
  });

  it('waits out the microphone allowance before calling a note missed', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    f.update((0.3 + 0.05) / 0.5); // 0.35 s after C5: inside the microphone's 0.38 s
    expect(f.heard({ midi: C5, time: at(0) + 0.35, source: 'mic' })?.grade).toBe('late');
  });

  it('gives an early or late note three quarters of a point', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    f.heard({ midi: C5, time: at(0) + 0.25 });
    expect(flowReport(score, f.results).bars[0]!.score).toBe(75);
  });

  it('gives a microphone more time', () => {
    const strict = new FlowScorer(score, timeline, { hands: ['right'] });
    const mic = new FlowScorer(score, timeline, { hands: ['right'] });
    expect(strict.heard({ midi: C5, time: at(0) + 0.14 })?.grade).toBe('good');
    expect(mic.heard({ midi: C5, time: at(0) + 0.14, source: 'mic' })?.grade).toBe('perfect');
  });

  it('lets a looped bar be played again', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    f.heard({ midi: C5, time: at(0) });
    f.newPass(0, 4);
    expect(f.results.filter((r) => r.grade === 'missed').map((r) => r.midi)).toEqual([D5, E5, F5]);
    expect(f.heard({ midi: C5, time: at(0) })?.grade).toBe('perfect');
  });

  it('scores a second attempt afresh after going back', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    for (const [midi, beat] of [[C5, 0], [D5, 1], [E5, 2], [F5, 3], [G5, 4]] as const) f.heard({ midi, time: at(beat) });
    f.heard({ midi: 61, time: at(5) });
    f.update(13); // the run ends: bar 3 is missed
    // Back to the start, maybe slower: the same notes are right again, not wrong.
    f.rewind(0);
    expect(f.results).toEqual([]);
    expect(f.heard({ midi: C5, time: at(0) })?.grade).toBe('perfect');
    expect(f.heard({ midi: D5, time: at(1) })?.grade).toBe('perfect');
  });

  it('keeps what came before a bar it goes back to', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    f.heard({ midi: C5, time: at(0) });
    f.heard({ midi: G5, time: at(4) });
    f.rewind(4);
    expect(f.results.map((r) => r.midi)).toEqual([C5]);
    expect(f.heard({ midi: G5, time: at(4) })?.grade).toBe('perfect');
    expect(f.heard({ midi: C5, time: at(0) })?.grade).toBe('wrong');
  });

  it('builds a timeline from a player', () => {
    let clock = 100;
    const player = { position: 8, tempo: { currentBpm: 60 } };
    const t = playerTimeline(player, () => clock);
    expect(t.secondsPerBeat()).toBe(1);
    expect(t.beatAt(99.5)).toBe(7.5);
    clock = 101;
    expect(t.beatAt(101)).toBe(8);
  });
});

describe('reports', () => {
  it('scores bars and suggests what to loop', () => {
    const results: NoteResult[] = [
      { grade: 'perfect', midi: C5, measureIndex: 0, beat: 0 },
      { grade: 'perfect', midi: D5, measureIndex: 0, beat: 1 },
      { grade: 'perfect', midi: E5, measureIndex: 0, beat: 2 },
      { grade: 'perfect', midi: F5, measureIndex: 0, beat: 3 },
      { grade: 'missed', midi: G5, measureIndex: 1, beat: 4 },
      { grade: 'wrong', midi: 60, measureIndex: 1, beat: 4.2 },
      { grade: 'late', midi: C5, measureIndex: 2, beat: 8 },
      { grade: 'good', midi: E5, measureIndex: 2, beat: 10 },
    ];
    const r = flowReport(score, results);
    expect(r.bars.map((b) => [b.measureNumber, b.score])).toEqual([
      ['1', 100],
      ['2', 0],
      ['3', 88],
    ]);
    expect(r.weakest.map((b) => b.measureNumber)).toEqual(['2', '3']);
    expect(r.suggestedLoop).toEqual({ from: 1, to: 2 });
    expect(r.suggestedSpeed).toBe(0.6);
    expect(r.overall).toBe(82); // weighted by notes: (4 × 100 + 1 × 0 + 2 × 88) / 7
    expect([r.perfect, r.notes]).toEqual([4, 7]);
    expect(r.summary).toBe('Great playing! Next, try looping bars 2 and 3 at 60% speed.');
  });

  it('praises a clean run', () => {
    const r = flowReport(score, [{ grade: 'perfect', midi: C5, measureIndex: 0, beat: 0 }]);
    expect(r.suggestedLoop).toBeNull();
    expect(r.summary).toBe('Brilliant! Every bar went well.');
  });

});

describe('playerTimeline', () => {
  it('times notes against the music as heard, allowing for the sound delay', () => {
    const player = { position: 8, tempo: { currentBpm: 120 } };
    expect(playerTimeline(player, () => 10).beatAt(10)).toBe(8);
    // Half a beat of sound delay at 120 bpm: a note played now was with the music half a beat back.
    expect(playerTimeline(player, () => 10, () => 0.25).beatAt(10)).toBe(7.5);
  });
});


describe('holding notes for their length', () => {
  const timeline: Timeline = { beatAt: (t) => (t - 10) / 0.5, secondsPerBeat: () => 0.5 };
  const at = (beat: number) => 10 + beat * 0.5;
  const piano = (midi: number, beat: number, type: 'on' | 'off' = 'on') => ({ midi, time: at(beat), type, source: 'midi' });

  it('judges long notes from a digital piano broadly: only one cut off very early counts against it', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    // G5 (bar 2, a semibreve, beats 4 to 8): let go at beat 7.2 is 80%, long enough.
    expect(f.heard(piano(G5, 4))?.hold).toEqual({ from: 4, to: null });
    expect(f.release(piano(G5, 7.2, 'off'))?.hold).toEqual({ from: 4, to: expect.closeTo(7.2, 6), verdict: 'full' });
    // Bar 3's minims (beats 8 and 10): C5 let go after one beat is half its length, which is fine; E5 after a
    // quarter of a beat is cut off.
    f.heard(piano(C5, 8));
    expect(f.release(piano(C5, 9, 'off'))?.hold?.verdict).toBe('full');
    f.heard(piano(E5, 10));
    expect(f.release(piano(E5, 10.5, 'off'))?.hold?.verdict).toBe('cut');
  });

  it("doesn't judge short notes, or the microphone and screen keys", () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    expect(f.heard(piano(C5, 0))?.hold).toBeUndefined(); // a crotchet
    expect(f.release(piano(C5, 0.1, 'off'))).toBeNull();
    expect(f.heard({ midi: G5, time: at(4), source: 'mic' })?.hold).toBeUndefined();
    expect(f.heard({ midi: C5, time: at(8), source: 'screen' })?.hold).toBeUndefined();
  });

  it('counts the sustain pedal as holding, and a note held to its end as full', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    const settled: NoteResult[] = [];
    f.onHold((r) => settled.push(r));
    f.heard(piano(G5, 4));
    f.pedal(true, at(4.5));
    expect(f.release(piano(G5, 5, 'off'))).toBeNull(); // the pedal holds it
    f.pedal(false, at(7.5));
    expect(settled.at(-1)?.hold?.verdict).toBe('full');
    // C5 (bar 3) still held when its length is over: full, without waiting for the key to come up.
    f.heard(piano(C5, 8));
    f.update(10.01);
    expect(settled.at(-1)).toMatchObject({ midi: C5, hold: { to: 10, verdict: 'full' } });
  });

  it('a note let go too soon costs part of it in the report, and the summary says so', () => {
    const f = new FlowScorer(score, timeline, { hands: ['right'] });
    f.heard(piano(C5, 8));
    f.release(piano(C5, 8.5, 'off')); // cut off: a quarter of the note
    f.heard(piano(E5, 10));
    f.release(piano(E5, 12, 'off')); // full
    const bar3 = flowReport(score, f.results).bars.find((b) => b.measureIndex === 2)!;
    expect(bar3.score).toBe(88);
    expect(bar3.shortHeld).toBe(1);
    expect(flowReport(score, f.results).summary).toContain('Try holding the long notes for their full length');
  });
});

describe('chords heard by the microphone', () => {
  // Bar 1 starts with C3 and G3 (left) under C5 (right): G3 is the middle of the chord.
  const timeline: Timeline = { beatAt: (t) => (t - 10) / 0.5, secondsPerBeat: () => 0.5 };
  const at = (beat: number) => 10 + beat * 0.5;

  it('counts the middle notes once the top and bottom are heard, as they went', () => {
    const f = new FlowScorer(score, timeline);
    f.heard({ midi: C3, time: at(0) + 0.02, source: 'mic' });
    expect(f.results.some((r) => r.midi === G3)).toBe(false);
    f.heard({ midi: C5, time: at(0) + 0.2, source: 'mic' });
    const g3 = f.results.find((r) => r.midi === G3);
    expect(g3).toMatchObject({ grade: 'good', withChord: true, beat: 0 });
    // G3 heard after all: nothing more, rather than a wrong note.
    expect(f.heard({ midi: G3, time: at(0) + 0.25, source: 'mic' })).toBeNull();
    f.finish();
    expect(f.results.filter((r) => r.midi === G3).map((r) => r.grade)).toEqual(['good']);
  });

  it('marks the middle notes missed if the top or bottom is missed', () => {
    const f = new FlowScorer(score, timeline);
    f.heard({ midi: C3, time: at(0), source: 'mic' });
    f.update(2);
    expect(f.results.find((r) => r.midi === G3)?.grade).toBe('missed');
  });

  it('a middle note heard itself counts as itself', () => {
    const f = new FlowScorer(score, timeline);
    f.heard({ midi: G3, time: at(0) + 0.25, source: 'mic' });
    f.heard({ midi: C3, time: at(0), source: 'mic' });
    f.heard({ midi: C5, time: at(0), source: 'mic' });
    expect(f.results.filter((r) => r.midi === G3)).toEqual([expect.objectContaining({ grade: 'late' })]);
    expect(f.results.some((r) => r.withChord)).toBe(false);
  });

  it('a digital piano still needs every note of the chord', () => {
    const f = new FlowScorer(score, timeline);
    f.heard({ midi: C3, time: at(0), source: 'midi' });
    f.heard({ midi: C5, time: at(0), source: 'midi' });
    f.update(2);
    expect(f.results.find((r) => r.midi === G3)?.grade).toBe('missed');
  });

  it('counts again on the next time round', () => {
    const f = new FlowScorer(score, timeline);
    f.heard({ midi: C3, time: at(0), source: 'mic' });
    f.heard({ midi: C5, time: at(0), source: 'mic' });
    f.rewind(0);
    f.heard({ midi: C3, time: at(0), source: 'mic' });
    f.heard({ midi: C5, time: at(0), source: 'mic' });
    expect(f.results.filter((r) => r.midi === G3 && r.withChord)).toHaveLength(1);
  });
});

describe('taps (unpitched notes)', () => {
  // One bar: a right-hand C5, then a finger click (an x-notehead) in each hand together, then an unpitched note.
  const tapXml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>
${n('C', 5, 1, 1)}<note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration><notehead>x</notehead><staff>1</staff></note>
<note><unpitched><display-step>E</display-step><display-octave>5</display-octave></unpitched><duration>2</duration><staff>1</staff></note>
<backup><duration>4</duration></backup><note><rest/><duration>1</duration><staff>2</staff></note>
<note><pitch><step>D</step><octave>3</octave></pitch><duration>1</duration><notehead>x</notehead><staff>2</staff></note>
<note><rest/><duration>2</duration><staff>2</staff></note></measure>
</part></score-partwise>`;
  const tapScore = parseMusicXml(tapXml);
  const timeline: Timeline = { beatAt: (t) => (t - 10) / 0.5, secondsPerBeat: () => 0.5 };
  const at = (beat: number) => 10 + beat * 0.5;

  it('reads x-noteheads and unpitched notes as taps, drawn where they sit', () => {
    expect(tapScore.notes.map((x) => [x.pitch.name, !!x.tap])).toEqual([['C5', false], ['D3', true], ['B4', true], ['E5', true]]);
  });

  it('a tap is any key in time; both hands tapping together is one tap', () => {
    const f = new FlowScorer(tapScore, timeline);
    expect(f.heard({ midi: C5, time: at(0), source: 'midi' })?.grade).toBe('perfect');
    expect(f.heard({ midi: 60, time: at(1) + 0.02, source: 'midi' })?.grade).toBe('perfect');
    expect(f.heard({ midi: 90, time: at(2) + 0.25, source: 'midi' })?.grade).toBe('late');
    f.finish();
    expect(f.results.map((r) => r.grade)).toEqual(['perfect', 'perfect', 'perfect', 'late']);
    expect(f.results.filter((r) => r.grade === 'missed' || r.grade === 'wrong')).toEqual([]);
  });

  it('a key due as a note goes to that note, not to a tap', () => {
    const f = new FlowScorer(tapScore, timeline);
    f.heard({ midi: C5, time: at(0.4), source: 'midi' });
    expect(f.results[0]).toMatchObject({ midi: C5, grade: 'late' });
  });
});
