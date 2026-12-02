import { describe, expect, it } from 'vitest';
import { ScoreViewError, buildCursorMap, stepIndexAt, toMusicXml } from '../src/index.js';
import { zipSync, strToU8 } from 'fflate';

describe('cursor map', () => {
  it('keeps the first visit of each beat, so repeats play through once', () => {
    // A renderer walking a two-bar repeat visits bar 1 twice.
    const steps = [0, 1, 2, 3, 0, 1, 2, 3, 4].map((beat) => ({ beat, measureIndex: Math.floor(beat / 4) }));
    const map = buildCursorMap(steps);
    expect(map.map((m) => m.beat)).toEqual([0, 1, 2, 3, 4]);
    expect(map.map((m) => m.step)).toEqual([0, 1, 2, 3, 8]);
  });

  it('finds the step that has most recently started', () => {
    const map = [{ beat: 0 }, { beat: 1 }, { beat: 1.5 }, { beat: 4 }];
    expect(stepIndexAt(map, -1)).toBe(0);
    expect(stepIndexAt(map, 0)).toBe(0);
    expect(stepIndexAt(map, 1.49)).toBe(1);
    expect(stepIndexAt(map, 1.5)).toBe(2);
    expect(stepIndexAt(map, 3.99)).toBe(2);
    expect(stepIndexAt(map, 100)).toBe(3);
  });
});

describe('reading files', () => {
  const xml = '<?xml version="1.0"?><score-partwise><part-list/></score-partwise>';

  it('passes MusicXML text through', () => {
    expect(toMusicXml(xml)).toBe(xml);
    expect(toMusicXml(new TextEncoder().encode(xml))).toBe(xml);
  });

  it('unzips .mxl files', () => {
    const container = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>';
    const mxl = zipSync({ 'META-INF/container.xml': strToU8(container), 'score.xml': strToU8(xml) });
    expect(toMusicXml(mxl)).toBe(xml);
  });

  it('refuses MIDI, which has no notation', () => {
    const midi = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6]);
    expect(() => toMusicXml(midi)).toThrow(ScoreViewError);
  });
});
