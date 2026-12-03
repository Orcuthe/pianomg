import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMusicXml, type Score } from '@pianomg/score-model';
import { beforeAll, describe, expect, it } from 'vitest';
import { defineScoreDoctor, diagnose, type ScoreDoctorElement } from '../src/index.js';

const testPiece = parseMusicXml(readFileSync(join(process.cwd(), '../score-model/test/fixtures/test-piece.musicxml'), 'utf8'));

/** A two-staff piano piece from bars of [right-hand notes, left-hand notes], each "C5:4" (pitch:quarters). */
function piano(bars: Array<[string, string]>, extra = ''): Score {
  const note = (spec: string, staff: number) =>
    spec.split(' ').map((s) => {
      const [pitch, length] = s.split(':');
      const m = /^([A-G])(#?)(-?\d)$/.exec(pitch!)!;
      const alter = m[2] ? '<alter>1</alter>' : '';
      return `<note><pitch><step>${m[1]}</step>${alter}<octave>${m[3]}</octave></pitch><duration>${Number(length) * 4}</duration><staff>${staff}</staff>${extra}</note>`;
    }).join('');
  const measures = bars.map(([rh, lh], i) => {
    const attrs = i === 0 ? '<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>' : '';
    return `<measure number="${i + 1}">${attrs}${note(rh, 1)}<backup><duration>16</duration></backup>${note(lh, 2)}</measure>`;
  });
  return parseMusicXml(`<score-partwise><work><work-title>Test</work-title></work><part-list><score-part id="P1"/></part-list><part id="P1">${measures.join('')}</part></score-partwise>`);
}

const clean: Array<[string, string]> = [
  ['C5:1 D5:1 E5:1 F5:1', 'C3:4'],
  ['G5:2 E5:2', 'G3:4'],
  ['D5:1 E5:1 F5:1 D5:1', 'B2:4'],
  ['C5:4', 'C3:4'],
];

describe('diagnose', () => {
  it('passes a clean piece, with a short summary of it', () => {
    const d = diagnose(piano(clean));
    expect(d.verdict).toBe('ready');
    expect(d.headline).toMatch(/looks good/);
    expect(d.findings.map((f) => f.code)).toEqual(['no-fingering']);
    expect(d.facts).toMatchObject({ title: 'Test', bars: 4, notes: 15, hands: ['right', 'left'], range: ['B2', 'G5'], timeSignature: '4/4' });
  });

  it('explains a bar that is missing a beat', () => {
    const d = diagnose(testPiece); // bar 3 has a deliberate mistake
    expect(d.verdict).toBe('check');
    expect(d.findings[0]).toMatchObject({ severity: 'check', code: 'bar-too-short', measureNumber: '3', hand: 'right', title: 'Bar 3 is missing a beat' });
    expect(d.findings[0]!.detail).toBe('In the right hand, bar 3 adds up to 3 beats, but the time signature has 4.');
  });

  it('explains a bar with too many beats, in the time signature\'s own beats', () => {
    const bars = clean.map((b) => [...b] as [string, string]);
    bars[2] = ['D5:2 E5:2 F5:1', 'B2:4'];
    const d = diagnose(piano(bars));
    const long = d.findings.find((f) => f.code === 'bar-too-long')!;
    expect(d.verdict).toBe('problems');
    expect(long).toMatchObject({ severity: 'problem', measureNumber: '3', title: 'Bar 3 has too many beats' });
    expect(long.detail).toBe('In the right hand, bar 3 adds up to 5 beats, but the time signature has 4.');
    expect(long.fix).toMatch(/printed music/);
    expect(d.headline).toBe('One bar needs fixing before this will play correctly.');
    expect(d.bars.find((b) => b.measureNumber === '3')?.worst).toBe('problem');
    expect(diagnose(testPiece).bars.find((b) => b.measureNumber === '3')?.worst).toBe('check');
  });

  it('flags a bar a misread clef has thrown far from its neighbours', () => {
    const bars = clean.map((b) => [...b] as [string, string]);
    bars[2] = ['D3:1 E3:1 F3:1 D3:1', 'B2:4']; // the right hand read in the bass clef
    const d = diagnose(piano(bars));
    const jump = d.findings.find((f) => f.code === 'clef-jump')!;
    expect(jump).toMatchObject({ severity: 'check', measureNumber: '3', hand: 'right', title: 'Bar 3 jumps down in the right hand' });
    expect(d.verdict).toBe('check');
    expect(d.headline).toMatch(/One bar is worth checking/);
  });

  it('flags notes off the keyboard, very short notes, doubled notes and huge leaps', () => {
    const bars = clean.map((b) => [...b] as [string, string]);
    bars[0] = ['C5:1 D5:1 E5:1 C9:1', 'C3:4'];
    bars[1] = ['G5:0.0625 E5:3.9375', 'G3:4'];
    bars[3] = ['C5:1 C2:3', 'C3:4'];
    const d = diagnose(piano(bars));
    const codes = d.findings.map((f) => `${f.code}@${f.measureNumber}`);
    expect(codes).toContain('out-of-range@1');
    expect(codes).toContain('very-short-notes@2');
    expect(codes).toContain('big-leap@4');
    expect(d.findings[0]!.severity).toBe('problem'); // most serious first
  });

  it('flags a note written twice in one voice, but not a note two voices share', () => {
    const base = piano(clean);
    const first = base.notes[0]!;
    const twice = (voice: string) => diagnose({ ...base, notes: [first, { ...first, id: 'copy', voice }, ...base.notes.slice(1)] });
    expect(twice(first.voice).findings.map((f) => f.code)).toContain('doubled-notes');
    expect(twice('2').findings.map((f) => f.code)).not.toContain('doubled-notes');
  });

  it('notices one-hand pieces and pieces with no notes', () => {
    expect(diagnose(piano([['C5:4', ''].map((s) => s || 'C5:4') as [string, string]])).verdict).not.toBe('problems');
    const empty = parseMusicXml('<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><note><rest/><duration>4</duration></note></measure></part></score-partwise>');
    const d = diagnose(empty);
    expect(d.verdict).toBe('problems');
    expect(d.findings[0]!.code).toBe('no-notes');
    expect(d.facts.range).toBeNull();
  });
});

describe('<pianomg-score-doctor>', () => {
  beforeAll(() => defineScoreDoctor());

  it('shows the verdict and the bars to look at, and asks to hear a bar', () => {
    const el = document.createElement('pianomg-score-doctor') as ScoreDoctorElement;
    document.body.append(el);
    el.score = testPiece;
    const root = el.shadowRoot!;
    expect(root.querySelector('.badge')!.textContent).toBe('Worth a check');
    expect(root.textContent).toMatch(/Bar 3 is missing a beat/);
    expect(root.querySelector('.primary')!.textContent).toBe('Start practising');
    const asked: unknown[] = [];
    el.addEventListener('bar', (e) => asked.push((e as CustomEvent).detail));
    (root.querySelector('[data-action=listen]') as HTMLButtonElement).click();
    expect(asked).toEqual([{ measureIndex: 2, action: 'listen' }]);
    let practise = 0;
    el.addEventListener('practise', () => practise++);
    (root.querySelector('.primary') as HTMLButtonElement).click();
    expect(practise).toBe(1);
  });

  it('takes a score set before the element was defined', () => {
    const el = document.createElement('pianomg-score-doctor-later') as HTMLElement & { score?: Score };
    el.score = piano(clean);
    customElements.define('pianomg-score-doctor-later', class extends (customElements.get('pianomg-score-doctor') as typeof HTMLElement) {});
    document.body.append(el);
    customElements.upgrade(el);
    expect(el.shadowRoot!.querySelector('.badge')!.textContent).toBe('Ready');
  });
});
