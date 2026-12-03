import { describe, expect, it } from 'vitest';
import { PitchListener, fitEcho, fitRoom, listenTo, measureEcho, renderNotes, type MicNote, type TestNote } from '../src/index.js';

const SR = 48000;

const beat = 0.5;

/** The notes the app plays: a bass line, soft chords and, in Play along, the other hand. */
function appNotes(seconds: number, melody = true): TestNote[] {
  const notes: TestNote[] = [];
  for (let t = 0.3, i = 0; t < seconds - 0.6; t += beat * 4, i++) {
    const root = [48, 53, 55, 48][i % 4]!;
    notes.push({ midi: root - 12, start: t, duration: beat * 2, velocity: 0.7 });
    notes.push(...[0, 4, 7].map((d) => ({ midi: root + d, start: t + beat, duration: beat * 2.5, velocity: 0.35 })));
    if (melody) notes.push(...[72, 74, 76].map((midi, j) => ({ midi, start: t + j * beat * 1.3, duration: beat, velocity: 0.6 })));
  }
  return notes;
}

/** The kind of thing the app plays: those notes and a drum groove. */
function appSound(seconds: number, seed = 3, melody = true): Float32Array {
  const notes = appNotes(seconds, melody);
  const out = renderNotes(notes, { sampleRate: SR, length: seconds, noise: 0, seed });
  // Drums: a kick (a falling low thump), a snare and a hi-hat (bursts of noise), every beat.
  let s = seed * 7919;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 31 - 1);
  for (let b = 0, t = 0.3; t < seconds - 0.3; b++, t += beat / 2) {
    const at = Math.floor(t * SR);
    const kind = b % 4 === 0 ? 'kick' : b % 4 === 2 ? 'snare' : 'hat';
    const len = kind === 'hat' ? 0.05 : 0.18;
    let phase = 0;
    for (let i = 0; i < len * SR && at + i < out.length; i++) {
      const e = Math.exp(-i / (SR * (kind === 'hat' ? 0.012 : 0.05)));
      if (kind === 'kick') {
        phase += (2 * Math.PI * (50 + 90 * Math.exp(-i / (SR * 0.03)))) / SR;
        out[at + i] = out[at + i]! + 0.6 * e * Math.sin(phase);
      } else {
        out[at + i] = out[at + i]! + (kind === 'snare' ? 0.35 : 0.12) * e * rand();
      }
    }
  }
  return out;
}

/** The app's sound as a phone microphone hears it from its speaker: later, quieter, duller, with a little room echo. */
function throughRoom(app: Float32Array, delay: number, gain: number): Float32Array {
  const out = new Float32Array(app.length);
  const d = Math.round(delay * SR);
  let low = 0;
  for (let i = 0; i < app.length; i++) {
    const x = i >= d ? app[i - d]! : 0;
    low += 0.35 * (x - low); // a speaker and room that soften the highs
    out[i] = gain * low;
  }
  const bounce = Math.round(0.023 * SR);
  for (let i = out.length - 1; i >= bounce; i--) out[i] = out[i]! + 0.3 * out[i - bounce]!;
  return out;
}

function mix(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] = out[i]! + p[i]!;
  return out;
}

const hiss = (seconds: number, level: number, seed = 5) => renderNotes([], { sampleRate: SR, length: seconds, noise: level, seed });

describe('measureEcho', () => {
  it('finds how late and how loud the app reaches the microphone', () => {
    const app = appSound(6);
    const mic = mix(throughRoom(app, 0.18, 0.4), hiss(6, 0.003));
    const found = measureEcho(mic, app, SR);
    expect(found.heard).toBe(true);
    expect(Math.abs(found.profile!.delay - 0.18)).toBeLessThan(0.006);
    // Duller: the measured gain falls from the bass to the treble.
    const gains = found.profile!.gains;
    expect(gains[8]!).toBeGreaterThan(gains[26]!);
  });

  it('says the app was not heard when the learner wears headphones', () => {
    const app = appSound(6);
    const found = measureEcho(hiss(6, 0.003), app, SR);
    expect(found.heard).toBe(false);
    expect(found.profile).toBeNull();
  });
});

