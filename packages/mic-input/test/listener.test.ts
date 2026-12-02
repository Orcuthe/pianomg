import { describe, expect, it } from 'vitest';
import { PitchListener, detectNotes, magnitudeSpectrum, renderNotes, type MicNote, type TestNote } from '../src/index.js';

const SR = 48000;

/** Feed rendered notes through a listener in small chunks, as the microphone would. */
function listen(notes: TestNote[], options: { noise?: number; expect?: number[]; chunk?: number } = {}): MicNote[] {
  const audio = renderNotes(notes, { sampleRate: SR, noise: options.noise });
  const listener = new PitchListener({ sampleRate: SR });
  if (options.expect) listener.expect(options.expect);
  const heard: MicNote[] = [];
  const chunk = options.chunk ?? 128;
  for (let i = 0; i < audio.length; i += chunk) heard.push(...listener.push(audio.subarray(i, i + chunk), i / SR));
  return heard;
}

const pitches = (heard: MicNote[]) => heard.map((n) => n.midi);

describe('magnitudeSpectrum', () => {
  it('puts a sine in the right bin at about full height', () => {
    const n = 4096;
    const bin = 100;
    const sine = Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * bin * i) / n));
    const spectrum = magnitudeSpectrum(sine);
    expect(spectrum.indexOf(Math.max(...spectrum))).toBe(bin);
    expect(spectrum[bin]).toBeCloseTo(1, 1);
  });

  it('refuses sizes that are not a power of two', () => {
    expect(() => magnitudeSpectrum(new Float32Array(1000))).toThrow(/power of two/);
  });
});

describe('PitchListener', () => {
  it('hears a melody, including a repeated note, at the right times', () => {
    const heard = listen([64, 64, 65, 67].map((midi, i) => ({ midi, start: 0.3 + i * 0.5, duration: 0.5 })));
    expect(pitches(heard)).toEqual([64, 64, 65, 67]);
    heard.forEach((n, i) => expect(Math.abs(n.time - (0.3 + i * 0.5))).toBeLessThan(0.02));
    for (const n of heard) {
      expect(n.source).toBe('mic');
      expect(n.type).toBe('on');
      expect(n.confidence).toBeGreaterThan(0.8);
    }
  });

  it('names notes across the whole range it listens to, C2 to C7', () => {
    const range = [36, 43, 48, 55, 60, 67, 72, 79, 84, 91, 96];
    expect(pitches(listen(range.map((midi, i) => ({ midi, start: 0.3 + i * 0.6, duration: 0.5 }))))).toEqual(range);
  });

  it('keeps up with quick notes', () => {
    const run = [60, 62, 64, 65, 67, 65, 64, 62];
    expect(pitches(listen(run.map((midi, i) => ({ midi, start: 0.3 + i * 0.125, duration: 0.125 }))))).toEqual(run);
  });

  it('hears every note of a chord, and both hands together', () => {
    expect(pitches(listen([60, 64, 67].map((midi) => ({ midi, start: 0.3 })))).sort()).toEqual([60, 64, 67]);
    expect(pitches(listen([48, 64].map((midi) => ({ midi, start: 0.3 })))).sort()).toEqual([48, 64]);
    expect(pitches(listen([60, 61].map((midi) => ({ midi, start: 0.3 })))).sort()).toEqual([60, 61]);
  });

  it('hears an octave, which shares every harmonic with the note below', () => {
    expect(pitches(listen([60, 72].map((midi) => ({ midi, start: 0.3 })))).sort()).toEqual([60, 72]);
  });

  it('with expected notes, finds all four notes of a two-hand chord', () => {
    const chord = [48, 60, 64, 67];
    expect(pitches(listen(chord.map((midi) => ({ midi, start: 0.3 })), { expect: chord })).sort()).toEqual(chord);
  });

  it('does not hear an expected note that was not played, even when it is a harmonic of one that was', () => {
    expect(pitches(listen([{ midi: 48, start: 0.3 }], { expect: [48, 67] }))).toEqual([48]); // G4 is C3's third harmonic
    expect(pitches(listen([{ midi: 64, start: 0.3 }], { expect: [60, 64] }))).toEqual([64]);
  });

  it('reports a wrong note even when another note is expected', () => {
    expect(pitches(listen([{ midi: 62, start: 0.3 }], { expect: [60] }))).toEqual([62]);
  });

  it('only hears new notes while a held note or a loud chord rings on', () => {
    const held = [{ midi: 48, start: 0.3, duration: 2 }, ...[64, 65, 67].map((midi, i) => ({ midi, start: 0.8 + i * 0.4, duration: 0.4 }))];
    expect(pitches(listen(held))).toEqual([48, 64, 65, 67]);
    const loud = [...[48, 52, 55].map((midi) => ({ midi, start: 0.3, duration: 2, velocity: 1 })), { midi: 72, start: 0.9, velocity: 0.4 }, { midi: 71, start: 1.4, velocity: 0.4 }];
    expect(pitches(listen(loud)).slice(3)).toEqual([72, 71]);
  });

  it('hears soft notes, and notes in a noisy room', () => {
    expect(pitches(listen([{ midi: 60, start: 0.3, velocity: 0.2 }, { midi: 62, start: 1, velocity: 0.2 }]))).toEqual([60, 62]);
    expect(pitches(listen([{ midi: 60, start: 0.3 }, { midi: 67, start: 1 }], { noise: 0.06 }))).toEqual([60, 67]);
  });

  it('stays quiet in silence and for a clap', () => {
    expect(listen([], { noise: 0.01 })).toEqual([]);
    const clap = new Float32Array(SR);
    let seed = 7;
    for (let i = 14400; i < 16800; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      clap[i] = 0.6 * (seed / 2 ** 31 - 1) * Math.exp(-(i - 14400) / 400);
    }
    const listener = new PitchListener({ sampleRate: SR });
    expect(listener.push(clap, 0)).toEqual([]);
  });

  it('gives the same notes however the audio is cut up', () => {
    const notes = [60, 64, 67, 72].map((midi, i) => ({ midi, start: 0.2 + i * 0.3, duration: 0.3 }));
    expect(pitches(listen(notes, { chunk: 128 }))).toEqual(pitches(listen(notes, { chunk: 1000 })));
  });

  it('ignores notes the app is playing out loud, but still hears the learner', () => {
    const audio = renderNotes([{ midi: 48, start: 0.3 }, { midi: 64, start: 0.3 }, { midi: 60, start: 3 }], { sampleRate: SR });
    const listener = new PitchListener({ sampleRate: SR });
    listener.suppress([48], 2); // the app plays the left hand's C3 until 2 seconds
    expect(pitches(listener.push(audio, 0))).toEqual([64, 60]);
  });

  it('measures the level for a meter', () => {
    const listener = new PitchListener({ sampleRate: SR });
    listener.push(new Float32Array(4096), 0);
    expect(listener.level).toBe(0);
    listener.push(renderNotes([{ midi: 60, start: 0 }], { sampleRate: SR, length: 0.2 }), 4096 / SR);
    expect(listener.level).toBeGreaterThan(0.05);
  });
});

describe('detectNotes', () => {
  it('finds nothing in an empty spectrum', () => {
    expect(detectNotes(new Float32Array(2048), { sampleRate: SR, size: 4096 })).toEqual([]);
  });
});
