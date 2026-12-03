import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadScore } from '@pianomg/score-model';
import { diagnose } from '@pianomg/score-doctor';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, DEFAULT_SETTINGS, Library, barProgress, keyMakesSound, type Session } from '../src/library.js';
import { MemoryStore } from '../src/store.js';

const piece = (name: string) => readFileSync(join(process.cwd(), 'src/pieces', name), 'utf8');
const BUILT_INS = [
  { id: 'builtin-ode-to-joy', fileName: 'Ode to Joy', data: piece('ode-to-joy.musicxml') },
  { id: 'builtin-twinkle', fileName: 'Twinkle', data: piece('twinkle.musicxml') },
  { id: 'builtin-lightly-row', fileName: 'Lightly Row', data: piece('lightly-row.musicxml') },
];

const report = (overall: number, bars: Array<[number, number]>) => ({
  overall,
  bars: bars.map(([i, score]) => ({ measureIndex: i, measureNumber: String(i + 1), score, right: 0, wrong: 0, missed: 0, offBeat: 0 })),
  weakest: [],
  suggestedLoop: null,
  suggestedSpeed: null,
  summary: '',
});
const run = { mode: 'wait' as const, hands: 'right' as const, listening: 'mic' as const, speed: 0.7, loopBars: null };

describe('built-in pieces', () => {
  it('are clean, public-domain beginner pieces the score check passes', () => {
    for (const b of BUILT_INS) {
      const d = diagnose(loadScore(b.data));
      expect(d.findings.filter((f) => f.severity !== 'note'), b.fileName).toEqual([]);
      expect(d.facts.hands).toEqual(['right', 'left']);
      expect(d.facts.hasFingering).toBe(true);
    }
  });
});

describe('Library', () => {
  it('adds the built-in pieces once, and keeps removed ones removed', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    await library.ensureBuiltIns();
    const titles = (await library.list()).map((p) => p.piece.title);
    expect(titles).toEqual(['Ode to Joy', 'Twinkle, Twinkle, Little Star', 'Lightly Row']);
    await library.remove('builtin-twinkle');
    await library.ensureBuiltIns();
    expect((await library.list()).map((p) => p.piece.id)).not.toContain('builtin-twinkle');
  });

  it('adds a file, keeping the file itself, and refuses one it cannot read', async () => {
    const library = new Library(new MemoryStore());
    const { piece: added, score } = await library.add('my-piece.musicxml', piece('lightly-row.musicxml'));
    expect(added).toMatchObject({ title: 'Lightly Row', composer: 'Traditional', fileName: 'my-piece.musicxml', bars: 16 });
    expect(score.measures).toHaveLength(16);
    expect((await library.piece(added.id))?.data).toBe(piece('lightly-row.musicxml'));
    await expect(library.add('broken.musicxml', '<not-music/>')).rejects.toThrow();
    expect(await library.list()).toHaveLength(1);
  });

  it('remembers settings per piece and app preferences', async () => {
    const library = new Library(new MemoryStore());
    expect(await library.settings('x')).toEqual(DEFAULT_SETTINGS);
    await library.saveSettings('x', { speed: 0.5, loopBars: [2, 3] });
    expect(await library.settings('x')).toMatchObject({ speed: 0.5, loopBars: [2, 3], practice: 'listen' });
    expect(await library.prefs()).toEqual(DEFAULT_PREFS);
    await library.savePrefs({ listening: 'off', latency: { piano: 0.01, mic: 0.08 } });
    expect(await library.prefs()).toMatchObject({ listening: 'off', latency: { piano: 0.01, mic: 0.08 }, look: DEFAULT_PREFS.look });
  });

  it('keeps each run, puts recently practised pieces first, and forgets runs with the piece', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    await library.record('builtin-lightly-row', report(70, [[0, 60], [1, 80]]), run);
    await library.record('builtin-lightly-row', report(85, [[0, 80], [1, 90]]), run);
    const list = await library.list();
    expect(list[0]).toMatchObject({ piece: { id: 'builtin-lightly-row' }, sessions: 2, best: 85, last: 85 });
    expect((await library.sessions('builtin-lightly-row')).map((s) => s.overall)).toEqual([70, 85]);
    await library.remove('builtin-lightly-row');
    expect(await library.sessions('builtin-lightly-row')).toEqual([]);
  });
});

describe('defaults and the keyboard sound', () => {
  it('opens new pieces at full speed', () => {
    expect(DEFAULT_SETTINGS.speed).toBe(1);
  });
  it('sounds the screen keys only with Screen keys, unless set on or off', () => {
    expect(DEFAULT_PREFS.keySound).toBe('auto');
    expect((['off', 'keys', 'piano', 'mic'] as const).map((l) => keyMakesSound('auto', l))).toEqual([false, true, false, false]);
    expect((['off', 'keys', 'piano', 'mic'] as const).every((l) => keyMakesSound('on', l))).toBe(true);
    expect((['off', 'keys', 'piano', 'mic'] as const).some((l) => keyMakesSound('off', l))).toBe(false);
  });
  it('gives older saved preferences the automatic keyboard sound', async () => {
    const store = new MemoryStore();
    await store.put('prefs', 'app', { listening: 'mic', theme: 'dark' });
    const library = new Library(store, []);
    expect((await library.prefs()).keySound).toBe('auto');
  });
});

describe('barProgress', () => {
  it('averages each bar over recent runs and shows which way it is going', () => {
    const s = (overall: number, bars: Array<[number, number]>, at: number): Session => ({
      id: String(at), pieceId: 'p', at, ...run, overall,
      bars: bars.map(([measureIndex, score]) => ({ measureIndex, measureNumber: String(measureIndex + 1), score })),
    });
    const progress = barProgress([s(50, [[0, 40], [1, 90]], 1), s(70, [[0, 60], [1, 92]], 2), s(80, [[0, 80], [1, 70]], 3)]);
    expect(progress).toEqual([
      { measureIndex: 0, measureNumber: '1', average: 60, trend: 'up', runs: 3 },
      { measureIndex: 1, measureNumber: '2', average: 84, trend: 'down', runs: 3 },
    ]);
  });
});
