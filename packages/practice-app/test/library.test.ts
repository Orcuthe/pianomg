import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadScore } from '@pianomg/score-model';
import { diagnose } from '@pianomg/score-doctor';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, DEFAULT_SETTINGS, Library, readPieceBytes, barFlawless, barProgress, keyMakesSound, nextSection, runSections, sectionProgress, starLimit, type Session } from '../src/library.js';
import { MemoryStore } from '../src/store.js';

const piece = (name: string) => readFileSync(join(process.cwd(), 'src/pieces', name), 'utf8');
const BUILT_INS = [
  { id: 'builtin-ode-to-joy', fileName: 'Ode to Joy', data: piece('ode-to-joy.musicxml') },
  { id: 'builtin-twinkle', fileName: 'Twinkle', data: piece('twinkle.musicxml') },
  { id: 'builtin-lightly-row', fileName: 'Lightly Row', data: piece('lightly-row.musicxml') },
];

const report = (overall: number, bars: Array<[number, number]>) => ({
  overall,
  perfect: 0,
  notes: 0,
  bars: bars.map(([i, score]) => ({ measureIndex: i, measureNumber: String(i + 1), score, right: 0, wrong: 0, missed: 0, offBeat: 0, perfect: 0 })),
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

describe('wrong notes', () => {
  it('shows wrong keys whenever the pupil is marked, unless they chose Learn the Notes only', async () => {
    const store = new MemoryStore();
    await store.put('prefs', 'app', { wrongNotes: 'wait' });
    expect((await new Library(store, []).prefs()).wrongNotes).toBe('both');
    await store.put('prefs', 'app', { wrongNotes: 'wait', wrongNotesChosen: true });
    expect((await new Library(store, []).prefs()).wrongNotes).toBe('wait');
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

describe('section stars', () => {
  const bars = (from: number, to: number, score: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ measureIndex: from + i, measureNumber: String(from + i + 1), score }));
  const s = (at: number, over: Partial<Session>): Session => ({ id: String(at), pieceId: 'p', at, ...run, overall: 0, bars: [], ...over });

  it('splits the built-in pieces into four-bar phrases', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    const twinkle = (await library.piece('builtin-twinkle'))!;
    expect(library.sections(twinkle).map((x) => [x.from, x.to])).toEqual([[0, 3], [4, 7], [8, 11]]);
  });

  it('keeps three stars for Play along at full speed', () => {
    expect(starLimit({ mode: 'along', speed: 1 })).toBe(3);
    expect(starLimit({ mode: 'along', speed: 0.75 })).toBe(2);
    expect(starLimit({ mode: 'wait', speed: 1 })).toBe(2);
  });

  it('calls a bar flawless only with every note right and tightly in time', () => {
    const clean = { right: 6, wrong: 0, missed: 0, offBeat: 0 };
    expect(barFlawless(clean)).toBe(true);
    expect(barFlawless({ ...clean, offBeat: 1 })).toBe(false);
    expect(barFlawless({ ...clean, wrong: 1 })).toBe(false);
    expect(barFlawless({ ...clean, missed: 1 })).toBe(false);
    expect(barFlawless({ ...clean, shortHeld: 1 })).toBe(false);
    expect(barFlawless({ ...clean, right: 0 })).toBe(false);
  });

  it('gives a section a gold mark when every bar of it is flawless at full speed, and keeps it', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    const sections = library.sections((await library.piece('builtin-twinkle'))!);
    const flawless = (from: number, to: number) => bars(from, to, 100).map((b) => ({ ...b, flawless: true as const }));
    // Section 1 (bars 1-4) all flawless; section 2 has one bar that isn't.
    const run = s(1, { mode: 'along', speed: 1, bars: [...flawless(0, 3), ...flawless(4, 6), ...bars(7, 7, 100)] });
    expect(runSections(run, sections).map((r) => r.flawless)).toEqual([true, false]);
    // Not at full speed: no gold mark, however clean.
    expect(runSections({ ...run, speed: 0.8 }, sections).every((r) => !r.flawless)).toBe(true);
    // Kept once earned, whatever comes after.
    const later = s(2, { mode: 'along', speed: 1, bars: bars(0, 3, 80) });
    expect(sectionProgress([run, later], sections, 'right').map((p) => !!p.flawless)).toEqual([true, false]);
  });

  it('keeps the best stars per section for each hands choice, and picks the section to work on next', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    const sections = library.sections((await library.piece('builtin-twinkle'))!);
    const runs = [
      s(1, { mode: 'along', speed: 1, bars: [...bars(0, 3, 98), ...bars(4, 7, 70), ...bars(8, 11, 85)] }),
      s(2, { mode: 'wait', speed: 0.7, bars: [...bars(0, 3, 100), ...bars(4, 7, 50)] }),
      // A loop over part of section 3 doesn't count for it.
      s(3, { mode: 'along', speed: 1, loopBars: [9, 10], bars: bars(9, 10, 100) }),
      s(4, { hands: 'both', mode: 'along', speed: 1, bars: bars(0, 11, 100) }),
    ];
    const right = sectionProgress(runs, sections, 'right');
    // Twinkle's bars 9-12 are bars 1-4 again, so they count for section 1: two sections to learn.
    expect(right.map((p) => [p.best, p.last, p.runs])).toEqual([[3, 100, 3], [1, 50, 2]]);
    expect(nextSection(right)?.section.index).toBe(1);
    expect(sectionProgress(runs, sections, 'left').map((p) => p.best)).toEqual([0, 0]);
    expect(nextSection(sectionProgress(runs, sections, 'left'))?.section.index).toBe(0);
    expect(nextSection(sectionProgress(runs, sections, 'both'))).toBeUndefined();
  });

  it('shows stars earned on the library list', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    await library.record('builtin-twinkle', report(90, [[0, 100], [1, 100], [2, 100], [3, 100], [4, 70]]), { ...run, mode: 'along', speed: 1 });
    const twinkle = (await library.list()).find((p) => p.piece.id === 'builtin-twinkle')!;
    // Section 1 three stars; section 2 one star (bars 6 to 8 have nothing for this hand in this made-up report).
    expect(twinkle.stars).toEqual({ earned: 4, total: 6 });
  });
});

