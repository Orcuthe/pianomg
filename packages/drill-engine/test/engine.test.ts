import { describe, expect, it } from 'vitest';
import {
  DRILL_STYLES,
  DrillSession,
  ItemGenerator,
  NOTE_SETS,
  StatsBook,
  distance,
  inKey,
  keyAlter,
  majorKeyName,
  naturalsBetween,
  notes,
  poolInKey,
  vexKeySpec,
  parseDeck,
  parseNote,
  seededRandom,
  serialiseDeck,
  simulate,
  spellPlayed,
  type DrillEvents,
  type DrillSettings,
} from '../src/index.js';

function session(settings: Partial<DrillSettings> & Pick<DrillSettings, 'pool'>) {
  const s = new DrillSession({ random: seededRandom(1), clock: () => 0, ...settings });
  const events: Array<[keyof DrillEvents, unknown]> = [];
  for (const name of ['prompt', 'hit', 'wrong', 'fizzle', 'ignored', 'itemDone', 'finished'] as const) {
    s.on(name, (v) => events.push([name, v]));
  }
  return { s, events, names: () => events.map(([n]) => n) };
}

const asked = (s: DrillSession) => s.asking!.item.notes[s.asking!.noteIndex]!;

describe('notes', () => {
  it('reads note names with staves and accidentals', () => {
    expect(parseNote('G4').key).toBe('treble:G4');
    expect(parseNote('B3').key).toBe('bass:B3');
    expect(parseNote('bass:C4').key).toBe('bass:C4');
    expect(parseNote('F#3').pitch.midi).toBe(54);
    expect(parseNote('Bb2').pitch.name).toBe('Bb2');
    expect(() => parseNote('H2')).toThrow(/isn't a note name/);
  });

  it('measures wrong keys in lines and spaces', () => {
    const g4 = parseNote('G4').pitch;
    expect(distance(g4, 64)).toEqual({ semitones: -3, steps: -2, wrongOctave: false }); // E4: a third low
    expect(distance(g4, 65).steps).toBe(-1); // F4
    expect(distance(g4, 66)).toMatchObject({ steps: 0, semitones: -1 }); // Gb4: right space, wrong flat
    expect(distance(g4, 55)).toMatchObject({ semitones: -12, steps: -7, wrongOctave: true });
  });

  it('has ready-made note sets, keeping middle C apart on each stave', () => {
    expect(NOTE_SETS.landmarks().map((n) => n.key)).toEqual(['bass:F3', 'bass:C4', 'treble:C4', 'treble:G4']);
    expect(NOTE_SETS.treble()).toHaveLength(13); // C4 to A5
    expect(NOTE_SETS.bass()[0]!.key).toBe('bass:F2');
    expect(NOTE_SETS.middle().filter((n) => n.pitch.midi === 60)).toHaveLength(2);
  });
});

describe('choosing what to ask', () => {
  it('goes through every note before repeating, never the same twice running', () => {
    const pool = NOTE_SETS.landmarksAndNeighbours();
    const gen = new ItemGenerator({ pool, random: seededRandom(3) });
    const keys = Array.from({ length: 50 }, () => gen.next().notes[0]!.key);
    expect(new Set(keys.slice(0, pool.length)).size).toBe(pool.length);
    for (let i = 1; i < keys.length; i++) expect(keys[i]).not.toBe(keys[i - 1]);
  });

  it('starts patterns anywhere they fit, and keeps them on the stave', () => {
    const gen = new ItemGenerator({
      pool: NOTE_SETS.treble(),
      shapes: [{ shape: { kind: 'pattern', steps: [2, 2] } }],
      random: seededRandom(4),
    });
    const roots = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const item = gen.next();
      expect(item.shape).toBe('pattern');
      const [a, b, c] = item.notes.map((n) => n.pitch.name);
      roots.add(a!);
      expect(item.notes.every((n) => n.pitch.midi >= 60 && n.pitch.midi <= 81)).toBe(true);
      expect([a, b, c]).toHaveLength(3);
    }
    expect(roots.size).toBeGreaterThan(5);
  });

  it('builds octave items from the same letter', () => {
    const gen = new ItemGenerator({ pool: NOTE_SETS.grandStaff(), shapes: [{ shape: { kind: 'octaves', length: 3 } }], random: seededRandom(5) });
    const item = gen.next();
    expect(new Set(item.notes.map((n) => n.pitch.step)).size).toBe(1);
    expect(item.notes[0]!.pitch.midi).not.toBe(item.notes[1]!.pitch.midi);
  });

  it('favours weak notes when asked to', () => {
    const pool = NOTE_SETS.landmarksAndNeighbours();
    const stats = new StatsBook();
    for (const n of pool) for (let i = 0; i < 5; i++) stats.record(n.key, { firstTry: true, correct: true, timedOut: false, reaction: 0.8, wrong: [] }, 0);
    for (let i = 0; i < 5; i++) stats.record('bass:G3', { firstTry: false, correct: true, timedOut: false, reaction: 2.5, wrong: ['A3'] }, 0);
    const gen = new ItemGenerator({ pool, selection: 'weakest', focus: 3, stats, random: seededRandom(6), now: () => 0 });
    const counts = new Map<string, number>();
    for (let i = 0; i < 60; i++) {
      const k = gen.next().notes[0]!.key;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    expect(counts.size).toBeLessThanOrEqual(3);
    expect(counts.get('bass:G3')).toBeGreaterThan(15);
  });
});

describe('judging', () => {
  it('scores a right key first time as clean, with its reaction time', () => {
    const { s, events } = session({ pool: notes('G4'), end: { items: 1 } });
    s.start(10);
    s.heard({ midi: 67, time: 11.2 });
    const done = events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone'];
    expect(done.outcome).toBe('clean');
    expect(done.notes[0]!.reaction).toBeCloseTo(1.2);
    s.next(12);
    expect(s.state).toBe('finished');
    expect(s.summary(12).firstTryRate).toBe(1);
  });

  it('lets the learner find the note after a wrong key, but scores only the first try', () => {
    const { s, events } = session({ pool: notes('G4') });
    s.start(0);
    s.heard({ midi: 64, time: 1 });
    const wrong = events.find(([n]) => n === 'wrong')![1] as DrillEvents['wrong'];
    expect(wrong).toMatchObject({ played: 'E4', steps: -2, retriesLeft: Infinity });
    expect(s.state).toBe('asking');
    s.heard({ midi: 67, time: 2 });
    const done = events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone'];
    expect(done.outcome).toBe('recovered');
    expect(s.stats.get('treble:G4')).toMatchObject({ seen: 1, firstTry: 0, correct: 1, confusions: { E4: 1 } });
  });

  it('shows the answer after the allowed retries', () => {
    const { s, events } = session({ pool: notes('G4'), judge: { retries: 1 } });
    s.start(0);
    s.heard({ midi: 64, time: 1 });
    s.heard({ midi: 65, time: 2 });
    expect((events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone']).outcome).toBe('missed');
  });

  it('enforces the octave by default, and can be lenient', () => {
    const strict = session({ pool: notes('G4') });
    strict.s.start(0);
    strict.s.heard({ midi: 55, time: 1 });
    expect(strict.names()).toContain('wrong');

    const lenient = session({ pool: notes('G4'), judge: { octave: 'lenient' } });
    lenient.s.start(0);
    lenient.s.heard({ midi: 55, time: 1 });
    const done = lenient.events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone'];
    expect(done.outcome).toBe('clean');
    expect(done.notes[0]!.octaveSlip).toBe(true);
  });

  it('forgives octave slips from a microphone only, unless told to be strict', () => {
    for (const asked of ['bass:A2', 'treble:C4', 'treble:G4']) {
      const note = parseNote(asked).pitch.midi;
      const fromMic = session({ pool: notes(asked) });
      fromMic.s.start(0);
      fromMic.s.heard({ midi: note + 12, time: 1, source: 'mic' });
      expect(fromMic.names()).toContain('itemDone');

      const fromMidi = session({ pool: notes(asked) });
      fromMidi.s.start(0);
      fromMidi.s.heard({ midi: note + 12, time: 1, source: 'midi' });
      expect(fromMidi.names()).not.toContain('itemDone');
    }
    const strict = session({ pool: notes('G4'), judge: { micOctave: 'strict' } });
    strict.s.start(0);
    strict.s.heard({ midi: 55, time: 1, source: 'mic' });
    expect(strict.names()).not.toContain('itemDone');
    expect(DRILL_STYLES.octaves.judge.micOctave).toBe('strict');
  });

  it('ignores unsure, early and released notes', () => {
    const { s, events } = session({ pool: notes('G4') });
    s.start(5);
    s.heard({ midi: 67, time: 6, confidence: 0.2 });
    s.heard({ midi: 67, time: 4 });
    s.heard({ midi: 67, time: 6, type: 'off' });
    const reasons = events.filter(([n]) => n === 'ignored').map(([, v]) => (v as DrillEvents['ignored']).reason);
    expect(reasons).toEqual(['unsure', 'before-prompt', 'note-off']);
    expect(s.state).toBe('asking');
  });

  it('runs out of time, and keeps the cooldown from eating the clock', () => {
    const { s, events } = session({ pool: notes('G4'), timing: { mode: 'limit', seconds: 3 } });
    s.start(0);
    expect(s.timeLeft(1)).toBe(2);
    s.tick(2.9);
    expect(s.state).toBe('asking');
    s.tick(3.1);
    expect((events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone']).outcome).toBe('timeout');
    expect(s.stats.get('treble:G4')).toMatchObject({ timeouts: 1, firstTry: 0 });
  });

  it('fizzles when keys are mashed', () => {
    const { s, names } = session({ pool: notes('G4'), judge: { fizzle: { wrong: 2, within: 1, cooldown: 1 } } });
    s.start(0);
    s.heard({ midi: 60, time: 1 });
    s.heard({ midi: 62, time: 1.3 });
    s.heard({ midi: 67, time: 1.8 }); // during cooldown: ignored
    expect(names()).toContain('fizzle');
    expect(s.state).toBe('asking');
    s.heard({ midi: 67, time: 2.4 });
    expect(s.state).toBe('between');
    expect(s.summary(3).fizzles).toBe(1);
  });

  it('judges patterns note by note, timing each from the one before', () => {
    const { s, events } = session({ pool: notes('C4', 'D4', 'E4', 'F4', 'G4'), shapes: [{ shape: { kind: 'pattern', steps: [1, 1] } }] });
    s.start(0);
    const item = s.asking!.item;
    expect(item.notes).toHaveLength(3);
    item.notes.forEach((n, i) => s.heard({ midi: n.pitch.midi, time: 1 + i * 0.5 }));
    const done = events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone'];
    expect(done.outcome).toBe('clean');
    expect(done.notes.map((n) => n.reaction)).toEqual([1, 0.5, 0.5]);
  });

  it('plays runs to a steady beat when asked: early notes don\'t pull the next forward, late ones are passed over', () => {
    const { s, events } = session({
      pool: notes('C4', 'D4', 'E4', 'F4', 'G4', 'A4'),
      shapes: [{ shape: { kind: 'pattern', steps: [1, 1, 1] } }],
      timing: { mode: 'limit', seconds: 1 },
      beat: true,
    });
    const lapses: number[] = [];
    s.on('lapse', ({ noteIndex }) => lapses.push(noteIndex));
    s.start(0);
    const item = s.asking!.item;
    // Beats fall due at 1, 2, 3 and 4. The first two are played early, quickly in turn.
    s.heard({ midi: item.notes[0]!.pitch.midi, time: 0.6 });
    s.heard({ midi: item.notes[1]!.pitch.midi, time: 0.9 });
    // Still time for the third until its beat at 3...
    s.tick(2.9);
    expect(lapses).toEqual([]);
    // ...but it's missed, so it is passed over and the fourth is due at 4.
    s.tick(3.05);
    expect(lapses).toEqual([2]);
    expect(s.asking!.noteIndex).toBe(3);
    s.heard({ midi: item.notes[3]!.pitch.midi, time: 3.5 });
    const done = events.find(([n]) => n === 'itemDone')![1] as DrillEvents['itemDone'];
    expect(done.outcome).toBe('recovered');
    expect(done.notes.map((n) => n.timedOut)).toEqual([false, false, true, false]);
    expect(done.notes[1]!.reaction).toBeCloseTo(0.3);
  });

  it('needs a chord’s notes together', () => {
    const pool = notes('C4', 'D4', 'E4', 'F4', 'G4');
    const shapes = [{ shape: { kind: 'chord' as const, steps: [2, 2] } }];
    const together = session({ pool, shapes });
    together.s.start(0);
    const chord = together.s.asking!.item.notes;
    chord.forEach((n, i) => together.s.heard({ midi: n.pitch.midi, time: 1 + i * 0.03 }));
    expect(together.s.state).toBe('between');

    const apart = session({ pool, shapes });
    apart.s.start(0);
    apart.s.asking!.item.notes.forEach((n, i) => apart.s.heard({ midi: n.pitch.midi, time: 1 + i * 0.5 }));
    expect(apart.s.state).toBe('asking');
  });

  it('ends after a number of mistakes', () => {
    const { s } = session({ pool: notes('G4', 'A4'), end: { mistakes: 2 } });
    s.start(0);
    s.heard({ midi: 50, time: 1 });
    s.heard({ midi: 50, time: 2 });
    s.heard({ midi: asked(s).pitch.midi, time: 3 });
    s.next(4);
    expect(s.state).toBe('finished');
  });
});

describe('time pressure', () => {
  it('waits until notes are known before suggesting a clock', () => {
    const pool = NOTE_SETS.landmarks();
    const stats = new StatsBook();
    expect(stats.readiness(pool).readyForTiming).toBe(false);
    simulate(new DrillSession({ ...DRILL_STYLES.accuracy, pool, stats, random: seededRandom(7), end: { items: 40 } }), { accuracy: 0.97, reaction: 1.5 }, { random: seededRandom(8) });
    expect(stats.readiness(pool).readyForTiming).toBe(true);
    const shaky = new StatsBook();
    simulate(new DrillSession({ ...DRILL_STYLES.accuracy, pool, stats: shaky, random: seededRandom(7), end: { items: 40 } }), { accuracy: 0.7, reaction: 1.5 }, { random: seededRandom(8) });
    expect(shaky.readiness(pool).readyForTiming).toBe(false);
    const accurateButSlow = new StatsBook();
    simulate(new DrillSession({ ...DRILL_STYLES.accuracy, pool, stats: accurateButSlow, random: seededRandom(7), end: { items: 40 } }), { accuracy: 0.97, reaction: 3.5 }, { random: seededRandom(8) });
    expect(accurateButSlow.readiness(pool).readyForTiming).toBe(false);
  });

  it('sets an adaptive limit the learner mostly beats, tightening as they speed up', () => {
    const pool = NOTE_SETS.landmarksAndNeighbours();
    const run = (reaction: number) => {
      const s = new DrillSession({ ...DRILL_STYLES.speed, pool, random: seededRandom(9), end: { items: 60 } });
      const summary = simulate(s, { accuracy: 0.95, reaction }, { random: seededRandom(10) });
      const lastLimit = s.results[s.results.length - 1]!.limit!;
      return { summary, lastLimit };
    };
    const slower = run(1.8);
    const quicker = run(1.1);
    expect(quicker.lastLimit).toBeLessThan(slower.lastLimit);
    expect(slower.lastLimit).toBeLessThanOrEqual(3);
    expect(quicker.lastLimit).toBeGreaterThanOrEqual(1);
    // Most notes beat the clock: it stretches, it doesn't swamp.
    expect(slower.summary.timeouts / slower.summary.items).toBeLessThan(0.3);
    expect(slower.summary.timeouts).toBeGreaterThan(0);
  });
});

describe('records and summaries', () => {
  it('names the fastest note, confusions and how far off mistakes were', () => {
    const { s } = session({ pool: notes('G4') });
    s.start(0);
    s.heard({ midi: 64, time: 1 }); // E4 for G4: two steps
    s.heard({ midi: 67, time: 2 });
    s.next(3);
    s.heard({ midi: 67, time: 3.6 });
    const summary = s.summary(4);
    expect(summary.fastest!.reaction).toBeCloseTo(0.6);
    expect(summary.confusions[0]).toMatchObject({ played: 'E4', count: 1 });
    expect(summary.wrongDistances).toEqual({ 2: 1 });
    expect(summary.reviewQueue.map((n) => n.key)).toEqual(['treble:G4']);
    expect(summary.firstTryRate).toBe(0.5);
  });

  it('sends a weak note round more often over a session', () => {
    const pool = NOTE_SETS.landmarksAndNeighbours();
    const stats = new StatsBook();
    const pupil = { accuracy: (n: { key: string }) => (n.key === 'treble:A4' ? 0.4 : 0.97), reaction: 1.2 };
    simulate(new DrillSession({ ...DRILL_STYLES.accuracy, pool, stats, random: seededRandom(11), end: { items: 40 } }), pupil, { random: seededRandom(12) });
    const review = new DrillSession({ ...DRILL_STYLES.review, pool, stats, random: seededRandom(13) });
    simulate(review, pupil, { random: seededRandom(14) });
    const a4 = review.results.filter((r) => r.item.notes[0]!.key === 'treble:A4').length;
    expect(a4).toBeGreaterThanOrEqual(3);
    expect(stats.weakest(pool, 1)[0]!.key).toBe('treble:A4');
  });

  it('saves and restores a learner’s record', () => {
    const stats = new StatsBook();
    stats.record('treble:G4', { firstTry: false, correct: true, timedOut: false, reaction: 1.4, wrong: ['E4'] }, 5);
    const copy = StatsBook.fromJSON(JSON.parse(JSON.stringify(stats)));
    expect(copy.get('treble:G4')).toEqual(stats.get('treble:G4'));
    expect(StatsBook.fromJSON('nonsense').all()).toEqual([]);
  });
});

describe('lesson decks', () => {
  it('reads JSON decks and plain lists, and writes them back', () => {
    const deck = parseDeck('{"format":"pianomg-lesson-deck","version":1,"name":"This week","notes":["bass:G2","A2","B2"]}');
    expect(deck.name).toBe('This week');
    expect(deck.notes.map((n) => n.key)).toEqual(['bass:G2', 'bass:A2', 'bass:B2']);
    expect(parseDeck(serialiseDeck(deck))).toEqual(deck);
    expect(parseDeck('G2, A2 B2 G2').notes).toHaveLength(3);
  });

  it('explains bad decks in plain words', () => {
    expect(() => parseDeck('{"format":"something-else"}')).toThrow(/isn't a PianOMG lesson deck/);
    expect(() => parseDeck('G2 X9')).toThrow(/"X9" isn't a note name/);
    expect(() => parseDeck('')).toThrow(/at least one note/);
  });
});

describe('spellPlayed', () => {
  it('spells a black key near the asked note', () => {
    expect(spellPlayed(parseNote('Bb4').pitch, 70).name).toBe('Bb4');
    expect(spellPlayed(parseNote('F#4').pitch, 70).name).toBe('A#4');
    expect(spellPlayed(parseNote('C5').pitch, 70).name).toBe('A#4');
    expect(spellPlayed(parseNote('C5').pitch, 70, true).name).toBe('Bb4');
    expect(spellPlayed(parseNote('C5').pitch, 69, true).name).toBe('A4');
  });
});

describe('crossing the staves', () => {
  it('asks notes on alternate staves', () => {
    const g = new ItemGenerator({ pool: NOTE_SETS.middle(), shapes: [{ shape: { kind: 'crossing', length: 4 } }], random: seededRandom(3) });
    for (let i = 0; i < 20; i++) {
      const item = g.next();
      expect(item.shape).toBe('crossing');
      expect(item.notes).toHaveLength(4);
      for (let k = 1; k < 4; k++) expect(item.notes[k]!.clef).not.toBe(item.notes[k - 1]!.clef);
    }
  });
});

describe('key signatures', () => {
  it('puts the key\'s sharps and flats on the letters, in order', () => {
    expect(keyAlter(1, 'F')).toBe(1);
    expect(keyAlter(1, 'C')).toBe(0);
    expect(keyAlter(2, 'C')).toBe(1);
    expect(keyAlter(-1, 'B')).toBe(-1);
    expect(keyAlter(-2, 'E')).toBe(-1);
    expect(keyAlter(-1, 'E')).toBe(0);
    expect(majorKeyName(1)).toBe('G major');
    expect(majorKeyName(-2)).toBe('B♭ major');
    expect(vexKeySpec(-3)).toBe('Eb');
  });

  it('reads a plain letter in the key, and leaves written accidentals alone', () => {
    expect(inKey(parseNote('F4'), 1).pitch.name).toBe('F#4');
    expect(inKey(parseNote('F4'), 1).pitch.midi).toBe(66);
    expect(inKey(parseNote('B3'), -1).pitch.name).toBe('Bb3');
    expect(inKey(parseNote('G4'), 1).pitch.name).toBe('G4');
    expect(inKey(parseNote('Bb4'), 1).pitch.name).toBe('Bb4');
    // A set of notes in a key has no repeats.
    expect(poolInKey(notes('F4', 'F#4', 'G4'), 1).map((n) => n.pitch.name)).toEqual(['F#4', 'G4']);
  });

  it('asks every note of a drill as read in the key, runs and chords included', () => {
    const gen = new ItemGenerator({
      pool: naturalsBetween('C4', 'C5', 'treble'),
      key: 2,
      shapes: [{ shape: { kind: 'pattern', steps: [1, 1, 1] } }, { shape: { kind: 'chord', steps: [2, 2] } }, { shape: { kind: 'single' } }],
      random: seededRandom(4),
    });
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) for (const n of gen.next().notes) seen.add(n.pitch.name);
    // D major: every F and C is sharp; no plain F or C is ever asked.
    expect([...seen].some((n) => n.startsWith('F#') || n.startsWith('C#'))).toBe(true);
    expect([...seen].some((n) => /^[FC]\d/.test(n))).toBe(false);
  });
});

describe('wrong keys in a flat key', () => {
  it('are spelt as flats', async () => {
    const { nameOfPlayed, parseNote } = await import('../src/index.js');
    expect(nameOfPlayed(parseNote('C4').pitch, 70)).toBe('A#4');
    expect(nameOfPlayed(parseNote('C4').pitch, 70, true)).toBe('Bb4');
  });
});
