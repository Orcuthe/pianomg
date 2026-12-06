import { describe, expect, it } from 'vitest';
import { findSections, parseMusicXml, sectionOf } from '../src/index.js';

/** A one-staff piece of whole-note bars; `extra` adds markup to a bar (by 0-based index). */
function piece(bars: number, extra: Record<number, string> = {}, firstBeats = 4) {
  const ms = Array.from({ length: bars }, (_, i) => {
    const attrs = i === 0 ? `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>` : '';
    const len = i === 0 ? firstBeats : 4;
    return `<measure number="${firstBeats < 4 ? i : i + 1}"${i === 0 && firstBeats < 4 ? ' implicit="yes"' : ''}>${attrs}${extra[i] ?? ''}<note><pitch><step>C</step><octave>5</octave></pitch><duration>${len}</duration></note></measure>`;
  });
  return parseMusicXml(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${ms.join('')}</part></score-partwise>`);
}
const ranges = (s: ReturnType<typeof findSections>) => s.map((x) => [x.label, x.from, x.to]);
const rehearsal = (mark: string) => `<direction><direction-type><rehearsal>${mark}</rehearsal></direction-type></direction>`;
const doubleBar = '<barline location="right"><bar-style>light-light</bar-style></barline>';

describe('findSections', () => {
  it('splits a plain piece into four-bar phrases, with a short leftover joining the last', () => {
    expect(ranges(findSections(piece(12)))).toEqual([['1', 0, 3], ['2', 4, 7], ['3', 8, 11]]);
    expect(ranges(findSections(piece(9)))).toEqual([['1', 0, 3], ['2', 4, 8]]);
    expect(ranges(findSections(piece(6)))).toEqual([['1', 0, 5]]);
    expect(ranges(findSections(piece(10)))).toEqual([['1', 0, 3], ['2', 4, 7], ['3', 8, 9]]);
  });

  it('follows rehearsal marks and double bar lines, and names sections by their marks', () => {
    const marked = piece(10, { 0: rehearsal('A'), 6: rehearsal('B') });
    expect(marked.measures[6]!.mark).toBe('B');
    expect(ranges(findSections(marked))).toEqual([['A', 0, 5], ['B', 6, 9]]);
    const barred = piece(8, { 2: doubleBar });
    expect(barred.measures[2]!.sectionEnd).toBe(true);
    expect(ranges(findSections(barred))).toEqual([['1', 0, 2], ['2', 3, 7]]);
  });

  it('treats repeat signs as section ends, on either side of a bar', () => {
    const s = piece(8, { 3: '<barline location="right"><repeat direction="backward"/></barline>', 6: '<barline location="left"><repeat direction="forward"/></barline>' });
    // Bars 1–4 are played twice: the second time is the same music, so it is a repeat of section 1.
    const sections = findSections(s);
    expect(ranges(sections)).toEqual([['1', 0, 3], ['1', 4, 7], ['2', 8, 9], ['3', 10, 11]]);
    expect(sections.map((x) => x.repeatOf)).toEqual([undefined, 0, undefined, undefined]);
    expect([sections[1]!.firstNumber, sections[1]!.lastNumber]).toEqual(['1', '4']);
  });

  it('splits a long marked section into phrases, and keeps a pickup bar with the first', () => {
    expect(ranges(findSections(piece(12, { 0: rehearsal('A') })))).toEqual([['A1', 0, 3], ['A2', 4, 7], ['A3', 8, 11]]);
    const pickup = piece(9, {}, 1);
    expect(pickup.measures[0]!.implicit).toBe(true);
    const s = findSections(pickup);
    expect(ranges(s)).toEqual([['1', 0, 4], ['2', 5, 8]]);
    expect([s[0]!.firstNumber, s[0]!.lastNumber]).toEqual(['0', '4']);
    expect(sectionOf(s, 6)?.label).toBe('2');
  });
});
