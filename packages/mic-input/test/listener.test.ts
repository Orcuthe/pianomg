import { describe, expect, it } from 'vitest';
import { PitchListener, detectNotes, magnitudeSpectrum, renderNotes, type MicNote, type TestNote } from '../src/index.js';

const SR = 48000;

/** Feed rendered notes through a listener in small chunks, as the microphone would. */
function listen(notes: TestNote[], options: { noise?: number; expect?: number[]; chunk?: number; confirm?: boolean } = {}): MicNote[] {
  const audio = renderNotes(notes, { sampleRate: SR, noise: options.noise });
  const listener = new PitchListener({ sampleRate: SR, confirm: options.confirm });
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

  it('hears the learner play a note before the app plays it, when the app planned it ahead', () => {
    const audio = renderNotes([{ midi: 60, start: 0.3 }], { sampleRate: SR, length: 1.5 });
    const listener = new PitchListener({ sampleRate: SR });
    listener.suppress([60], 3, 1.9); // the app's C4 will sound from 1.9 seconds: not yet
    expect(pitches(listener.push(audio, 0))).toEqual([60]);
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

/** Room sounds that are not the piano, for the confirm check. */
function hiss(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 31 - 1;
  };
}
function knock(seed: number): Float32Array {
  const a = new Float32Array(SR);
  const r = hiss(seed);
  let y = 0;
  for (let i = 14400; i < 20000; i++) {
    const t = (i - 14400) / SR;
    y = 0.9 * y + 0.1 * r();
    a[i] = 0.8 * y * Math.exp(-t * 30) + 0.3 * Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 25);
  }
  return a;
}
function clap(seed: number): Float32Array {
  const a = new Float32Array(SR);
  const r = hiss(seed);
  for (let i = 14400; i < 18000; i++) a[i] = 0.9 * r() * Math.exp(-(i - 14400) / 900);
  return a;
}
/** A voice: a harmonic sound whose pitch wavers (vibrato) or glides, as speech does. */
function voice(f0: number, vibrato: number, glide: number): Float32Array {
  const a = new Float32Array(SR);
  for (let i = 9600; i < 33600; i++) {
    const t = (i - 9600) / SR;
    const f = f0 * (1 + vibrato * Math.sin(2 * Math.PI * 5 * t)) * (1 + glide * t);
    let v = 0;
    for (let h = 1; h <= 10; h++) v += Math.sin(2 * Math.PI * f * h * t) / h;
    a[i] = 0.1 * v * Math.min(1, t * 15) * Math.min(1, (33600 - i) / 2400);
  }
  return a;
}

describe('confirm: only piano-like notes', () => {
  const expected = [36, 48, 55, 60, 64, 67, 72, 84];

  it('ignores knocks and claps, even when a note is expected', () => {
    for (const seed of [3, 7, 11]) {
      for (const midi of expected) {
        for (const sound of [knock(seed), clap(seed)]) {
          const listener = new PitchListener({ sampleRate: SR, confirm: true });
          listener.expect([midi]);
          expect(listener.push(sound, 0)).toEqual([]);
        }
      }
    }
  });

  it('ignores speech and sung notes, whose pitch wavers or glides', () => {
    for (const f0 of [110, 180, 260, 400]) {
      for (const [vibrato, glide] of [[0.03, 0], [0.01, 0], [0, 0.4]] as const) {
        const listener = new PitchListener({ sampleRate: SR, confirm: true });
        listener.expect([60]);
        expect(listener.push(voice(f0, vibrato, glide), 0)).toEqual([]);
      }
    }
  });

  it('never loses a piano note the listener hears without it, and keeps the time it was struck', () => {
    let heardNotes = 0;
    for (let midi = 36; midi <= 96; midi += 3) {
      for (const velocity of [0.25, 0.7]) {
        const plain = listen([{ midi, start: 0.3, velocity }], { noise: 0.01, expect: [midi] });
        const checked = listen([{ midi, start: 0.3, velocity }], { noise: 0.01, expect: [midi], confirm: true });
        expect(pitches(checked)).toEqual(pitches(plain));
        const note = checked.find((n) => n.midi === midi);
        if (note) {
          heardNotes++;
          expect(Math.abs(note.time - 0.3)).toBeLessThan(0.02);
        }
      }
    }
    expect(heardNotes).toBeGreaterThanOrEqual(40);
  }, 30_000);

  it('keeps a note whose strike is caught a moment early (a finger landing, a softer attack)', () => {
    // Replaying a real check-up showed good notes thrown away: the first look caught them
    // half-arrived and measured their pitch off. A note rings on from before, as in a lesson.
    for (const [prev, midi] of [[62, 64], [57, 59], [65, 64], [55, 53]] as const) {
      for (const attack of [0.003, 0.03, 0.06]) {
        const notes = [{ midi: prev, start: 0.3, duration: 1.2 }, { midi, start: 1.0, attack, touch: 0.04 }];
        const heard = listen(notes, { noise: 0.004, expect: [midi], confirm: true }).filter((n) => n.time > 0.8);
        expect(pitches(heard), `${midi} after ${prev}, attack ${attack}`).toContain(midi);
      }
    }
  });

  it('hears a quick melody and a chord the same as without it', () => {
    const melody = [60, 62, 64, 65, 67, 65, 64, 62].map((midi, i) => ({ midi, start: 0.3 + i * 0.25, duration: 0.24 }));
    expect(pitches(listen(melody, { confirm: true }))).toEqual(pitches(listen(melody)));
    const chord = [48, 60, 64, 67].map((midi) => ({ midi, start: 0.3 }));
    expect(pitches(listen(chord, { confirm: true })).sort()).toEqual(pitches(listen(chord)).sort());
  });
});