describe('pupils', () => {
  it('keeps each pupil\'s runs apart, and gives runs from before pupils to the first one added', async () => {
    const library = new Library(new MemoryStore(), BUILT_INS);
    await library.ensureBuiltIns();
    await library.record('builtin-twinkle', report(70, [[0, 70]]), run);
    const tom = await library.addPupil('  Tom ');
    expect(tom.name).toBe('Tom');
    library.pupil = (await library.prefs()).pupil;
    expect(library.pupil).toBe(tom.id);
    expect(await library.sessions('builtin-twinkle')).toHaveLength(1);

    const sam = await library.addPupil('Sam');
    await library.choosePupil(sam.id);
    expect(await library.sessions('builtin-twinkle')).toHaveLength(0);
    await library.record('builtin-twinkle', report(90, [[0, 90]]), run);
    expect((await library.sessions('builtin-twinkle')).map((s) => s.overall)).toEqual([90]);
    expect((await library.list()).find((p) => p.piece.id === 'builtin-twinkle')?.best).toBe(90);

    await library.choosePupil(tom.id);
    expect((await library.sessions('builtin-twinkle')).map((s) => s.overall)).toEqual([70]);

    await library.removePupil(tom.id);
    expect(library.pupil).toBe(sam.id);
    expect((await library.prefs()).pupils.map((p) => p.name)).toEqual(['Sam']);
    expect((await library.sessions('builtin-twinkle')).map((s) => s.overall)).toEqual([90]);
  });

  it('refuses an empty name', async () => {
    await expect(new Library(new MemoryStore()).addPupil('   ')).rejects.toThrow();
  });
});

describe('readPieceBytes', () => {
  const xml = piece('twinkle.musicxml');
  it('keeps MusicXML as text', () => {
    expect(readPieceBytes('twinkle.musicxml', new TextEncoder().encode(xml))).toEqual({ fileName: 'twinkle.musicxml', data: xml });
  });
  it('spots compressed MusicXML (a zip) named .musicxml and renames it .mxl', () => {
    const zip = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]);
    expect(readPieceBytes('canon.musicxml', zip)).toEqual({ fileName: 'canon.mxl', data: zip });
    expect(readPieceBytes('canon.mxl', zip).fileName).toBe('canon.mxl');
  });
  it('spots MIDI by its header', () => {
    const midi = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6]);
    expect(readPieceBytes('song.xml', midi)).toEqual({ fileName: 'song.mid', data: midi });
  });
  it('reads plain MusicXML named .mxl as text', () => {
    expect(readPieceBytes('twinkle.mxl', new TextEncoder().encode(xml)).fileName).toBe('twinkle.musicxml');
  });
});
