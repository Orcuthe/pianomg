import { describe, expect, it } from 'vitest';
import { parseMusicXml, playOrder, type BarNav } from '../src/index.js';

/** Played order as 1-based bar numbers, easier to read against printed music. */
const bars = (nav: BarNav[]) => playOrder(nav).map((i) => i + 1);
const plain = (n: number): BarNav[] => Array.from({ length: n }, () => ({}));

describe('playOrder', () => {
  it('plays each bar once when there are no repeats', () => {
    expect(bars(plain(4))).toEqual([1, 2, 3, 4]);
  });

  it('repeats from the start, or from a forward repeat sign', () => {
    const nav = plain(6);
    nav[1]!.backward = 2;
    nav[3]!.forward = true;
    nav[4]!.backward = 2;
    expect(bars(nav)).toEqual([1, 2, 1, 2, 3, 4, 5, 4, 5, 6]);
  });

  it('plays a section three times when marked', () => {
    const nav = plain(3);
    nav[1]!.backward = 3;
    expect(bars(nav)).toEqual([1, 2, 1, 2, 1, 2, 3]);
  });

  it('takes first- and second-time endings', () => {
    // | 1 | 2 |1. 3 :|2. 4 | 5 |
    const nav = plain(5);
    nav[2] = { ending: [1], endingStart: true, backward: 2 };
    nav[3] = { ending: [2], endingStart: true, endingLast: true };
    expect(bars(nav)).toEqual([1, 2, 3, 1, 2, 4, 5]);
  });

  it('goes back to the start at D.C. and stops at Fine, without repeats the second time', () => {
    // |: 1 | 2 :| 3 Fine | 4 D.C. al Fine |
    const nav = plain(4);
    nav[0]!.forward = true;
    nav[1]!.backward = 2;
    nav[2]!.fine = true;
    nav[3]!.daCapo = true;
    expect(bars(nav)).toEqual([1, 2, 1, 2, 3, 4, 1, 2, 3]);
  });

  it('goes back to the segno at D.S., then from To Coda to the coda', () => {
    // | 1 | 2 segno | 3 To Coda | 4 D.S. al Coda | 5 coda | 6 |
    const nav = plain(6);
    nav[1]!.segno = 'segno';
    nav[2]!.toCoda = 'coda';
    nav[3]!.dalSegno = 'segno';
    nav[4]!.coda = 'coda';
    expect(bars(nav)).toEqual([1, 2, 3, 4, 2, 3, 5, 6]);
  });

  it('takes the last ending after a D.C.', () => {
    const nav = plain(5);
    nav[1] = { ending: [1], endingStart: true, backward: 2 };
    nav[2] = { ending: [2], endingStart: true, endingLast: true };
    nav[4]!.daCapo = true;
    expect(bars(nav)).toEqual([1, 2, 1, 3, 4, 5, 1, 3, 4, 5]);
  });
});

describe('reading repeats from MusicXML', () => {
  const note = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note>';
  const xml = (bars: string[]) =>
    `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${bars
      .map((extra, i) => `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>1</divisions></attributes>' : ''}${extra}${note}</measure>`)
      .join('')}</part></score-partwise>`;

  it('plays repeats and endings, with each bar knowing its printed bar and pass', () => {
    const score = parseMusicXml(
      xml([
        '',
        '',
        '<barline location="left"><ending number="1" type="start"/></barline><barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>',
        '<barline location="left"><ending number="2" type="start"/></barline><barline location="right"><ending number="2" type="discontinue"/></barline>',
        '',
      ]),
    );
    expect(score.measures.map((m) => m.number)).toEqual(['1', '2', '3', '1', '2', '4', '5']);
    expect(score.measures.map((m) => m.pass)).toEqual([1, 1, 1, 2, 2, 1, 1]);
    expect(score.measures[3]!.start).toBe(12);
    expect(score.writtenMeasures?.length).toBe(5);
    expect(score.notes.length).toBe(7);
    expect(score.notes[3]!.measureNumber).toBe('1');
    expect(score.duration).toBe(28);
    expect(score.issues.some((i) => i.code === 'unsupported-repeat')).toBe(false);
  });

  it('reads D.C. al Fine from playback marks or from words alone', () => {
    const withMarks = parseMusicXml(xml(['', '<sound fine="yes"/>', '<sound dacapo="yes"/>']));
    expect(withMarks.measures.map((m) => m.number)).toEqual(['1', '2', '3', '1', '2']);
    const words = (w: string) => `<direction><direction-type><words>${w}</words></direction-type></direction>`;
    const withWords = parseMusicXml(xml(['', words('Fine'), words('D.C. al Fine')]));
    expect(withWords.measures.map((m) => m.number)).toEqual(['1', '2', '3', '1', '2']);
  });

  it('leaves a piece without repeats as it is', () => {
    const score = parseMusicXml(xml(['', '', '']));
    expect(score.writtenMeasures).toBeUndefined();
    expect(score.measures[0]!.written).toBeUndefined();
  });
});
