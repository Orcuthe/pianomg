import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Midi } from '@tonejs/midi';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  beatAt,
  bpmAt,
  detectFormat,
  loadScore,
  notesForHand,
  notesInBars,
  notesSoundingAt,
  parseMusicXml,
  pitchFromMidi,
  ScoreParseError,
  secondsAt,
} from '../src/index.js';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');
const testPiece = fixture('test-piece.musicxml');

describe('MusicXML', () => {
  const score = parseMusicXml(testPiece);

  it('reads the title, composer, part and bars', () => {
    expect(score.title).toBe('PianOMG Test Piece');
    expect(score.composer).toBe('PianOMG contributors');
    expect(score.source).toBe('musicxml');
    expect(score.parts).toEqual([{ id: 'P1', name: 'Piano', staves: 2 }]);
    expect(score.measures.map((m) => m.number)).toEqual(['1', '2', '3', '4']);
    expect(score.measures.map((m) => m.start)).toEqual([0, 4, 8, 12]);
    expect(score.measures[0]!.keyFifths).toBe(1);
    expect(score.measures[0]!.timeSignature).toEqual({ beats: 4, beatType: 4 });
    expect(score.duration).toBe(16);
  });

  it('places notes in time with chords, backups and ties joined', () => {
    const rh = notesForHand(score, 'right').map((n) => [n.pitch.name, n.start, n.duration]);
    expect(rh).toEqual([
      ['G4', 0, 1],
      ['A4', 1, 1],
      ['B4', 2, 1],
      ['C5', 3, 3], // quarter tied to a half across the bar line
      ['F#5', 6, 1],
      ['G5', 7, 1],
      ['G5', 8, 2],
      ['D5', 10, 1],
      ['G4', 12, 4],
    ]);
    const lh = notesForHand(score, 'left').map((n) => [n.pitch.name, n.start, n.duration]);
    expect(lh).toEqual([
      ['D3', 0, 4],
      ['G3', 0, 4],
      ['C3', 4, 2],
      ['D3', 6, 2],
      ['G2', 8, 4],
      ['G2', 12, 4],
    ]);
    expect(score.notes).toHaveLength(15);
    expect(score.notes.map((n) => n.id)).toEqual(score.notes.map((_, i) => `n${i}`));
  });

  it('keeps spelling, MIDI numbers, hands and staves', () => {
    const fSharp = score.notes.find((n) => n.pitch.name === 'F#5')!;
    expect(fSharp.pitch).toEqual({ step: 'F', alter: 1, octave: 5, midi: 78, name: 'F#5' });
    expect(fSharp.hand).toBe('right');
    expect(fSharp.staff).toBe(1);
    expect(fSharp.measureNumber).toBe('2');
    expect(fSharp.beatInMeasure).toBe(2);
    const bass = score.notes.find((n) => n.pitch.name === 'C3')!;
    expect(bass).toMatchObject({ hand: 'left', staff: 2, voice: '5' });
  });

  it('reads fingering, articulations, slurs and fermatas', () => {
    const [g4, a4, b4, c5] = notesForHand(score, 'right');
    expect(g4!.fingering).toEqual([1]);
    expect(g4!.articulations).toEqual(['staccato']);
    expect(a4!.fingering).toEqual([2]);
    expect(b4!.slurs).toEqual(['start']);
    expect(c5!.slurs).toEqual(['stop']);
    expect(score.notes.find((n) => n.pitch.name === 'F#5')!.articulations).toEqual(['accent']);
    expect(notesForHand(score, 'right').at(-1)!.articulations).toEqual(['fermata']);
  });

  it('reads tempo and dynamics', () => {
    // The last note's pause slows the music while it's held.
    expect(score.tempos).toEqual([
      { start: 0, bpm: 116 },
      { start: 12, bpm: 116 / 1.5 },
      { start: 16, bpm: 116 },
    ]);
    expect(score.holds).toEqual([{ start: 12, end: 16 }]);
    expect(score.dynamics).toEqual([{ start: 0, measureIndex: 0, mark: 'mf', partId: 'P1' }]);
    expect(score.notes[0]!.velocity).toBeCloseTo(0.6);
  });

  it('flags the bar whose beats do not add up', () => {
    expect(score.issues).toHaveLength(1);
    expect(score.issues[0]).toMatchObject({
      severity: 'warning',
      code: 'measure-too-short',
      measureNumber: '3',
      staff: 1,
      expected: 4,
      actual: 3,
    });
    expect(score.issues[0]!.message).toContain('Right hand');
  });

  it('accepts a pickup bar and a matching short last bar', () => {
    const xml = `<?xml version="1.0"?>
<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">
  <measure number="0" implicit="yes">
    <attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
    <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
  </measure>
  <measure number="1">
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>3</duration><voice>1</voice></note>
  </measure>
  <measure number="2">
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice></note>
  </measure>
</part></score-partwise>`;
    const s = parseMusicXml(xml);
    expect(s.issues).toEqual([]);
    expect(s.measures.map((m) => [m.number, m.start, m.duration, m.implicit])).toEqual([
      ['0', 0, 1, true],
      ['1', 1, 3, false],
      ['2', 4, 2, false],
    ]);
    expect(s.tempos).toEqual([{ start: 0, bpm: 120 }]);
  });

  it('flags a bar with too many beats as an error', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>3</duration></note>
  </measure></part></score-partwise>`;
    expect(parseMusicXml(xml).issues[0]).toMatchObject({ severity: 'error', code: 'measure-too-long', actual: 3, expected: 2 });
  });

  it('counts bars the way score editors write them: hidden gaps, cross-staff notes, short extra voices', () => {
    const n = (step: string, d: number, voice: string, staff: number) =>
      `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${d}</duration><voice>${voice}</voice><staff>${staff}</staff></note>`;
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
    ${n('C', 3, '1', 1)}
    <backup><duration>3</duration></backup>
    <forward><duration>1</duration></forward>
    ${n('E', 2, '2', 1)}
    <backup><duration>3</duration></backup>
    ${n('C', 1, '5', 2)}${n('D', 1, '5', 1)}${n('E', 1, '5', 2)}
    <backup><duration>3</duration></backup>
    ${n('G', 2, '6', 2)}
  </measure>
  <measure number="2">
    ${n('C', 3, '1', 1)}
    <backup><duration>3</duration></backup>
    ${n('G', 2, '6', 2)}
    <forward><duration>1</duration></forward>
  </measure>
  <measure number="3">
    ${n('C', 3, '1', 1)}
    <backup><duration>3</duration></backup>
    ${n('G', 2, '5', 2)}
  </measure></part></score-partwise>`;
    const s = parseMusicXml(xml);
    expect(s.issues).toHaveLength(1);
    expect(s.issues[0]).toMatchObject({ code: 'measure-too-short', measureNumber: '3', staff: 2, actual: 2 });
  });

  it('gives clear errors for files it cannot read', () => {
    expect(() => parseMusicXml('<html></html>')).toThrow(ScoreParseError);
    expect(() => parseMusicXml('<score-timewise/>')).toThrow(/Timewise/);
    expect(() => parseMusicXml('not xml at all <')).toThrow(ScoreParseError);
  });
});

