import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadScore, parseMusicXml, type Score } from '@pianomg/score-model';
import { describe, expect, it } from 'vitest';
import { suggestFingering } from '../src/index.js';

const piece = (name: string) => loadScore(readFileSync(join(process.cwd(), '../practice-app/src/pieces', name), 'utf8'));

/**
 * A one-staff score from notes such as "C4:1" (pitch:quarter beats), "C4/3:1" (with finger 3 written),
 * "C3+E3+G3:4" for a chord, or "R:2" for a rest. `left` puts it in the bass clef, for the left hand.
 */
function score(bars: string[], left = false): Score {
  const note = (p: string, dur: number, chord: boolean) => {
    const m = /^([A-G])(#|b)?(\d)(?:\/(\d))?$/.exec(p)!;
    const alter = m[2] === '#' ? '<alter>1</alter>' : m[2] === 'b' ? '<alter>-1</alter>' : '';
    const finger = m[4] ? `<notations><technical><fingering>${m[4]}</fingering></technical></notations>` : '';
    return `<note>${chord ? '<chord/>' : ''}<pitch><step>${m[1]}</step>${alter}<octave>${m[3]}</octave></pitch><duration>${dur * 2}</duration>${finger}</note>`;
  };
  const measures = bars.map((bar, i) => {
    const body = bar
      .split(' ')
      .map((tok) => {
        const [pitches, d] = tok.split(':');
        if (pitches === 'R') return `<note><rest/><duration>${Number(d) * 2}</duration></note>`;
        return pitches!.split('+').map((p, j) => note(p, Number(d), j > 0)).join('');
      })
      .join('');
    const clef = left ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>';
    const attrs = i === 0 ? `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${clef}</attributes>` : '';
    return `<measure number="${i + 1}">${attrs}${body}</measure>`;
  });
  return parseMusicXml(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${measures.join('')}</part></score-partwise>`);
}

/** Fingers in note order, chords low to high, with * after the ones worth printing. */
function fingers(s: Score, marks = false): string {
  const r = suggestFingering(s);
  return s.notes.map((n) => `${r.fingers.get(n.id) ?? '-'}${marks && r.marked.has(n.id) ? '*' : ''}`).join(' ');
}

describe('suggestFingering', () => {
  it('matches the printed fingering of the built-in pieces almost note for note', () => {
    let same = 0;
    let total = 0;
    for (const name of ['twinkle.musicxml', 'ode-to-joy.musicxml', 'lightly-row.musicxml']) {
      const s = piece(name);
      const r = suggestFingering(s, { keepWritten: false });
      for (const n of s.notes) {
        if (n.fingering[0] === undefined) continue;
        total++;
        if (r.fingers.get(n.id) === n.fingering[0]) same++;
      }
    }
    expect(total).toBeGreaterThan(100);
    expect(same / total).toBeGreaterThan(0.97);
  });

  it('keeps a five-finger position: one finger per key', () => {
    expect(fingers(score(['C4:1 D4:1 E4:1 F4:1', 'G4:1 F4:1 E4:1 D4:1', 'C4:4']))).toBe('1 2 3 4 5 4 3 2 1');
    expect(fingers(score(['C3:1 D3:1 E3:1 F3:1', 'G3:1 F3:1 E3:1 D3:1', 'C3:4'], true))).toBe('5 4 3 2 1 2 3 4 5');
  });

  it('passes the thumb under for a scale, the way it is taught', () => {
    expect(fingers(score(['C4:1 D4:1 E4:1 F4:1', 'G4:1 A4:1 B4:1 C5:1']))).toBe('1 2 3 1 2 3 4 5');
    expect(fingers(score(['C5:1 B4:1 A4:1 G4:1', 'F4:1 E4:1 D4:1 C4:1']))).toBe('5 4 3 2 1 3 2 1');
    expect(fingers(score(['C3:1 D3:1 E3:1 F3:1', 'G3:1 A3:1 B3:1 C4:1'], true))).toBe('5 4 3 2 1 3 2 1');
  });

  it('keeps the same finger on a repeated note', () => {
    expect(fingers(score(['E4:1 E4:1 F4:1 G4:1', 'G4:1 F4:1 E4:1 D4:1', 'C4:4']))).toBe('3 3 4 5 5 4 3 2 1');
  });

  it('keeps the thumb off black keys where it can', () => {
    // D major's first five notes: F# takes finger 3, not the thumb.
    const s = fingers(score(['D4:1 E4:1 F#4:1 G4:1', 'A4:4']));
    expect(s).toBe('1 2 3 4 5');
    const r = suggestFingering(score(['F#4:1 G4:1 A4:1 B4:1', 'C#5:1 D5:3']));
    expect([...r.fingers.values()][0]).not.toBe(1);
  });

  it('fingers chords with one finger per key', () => {
    expect(fingers(score(['C4+E4+G4:4', 'B3+D4+G4:4', 'C4+E4+G4:4']))).toBe('1 3 5 1 2 5 1 3 5');
    expect(fingers(score(['C3+G3:4', 'B2+G3:4', 'C3+E3+G3:4'], true))).toBe('5 1 5 1 5 3 1');
  });

  it('keeps fingers written in the score and fits the rest around them', () => {
    // Starting on finger 2 moves the position: the hand carries on from there.
    expect(fingers(score(['C4/2:1 D4:1 E4:1 F4:1', 'E4:1 D4:1 C4:2']))).toBe('2 3 4 5 4 3 2');
    const r = suggestFingering(score(['C4/2:1 D4:1 E4:1 F4:1', 'G4:4']));
    const s = score(['C4/2:1 D4:1 E4:1 F4:1', 'G4:4']);
    expect(r.fingers.get(s.notes[0]!.id)).toBe(2);
    expect(r.suggested.has(s.notes[0]!.id)).toBe(false);
    expect(r.suggested.size).toBe(4);
    for (const n of s.notes.slice(1)) expect(r.suggested.get(n.id)).toBeGreaterThan(0);
  });

  it('marks only where the hand starts or moves, like a printed edition', () => {
    expect(fingers(score(['C4:1 D4:1 E4:1 F4:1', 'G4:1 A4:1 B4:1 C5:1']), true)).toBe('1* 2 3 1* 2 3 4 5');
    expect(fingers(score(['C4:1 D4:1 E4:1 D4:1', 'C4:4']), true)).toBe('1* 2 3 2 1');
  });

  it('gives the hand a fresh position after a rest', () => {
    // Up a sixth after a rest: start again on the thumb rather than stretching.
    expect(fingers(score(['C4:1 D4:1 E4:1 R:1', 'A4:1 B4:1 C5:1 D5:1']), true)).toBe('1* 2 3 1* 2 3 4');
  });

  it('leaves out moments with more notes than fingers', () => {
    const s = score(['C3+E3+G3+C4+E4+G4:4', 'C4:4']);
    const r = suggestFingering(s);
    expect(s.notes.slice(0, 6).every((n) => !r.fingers.has(n.id))).toBe(true);
    expect(r.fingers.get(s.notes[6]!.id)).toBeDefined();
  });
});

describe('more shapes', () => {
  it('fingers a broken-chord bass and a melody that climbs past five notes', () => {
    expect(fingers(score(['C3:1 G3:1 E3:1 G3:1', 'C3:1 G3:1 E3:1 G3:1'], true))).toBe('5 1 3 1 5 1 3 1');
    expect(fingers(score(['G4:1 A4:1 B4:1 C5:1', 'D5:1 E5:1 D5:1 C5:1', 'B4:4']))).toBe('2 3 1 2 3 4 3 2 1');
    expect(fingers(score(['C4:1 E4:1 G4:1 C5:1', 'G4:1 E4:1 C4:2']))).toBe('1 2 3 5 3 2 1');
  });
});
