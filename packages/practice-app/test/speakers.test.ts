import { describe, expect, it } from 'vitest';
import { boostLowNotes, lowBoostWeight, outputWords } from '../src/speakers.js';

describe('low notes on small speakers', () => {
  it('boosts automatically only on the tablet’s own speakers', () => {
    expect(boostLowNotes('auto', { route: 'speaker', type: 'builtin' })).toBe(true);
    expect(boostLowNotes('auto', { route: 'headphones', type: 'wired' })).toBe(false);
    expect(boostLowNotes('auto', { route: 'external', type: 'bluetooth', name: 'JBL Flip 5' })).toBe(false);
    expect(boostLowNotes('auto', null)).toBe(false);
    expect(boostLowNotes('on', { route: 'headphones', type: 'wired' })).toBe(true);
    expect(boostLowNotes('off', { route: 'speaker', type: 'builtin' })).toBe(false);
  });

  it('boosts the lowest notes most, and leaves the rest alone', () => {
    const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
    expect(lowBoostWeight(hz(31))).toBe(1); // G1
    expect(lowBoostWeight(hz(43))).toBeGreaterThan(0.5); // G2
    expect(lowBoostWeight(hz(55))).toBeGreaterThan(0); // G3, a little
    expect(lowBoostWeight(hz(60))).toBe(0); // middle C
  });

  it('says where the sound is going', () => {
    expect(outputWords({ route: 'speaker', type: 'builtin' })).toMatch(/own speakers/);
    expect(outputWords({ route: 'headphones', type: 'bluetooth', name: 'Galaxy Buds' })).toBe('sound is going to headphones (Galaxy Buds)');
  });
});