describe('compressed .mxl', () => {
  it('unzips and reads the score named in container.xml', () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8(
        '<?xml version="1.0"?><container><rootfiles><rootfile full-path="score/piece.musicxml"/></rootfiles></container>',
      ),
      'score/piece.musicxml': strToU8(testPiece),
    });
    expect(detectFormat(zip)).toBe('mxl');
    const score = loadScore(zip);
    expect(score.title).toBe('PianOMG Test Piece');
    expect(score.notes).toHaveLength(15);
  });
});

describe('MIDI', () => {
  function makeMidi(tracks: Array<Array<[number, number, number]>>, bpm = 90): Uint8Array {
    const midi = new Midi();
    midi.header.setTempo(bpm);
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] });
    // No key signature: @tonejs/midi writes key signatures incorrectly (it reads them fine),
    // so flat spelling is covered by the pitchFromMidi test instead.
    midi.header.update();
    for (const notes of tracks) {
      const track = midi.addTrack();
      for (const [note, time, duration] of notes) {
        // times are in seconds; at `bpm` one beat lasts 60 / bpm seconds
        track.addNote({ midi: note, time: (time * 60) / bpm, duration: (duration * 60) / bpm, velocity: 0.8 });
      }
    }
    return midi.toArray();
  }

  it('assigns hands by track and lays out bars from the time signature', () => {
    const bytes = makeMidi([
      [[72, 0, 1], [70, 1, 1], [69, 2, 1], [67, 3, 3]],
      [[53, 0, 3], [48, 3, 3]],
    ]);
    expect(detectFormat(bytes)).toBe('midi');
    const score = loadScore(bytes);
    expect(score.source).toBe('midi');
    expect(score.tempos[0]!.bpm).toBeCloseTo(90);
    expect(score.measures.map((m) => m.start)).toEqual([0, 3]);
    expect(notesForHand(score, 'right').map((n) => n.pitch.name)).toEqual(['C5', 'A#4', 'A4', 'G4']);
    expect(notesForHand(score, 'left').map((n) => n.pitch.name)).toEqual(['F3', 'C3']);
    const g4 = score.notes.find((n) => n.pitch.name === 'G4')!;
    expect(g4).toMatchObject({ measureIndex: 1, beatInMeasure: 0, staff: 1 });
    expect(g4.start).toBeCloseTo(3);
    expect(g4.duration).toBeCloseTo(3);
    expect(score.issues).toEqual([]);
  });

  it('splits a single track at middle C', () => {
    const score = loadScore(makeMidi([[[60, 0, 1], [59, 0, 1], [64, 1, 1]]]));
    expect(notesForHand(score, 'right').map((n) => n.pitch.midi)).toEqual([60, 64]);
    expect(notesForHand(score, 'left').map((n) => n.pitch.midi)).toEqual([59]);
    const custom = loadScore(makeMidi([[[60, 0, 1], [64, 1, 1]]]), { splitPoint: 62 });
    expect(notesForHand(custom, 'left').map((n) => n.pitch.midi)).toEqual([60]);
  });
});

