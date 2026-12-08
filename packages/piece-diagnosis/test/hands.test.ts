import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadScore } from '@pianomg/score-model';
import { handPart, mapPiece } from '../src/index.js';

const load = (name: string) => loadScore(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const parts = (name: string) => {
  const s = load(name);
  const map = mapPiece(s);
  const last = s.measures.length - 1;
  return { map, right: handPart(map, 'right', 0, last), left: handPart(map, 'left', 0, last) };
};

describe('each hand on its own', () => {
  it('scores each hand’s bars as well as both together', () => {
    const { map } = parts('hip-hop.musicxml');
    expect(map.handBars.right).toHaveLength(map.bars.length);
    // A hand alone is never harder than both hands together.
    map.bars.forEach((b, i) => expect(map.handBars.right[i]!.score).toBeLessThanOrEqual(b.score + 1e-9));
  });

  it('finds a simple left hand in Twinkle and Ode to Joy, real parts in Hip-hop', () => {
    for (const name of ['twinkle.musicxml', 'ode-to-joy.musicxml']) {
      const p = parts(name);
      expect([name, p.right]).toEqual([name, 'real']);
      expect([name, p.left]).toEqual([name, 'simple']);
    }
    const hip = parts('hip-hop.musicxml');
    expect([hip.right, hip.left]).toEqual(['real', 'real']);
  });

  it('finds no part for a hand with nothing to play in the bars', () => {
    const s = load('hip-hop.musicxml');
    const map = mapPiece(s);
    const silent = map.handBars.left.find((b) => b.score === 0);
    if (silent) expect(handPart(map, 'left', silent.index, silent.index)).toBe('none');
  });
});
