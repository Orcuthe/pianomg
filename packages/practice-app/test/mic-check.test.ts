import { describe, expect, it } from 'vitest';
import { describeCheck, testPattern } from '../src/mic-check.js';

const base = { noise: 0.01, onsetThreshold: 1, hearsApp: true, echo: { delay: 0.12, gains: [0.3], strength: 3 }, appTooLoud: false, heard: 8, asked: 8 };

describe('microphone check', () => {
  it('plays every kind of sound the app makes, low to high, in a few seconds', () => {
    const { band, piano, clicks } = testPattern(10);
    expect(new Set(band.map((b) => b.sound))).toEqual(new Set(['kick', 'snare', 'hat', 'bass', 'chord']));
    const pitches = piano.map((n) => n.midi);
    expect(Math.min(...pitches)).toBeLessThanOrEqual(48);
    expect(Math.max(...pitches)).toBeGreaterThanOrEqual(80);
    const times = [...band.map((b) => b.time), ...piano.map((n) => n.time), ...clicks];
    expect(Math.min(...times)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...times)).toBeLessThan(10 + 6.5);
  });

  it('explains what it found in plain words', () => {
    expect(describeCheck(base, 0.085)).toEqual([
      'Your room is nice and quiet.',
      'The microphone hears the app’s speaker 120 ms later. The app now leaves its own sounds out, drums included.',
      'It heard 8 of your 8 Cs.',
      'Your microphone is 85 ms behind, and the app allows for it.',
    ]);
  });

  it('gives advice when something needs changing', () => {
    const lines = describeCheck({ ...base, onsetThreshold: 2.2, echo: null, appTooLoud: true, heard: 3 }, null).join(' ');
    expect(lines).toMatch(/a little noisy/);
    expect(lines).toMatch(/too loud/);
    expect(lines).toMatch(/only 3 of your 8/);
    expect(lines).not.toMatch(/ms behind/);
  });

  it('says when headphones let the whole band play', () => {
    expect(describeCheck({ ...base, hearsApp: false, echo: null }, null).join(' ')).toMatch(/whole band/);
  });
});

describe('microphone check, when other sounds got in the way', () => {
  it('asks to try again in the quiet', () => {
    expect(describeCheck({ ...base, echo: null }, null).join(' ')).toMatch(/Other sounds got in the way/);
  });
});