describe('tempo map', () => {
  const score = {
    tempos: [
      { start: 0, bpm: 120 },
      { start: 4, bpm: 60 },
    ],
  };

  it('converts beats to seconds across tempo changes', () => {
    expect(secondsAt(score, 0)).toBe(0);
    expect(secondsAt(score, 2)).toBe(1);
    expect(secondsAt(score, 4)).toBe(2);
    expect(secondsAt(score, 6)).toBe(4);
    expect(secondsAt(score, 6, 0.5)).toBe(8);
  });

  it('converts seconds back to beats', () => {
    for (const beat of [0, 1.5, 4, 5.25, 10]) expect(beatAt(score, secondsAt(score, beat))).toBeCloseTo(beat);
    // 8 seconds at half speed = 4 seconds at full speed = 4 beats at 120 bpm + 2 beats at 60 bpm
    expect(beatAt(score, 8, 0.5)).toBeCloseTo(6);
  });

  it('reports the tempo in effect at a beat', () => {
    expect(bpmAt(score, 3.9)).toBe(120);
    expect(bpmAt(score, 4)).toBe(60);
  });
});

describe('helpers', () => {
  const score = parseMusicXml(testPiece);

  it('selects bars for an A-B loop', () => {
    expect(notesInBars(score, 1, 1).map((n) => n.pitch.name)).toEqual(['C3', 'D3', 'F#5', 'G5']);
  });

  it('finds notes sounding at a beat, including held tied notes', () => {
    expect(notesSoundingAt(score, 4.5).map((n) => n.pitch.name)).toEqual(['C5', 'C3']);
  });

  it('spells MIDI numbers with sharps or flats from the key', () => {
    expect(pitchFromMidi(61).name).toBe('C#4');
    expect(pitchFromMidi(61, -2).name).toBe('Db4');
    expect(pitchFromMidi(60).octave).toBe(4);
    expect(pitchFromMidi(71, -2).name).toBe('B4');
  });
});
