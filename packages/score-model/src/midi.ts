import * as tonejsMidi from '@tonejs/midi';
import { buildScore, type RawMeasure, type RawNote } from './build.js';
import { pitchFromMidi } from './pitch.js';
import type { Hand, Part, Score, TimeSignature } from './types.js';
import { ScoreParseError } from './xml.js';

// @tonejs/midi ships CommonJS. Bundlers expose `Midi` as a named export, but Node's ESM
// loader only exposes it on the default export, so look in both places.
const Midi: typeof tonejsMidi.Midi =
  tonejsMidi.Midi ?? (tonejsMidi as unknown as { default: typeof tonejsMidi }).default.Midi;
type Midi = tonejsMidi.Midi;

/** Notes at or above this MIDI number go to the right hand when a file has only one track. Middle C is 60. */
export const DEFAULT_SPLIT_POINT = 60;

const MAJOR_FIFTHS: Record<string, number> = {
  Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
};
const MINOR_FIFTHS: Record<string, number> = {
  Ab: -7, Eb: -6, Bb: -5, F: -4, C: -3, G: -2, D: -1, A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7,
};

export interface MidiOptions {
  /** MIDI note number used to split a single-track file between hands. Default 60 (middle C). */
  splitPoint?: number;
}

/**
 * Parse a Standard MIDI File. MIDI has no hands, fingering or spelling, so:
 * two or more tracks are assigned to hands by their average pitch, a single
 * track is split at middle C, and notes are spelled from the key signature.
 */
export function parseMidi(bytes: Uint8Array, options: MidiOptions = {}): Score {
  let midi: Midi;
  try {
    midi = new Midi(bytes);
  } catch {
    throw new ScoreParseError('Could not read this MIDI file. It may be damaged.');
  }
  const ppq = midi.header.ppq || 480;
  const toBeats = (ticks: number) => ticks / ppq;

  const key = midi.header.keySignatures[0];
  const keyFifths = key ? ((key.scale === 'minor' ? MINOR_FIFTHS : MAJOR_FIFTHS)[key.key] ?? 0) : 0;

  const tracks = midi.tracks.filter((t) => t.notes.length > 0 && !t.instrument.percussion);
  const handForTrack = assignHands(tracks.map((t) => t.notes.map((n) => n.midi)));
  const split = options.splitPoint ?? DEFAULT_SPLIT_POINT;

  const endTicks = Math.max(0, ...tracks.flatMap((t) => t.notes.map((n) => n.ticks + n.durationTicks)));
  const measures = layoutMeasures(
    midi.header.timeSignatures.map((ts) => ({
      ticks: ts.ticks,
      time: { beats: ts.timeSignature[0] ?? 4, beatType: ts.timeSignature[1] ?? 4 },
    })),
    ppq,
    endTicks,
    keyFifths,
  );
  const measureStarts = measures.reduce<number[]>((acc, m, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1]! + measures[i - 1]!.duration);
    return acc;
  }, []);
  const locate = (beat: number) => {
    let index = 0;
    for (let i = 0; i < measureStarts.length; i++) if (measureStarts[i]! <= beat + 1e-9) index = i;
    return { measureIndex: index, beatInMeasure: beat - (measureStarts[index] ?? 0) };
  };

  const parts: Part[] = [];
  const notes: RawNote[] = [];
  tracks.forEach((track, trackIndex) => {
    const partId = `T${trackIndex + 1}`;
    parts.push({ id: partId, name: track.name || `Track ${trackIndex + 1}`, staves: 1 });
    for (const n of track.notes) {
      const start = toBeats(n.ticks);
      const hand = handForTrack[trackIndex] ?? (n.midi >= split ? 'right' : 'left');
      notes.push({
        partId,
        pitch: pitchFromMidi(n.midi, keyFifths),
        ...locate(start),
        duration: toBeats(n.durationTicks),
        staff: hand === 'right' ? 1 : 2,
        voice: '1',
        hand,
        fingering: [],
        articulations: [],
        slurs: [],
        grace: false,
        velocity: n.velocity,
        tieStart: false,
        tieStop: false,
      });
    }
  });

  return buildScore({
    title: midi.header.name || undefined,
    source: 'midi',
    parts,
    measuresByPart: [measures],
    notes,
    tempos: midi.header.tempos.map((t) => ({ bpm: t.bpm, ...locate(toBeats(t.ticks)) })),
    dynamics: [],
    issues: [],
    skipBarCheck: true,
  });
}

/**
 * Give each track a hand. One track: undefined (split note by note).
 * Several tracks: tracks whose average pitch is at or above the overall
 * middle go to the right hand; the highest track is always right, the lowest left.
 */
function assignHands(trackPitches: number[][]): Array<Hand | undefined> {
  if (trackPitches.length <= 1) return trackPitches.map(() => undefined);
  const averages = trackPitches.map((p) => p.reduce((s, x) => s + x, 0) / p.length);
  const highest = averages.indexOf(Math.max(...averages));
  const lowest = averages.indexOf(Math.min(...averages));
  const middle = (Math.max(...averages) + Math.min(...averages)) / 2;
  return averages.map((avg, i) => (i === highest ? 'right' : i === lowest ? 'left' : avg >= middle ? 'right' : 'left'));
}

function layoutMeasures(
  signatures: Array<{ ticks: number; time: TimeSignature }>,
  ppq: number,
  endTicks: number,
  keyFifths: number,
): RawMeasure[] {
  const sigs = [...signatures].sort((a, b) => a.ticks - b.ticks);
  if (sigs.length === 0 || sigs[0]!.ticks > 0) sigs.unshift({ ticks: 0, time: { beats: 4, beatType: 4 } });
  const measures: RawMeasure[] = [];
  let ticks = 0;
  let sigIndex = 0;
  do {
    while (sigIndex + 1 < sigs.length && sigs[sigIndex + 1]!.ticks <= ticks) sigIndex++;
    const time = sigs[sigIndex]!.time;
    const lengthTicks = (time.beats * 4 * ppq) / time.beatType;
    measures.push({
      number: String(measures.length + 1),
      implicit: false,
      duration: lengthTicks / ppq,
      timeSignature: time,
      keyFifths,
      voiceTotals: [],
    });
    ticks += lengthTicks;
  } while (ticks < endTicks);
  return measures;
}
