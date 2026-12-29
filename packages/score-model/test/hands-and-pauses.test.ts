import { describe, expect, it } from 'vitest';
import { bpmAt, handWord, parseMusicXml, secondsAt } from '../src/index.js';

// A made-up piece: two staves, 4/4 at 120. Bar 1 plain; bar 2 the left hand crosses over to play on the top
// staff ("LH"), then the right hand takes over ("RH"); bar 3 a held chord under a pause; bar 4 plain again.
const note = (step: string, octave: number, staff: number, extra = '', duration = 1, type = 'quarter') =>
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>${staff}</voice><type>${type}</type><staff>${staff}</staff>${extra}</note>`;
const rest = (staff: number, duration = 4) => `<note><rest/><duration>${duration}</duration><voice>${staff}</voice><staff>${staff}</staff></note>`;
const words = (said: string, staff = 1) => `<direction><direction-type><words>${said}</words></direction-type><staff>${staff}</staff></direction>`;
const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
  <direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>
  ${note('C', 5, 1)}${note('D', 5, 1)}${note('E', 5, 1)}${note('F', 5, 1)}<backup><duration>4</duration></backup>${note('C', 3, 2, '', 4, 'whole')}
</measure>
<measure number="2">
  ${words('L.H. over')}${note('A', 5, 1)}${note('B', 5, 1)}${words('RH')}${note('C', 6, 1)}${note('D', 6, 1)}<backup><duration>4</duration></backup>${rest(2)}
</measure>
<measure number="3">
  ${note('E', 5, 1, '<notations><fermata/></notations>', 4, 'whole')}<backup><duration>4</duration></backup>${note('C', 4, 2, '<notations><fermata/></notations>', 4, 'whole')}
</measure>
<measure number="4">
  ${words('LH')}${note('G', 4, 1)}<backup><duration>1</duration></backup>${note('C', 3, 2)}
</measure>
<measure number="5">
  ${rest(1)}<backup><duration>4</duration></backup>${rest(2)}
</measure>
<measure number="6">
  ${note('C', 5, 1, '', 4, 'whole')}<backup><duration>4</duration></backup>${rest(2)}
</measure>
</part></score-partwise>`;

describe('hands that cross', () => {
  const score = parseMusicXml(xml);
  const hand = (name: string, bar: number) => score.notes.find((n) => n.pitch.name === name && n.measureIndex === bar)?.hand;

  it('takes the hand from "LH" and "RH" written over the notes', () => {
    expect(hand('C5', 0)).toBe('right');
    expect(hand('A5', 1)).toBe('left');
    expect(hand('B5', 1)).toBe('left');
    expect(hand('C6', 1)).toBe('right');
  });

  it('keeps a hand mark until the staff has a bar without notes', () => {
    expect(hand('G4', 3)).toBe('left');
    expect(hand('C5', 5)).toBe('right'); // bar 5 was silent on the top staff
  });

  it("doesn't count a hand mark among the piece's words", () => {
    expect(score.words ?? []).toEqual([]);
  });

  it('reads the usual ways of writing a hand', () => {
    for (const w of ['LH', 'L.H.', 'l.h.', '(L.H.)', 'LH over', 'm.s.', 'm.g.']) expect(handWord(w), w).toBe('left');
    for (const w of ['RH', 'R.H.', 'r.h. under', 'm.d.', 'MD']) expect(handWord(w), w).toBe('right');
    for (const w of ['L', 'legato', 'Lightly', 'rit.', 'the LH melody']) expect(handWord(w), w).toBeUndefined();
  });
});

describe('pauses (fermatas)', () => {
  const score = parseMusicXml(xml);

  it('holds the paused notes half as long again, then carries on at the written speed', () => {
    expect(score.holds).toEqual([{ start: 8, end: 12 }]);
    expect(bpmAt(score, 7)).toBe(120);
    expect(bpmAt(score, 8)).toBe(80);
    expect(bpmAt(score, 12)).toBe(120);
    // Bar 3's four beats take 3 seconds instead of 2.
    expect(secondsAt(score, 12) - secondsAt(score, 8)).toBeCloseTo(3);
  });

  it('leaves a piece with no pauses alone', () => {
    const plain = parseMusicXml(xml.replaceAll('<notations><fermata/></notations>', ''));
    expect(plain.holds).toBeUndefined();
    expect(plain.tempos).toEqual([{ start: 0, bpm: 120 }]);
  });
});
