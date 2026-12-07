import { pitchFromMidi, type Hand, type NoteEvent, type Score } from '@pianomg/score-model';

/**
 * A small 4/4 score for tests: [midi, start beat, chord note?, length?, hand?]. Notes at 60 and above are the
 * right hand unless said otherwise.
 */
export type N = [number, number, number?, number?, Hand?];

export function score(list: N[], bars?: number): Score {
  const notes: NoteEvent[] = [];
  for (const [midi, start, chord, duration = 1, hand] of list) {
    for (const m of chord === undefined ? [midi] : [midi, chord]) {
      const bar = Math.floor(start / 4);
      notes.push({
        id: `n${notes.length}`,
        pitch: pitchFromMidi(m),
        start,
        duration,
        measureIndex: bar,
        measureNumber: String(bar + 1),
        beatInMeasure: start - bar * 4,
        hand: hand ?? (m >= 60 ? 'right' : 'left'),
        staff: (hand ?? (m >= 60 ? 'right' : 'left')) === 'right' ? 1 : 2,
        voice: '1',
        partId: 'P1',
        fingering: [],
        articulations: [],
        slurs: [],
        grace: false,
        velocity: 0.7,
      });
    }
  }
  notes.sort((a, b) => a.start - b.start || a.pitch.midi - b.pitch.midi);
  const count = bars ?? Math.max(1, ...notes.map((n) => n.measureIndex + 1));
  const measures = Array.from({ length: count }, (_, i) => ({
    index: i,
    number: String(i + 1),
    start: i * 4,
    duration: 4,
    timeSignature: { beats: 4, beatType: 4 },
    keyFifths: 0,
    implicit: false,
  }));
  return { source: 'musicxml', parts: [{ id: 'P1', name: 'Piano', staves: 2 }], measures, notes, tempos: [{ start: 0, bpm: 100 }], dynamics: [], issues: [], duration: count * 4 };
}
