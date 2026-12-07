import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadScore } from '@pianomg/score-model';
import { MemoryStore } from '../src/store.js';
import { keepRun, keptRuns, RunRecorder, runsFile } from '../src/run-log.js';

const score = loadScore(readFileSync('../piece-diagnosis/test/fixtures/twinkle.musicxml', 'utf8'));
const info = { pieceId: 'twinkle', title: 'Twinkle', activity: 'along', speed: 0.8, hands: 'right', source: 'midi', bars: [0, 1] as [number, number] };

describe('practice recordings', () => {
  it('records what was due in the bars and hands played, and every press and release', () => {
    const r = new RunRecorder(score, info, ['right']);
    expect(r.log.due.length).toBeGreaterThan(0);
    expect(r.log.due.every(([, , , , bar, hand]) => bar <= 1 && hand === 'r')).toBe(true);
    expect(r.log.tempos[0]![1]).toBeGreaterThan(0);
    expect(r.empty).toBe(true);
    const t = performance.now() / 1000;
    r.heard({ midi: 60, time: t + 0.5, type: 'on', velocity: 0.5 }, 0.02);
    r.heard({ midi: 60, time: t + 0.9, type: 'off' }, null);
    expect(r.empty).toBe(false);
    expect(r.log.played[0]).toEqual([60, expect.any(Number), 0.02, 64]);
    expect(r.log.played[1]![3]).toBe(-1);
    expect(r.log.played[1]![2]).toBeNull();
  });

  it('keeps the last 20 runs with how they were marked, and skips runs with nothing played', async () => {
    const store = new MemoryStore();
    await keepRun(store, new RunRecorder(score, info, ['right']), undefined);
    expect(await keptRuns(store)).toEqual([]);
    for (let i = 0; i < 23; i++) {
      const r = new RunRecorder(score, { ...info, title: `run ${i}` }, ['right']);
      r.heard({ midi: 60, time: performance.now() / 1000, type: 'on' }, 0);
      await keepRun(store, r, { overall: 90, bars: [[0, 90]] });
    }
    const runs = await keptRuns(store);
    expect(runs).toHaveLength(20);
    expect(runs[0]!.title).toBe('run 3');
    expect(runs[19]!.result?.overall).toBe(90);
    const file = runsFile(runs);
    expect(file.name).toMatch(/^pianomg-runs-\d{4}-\d\d-\d\d\.json$/);
    expect(JSON.parse(new TextDecoder().decode(file.bytes)).runs).toHaveLength(20);
  });
});