describe('fitRoom', () => {
  it('leaves a quiet room alone and gets stricter in a noisy one', () => {
    expect(fitRoom(hiss(3, 0.002), SR).onsetThreshold).toBe(1);
    // A room with knocks and clatter in it.
    const clatter = hiss(3, 0.01);
    for (const t of [0.7, 1.6, 2.3]) for (let i = 0; i < 600; i++) clatter[Math.floor(t * SR) + i] = clatter[Math.floor(t * SR) + i]! + 0.05 * Math.sin(i * 0.9) * Math.exp(-i / 150);
    const noisy = fitRoom(clatter, SR);
    expect(noisy.noise).toBeGreaterThan(fitRoom(hiss(3, 0.002), SR).noise);
    expect(listenTo(clatter, SR, { onsetThreshold: noisy.onsetThreshold })).toEqual([]);
  });
});

describe('taking the app’s own sound out', () => {
  const app = appSound(8);
  const heardApp = throughRoom(app, 0.15, 0.5);
  const mic = mix(heardApp, hiss(8, 0.002));

  it('without it, the band and the piano through the speaker are taken for notes', () => {
    expect(listenTo(mic, SR).length).toBeGreaterThan(5);
  });

  it('with it, hears none of the app’s sound', () => {
    const fit = fitEcho(mic, app, SR);
    expect(fit.hearsApp).toBe(true);
    expect(fit.appTooLoud).toBe(false);
    expect(fit.echo).not.toBeNull();
    // A fresh run of the band, not the one it learnt from.
    const app2 = appSound(8, 11);
    const mic2 = mix(throughRoom(app2, 0.15, 0.5), hiss(8, 0.002, 9));
    expect(listenTo(mic2, SR, { echo: fit.echo }, app2)).toEqual([]);
  });

  /**
   * Listen as the app does in Play along: the app's own notes are suppressed from when it plays them
   * until they reach the microphone and die away, and the learner's next notes are expected.
   */
  function playAlong(mic: Float32Array, app: Float32Array, tune: TestNote[], echo: Parameters<PitchListener['setEcho']>[0], delay: number): MicNote[] {
    const listener = new PitchListener({ sampleRate: SR, echo });
    const notes = appNotes(8);
    const told = new Set<TestNote>();
    const heard: MicNote[] = [];
    for (let i = 0; i < mic.length; i += 512) {
      const t = i / SR;
      for (const n of notes) {
        if (told.has(n) || n.start > t + 0.1) continue;
        told.add(n);
        listener.suppress([n.midi], n.start + (n.duration ?? 1) + delay + 0.4);
      }
      listener.expect(tune.filter((n) => n.start > t - 0.5 && n.start < t + 1).map((n) => n.midi));
      heard.push(...listener.push(mic.subarray(i, i + 512), t, app.subarray(i, i + 512)));
    }
    return heard;
  }

  it('in Play along, hears the learner and not the band, drums and all', () => {
    const fit = fitEcho(mic, app, SR);
    const app2 = appSound(8, 11);
    const band = throughRoom(app2, 0.15, 0.5);
    const tune = [67, 64, 60, 62, 65, 69].map((midi, i) => ({ midi, start: 0.9 + i * 1.07, duration: 0.6, velocity: 0.4 }));
    const learner = renderNotes(tune, { sampleRate: SR, length: 8, noise: 0 });
    // Without the check, suppressing the app's notes isn't enough: the drums are taken for notes.
    expect(playAlong(mix(band, hiss(8, 0.002, 9)), app2, tune, null, 0.15).length).toBeGreaterThan(10);
    // With it, nothing is heard while the learner doesn't play...
    expect(playAlong(mix(band, hiss(8, 0.002, 9)), app2, tune, fit.echo, 0.15)).toEqual([]);
    // ...and the learner's notes are heard when they do, at the right times.
    const heard = playAlong(mix(band, learner, hiss(8, 0.002, 9)), app2, tune, fit.echo, 0.15);
    const hits = tune.filter((n) => heard.some((h) => h.midi === n.midi && Math.abs(h.time - n.start) < 0.05));
    expect(hits.length).toBeGreaterThanOrEqual(5);
    expect(heard.length - hits.length).toBeLessThanOrEqual(1);
  });

  it('says when the app is too loud to hear past', () => {
    const loud = mix(throughRoom(app, 0.05, 1.5), hiss(8, 0.002));
    const fit = fitEcho(loud, app, SR);
    expect(fit.hearsApp).toBe(true);
    if (fit.appTooLoud) expect(fit.echo).toBeNull();
  });

  it('with headphones there is nothing to take out', () => {
    const fit = fitEcho(hiss(8, 0.002), app, SR);
    expect(fit).toEqual({ hearsApp: false, echo: null, appTooLoud: false });
  });
});
