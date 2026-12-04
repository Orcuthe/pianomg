import { describe, expect, it } from 'vitest';
import { NOTE_SETS, StatsBook, TargetSession, notes, seededRandom, simulateTargets, type TargetEvents } from '../src/index.js';

function siege(over: Partial<ConstructorParameters<typeof TargetSession>[0]> = {}) {
  const s = new TargetSession({ pool: NOTE_SETS.landmarksAndNeighbours(), count: 6, concurrent: 2, random: seededRandom(1), clock: () => 0, ...over });
  const events: Array<[keyof TargetEvents, unknown]> = [];
  for (const name of ['spawn', 'hit', 'wrong', 'breach', 'fizzle', 'finished'] as const) s.on(name, (v) => events.push([name, v]));
  return { s, events, count: (n: keyof TargetEvents) => events.filter(([e]) => e === n).length };
}

describe('several notes at once', () => {
  it('keeps up to the limit live, never two with the same note, and spaces them out', () => {
    const { s } = siege({ concurrent: 3, travel: { start: 10, min: 10, max: 10, factor: 1 }, spacing: 1 });
    s.start(0);
    expect(s.live).toHaveLength(1);
    s.tick(0.5);
    expect(s.live).toHaveLength(1);
    s.tick(1.1);
    s.tick(2.2);
    s.tick(3.3);
    expect(s.live).toHaveLength(3);
    expect(new Set(s.live.map((t) => t.note.pitch.midi)).size).toBe(3);
    expect(s.progress(s.live[0]!, 5)).toBeCloseTo(0.5);
  });

  it('hits whichever live target the key matches, in any order', () => {
    const { s, events } = siege({ concurrent: 2, spacing: 0 });
    s.start(0);
    s.tick(0.1);
    const [a, b] = s.live;
    s.heard({ midi: b!.note.pitch.midi, time: 1 });
    expect(s.live.map((t) => t.id)).toEqual([a!.id].concat(s.live.slice(1).map((t) => t.id)));
    const hit = events.find(([e]) => e === 'hit')![1] as TargetEvents['hit'];
    expect(hit).toMatchObject({ defeated: true });
    expect(hit.target.id).toBe(b!.id);
    expect(s.defeated).toBe(1);
  });

  it('lets a tough target recover after a hit: standing still, not hittable, its new note shown afterwards', () => {
    const { s, events } = siege({ concurrent: 1, toughness: () => 2, pushBack: 0, recover: 2, travel: { start: 10, min: 10, max: 10, factor: 1 } });
    s.start(0);
    const t = s.live[0]!;
    s.heard({ midi: t.note.pitch.midi, time: 4 });
    expect(t.hitsLeft).toBe(1);
    // Stood still at 40% of the road while it recovers, then walks on from there.
    expect(s.progress(t, 4.5)).toBeCloseTo(0.4);
    expect(s.progress(t, 5.9)).toBeCloseTo(0.4);
    expect(s.progress(t, 7)).toBeCloseTo(0.5);
    // Its new note can't be played before it's lifted…
    s.heard({ midi: t.note.pitch.midi, time: 5 });
    expect(t.hitsLeft).toBe(1);
    // …and its reading time counts from then.
    s.heard({ midi: t.note.pitch.midi, time: 7 });
    const hits = events.filter(([e]) => e === 'hit').map(([, v]) => v as TargetEvents['hit']);
    expect(hits).toHaveLength(2);
    expect(hits[1]!.reaction).toBeCloseTo(1);
    expect(hits[1]!.defeated).toBe(true);
  });

  it('keeps a tough target’s next note near the last, on the same stave, when asked', async () => {
    const { staffPosition } = await import('../src/index.js');
    for (let seed = 1; seed <= 30; seed++) {
      const { s } = siege({ pool: NOTE_SETS.grandStaff(), concurrent: 1, toughness: () => 3, nextNear: 3, random: seededRandom(seed), travel: { start: 10, min: 10, max: 10, factor: 1 } });
      s.start(0);
      const t = s.live[0]!;
      for (let hit = 0; hit < 2; hit++) {
        const before = t.note;
        s.heard({ midi: before.pitch.midi, time: 1 + hit });
        expect(t.note.clef).toBe(before.clef);
        const steps = Math.abs(staffPosition(t.note.pitch) - staffPosition(before.pitch));
        expect(steps).toBeGreaterThan(0);
        expect(steps).toBeLessThanOrEqual(3);
      }
    }
  });

  it('sends each target in from the side its note asks for', () => {
    const { s } = siege({ pool: NOTE_SETS.grandStaff(), count: 30, concurrent: 3, spacing: 0, side: (n) => (n.clef === 'treble' ? 'right' : 'left') });
    s.start(0);
    const seen: Array<[string, string]> = [];
    for (let t = 0; t < 40 && !s.finished; t += 0.5) {
      s.tick(t);
      for (const target of s.live) {
        seen.push([target.note.clef, target.side]);
        s.heard({ midi: target.note.pitch.midi, time: t });
      }
    }
    expect(seen.length).toBeGreaterThan(10);
    for (const [clef, side] of seen) expect(side).toBe(clef === 'treble' ? 'right' : 'left');
  });

  it('makes a tough target need a different note for each hit, and pushes it back', () => {
    const { s, events } = siege({ concurrent: 1, toughness: () => 3, travel: { start: 10, min: 10, max: 10, factor: 1 } });
    s.start(0);
    const target = s.live[0]!;
    const first = target.note;
    const deadline = target.deadline;
    s.heard({ midi: first.pitch.midi, time: 2 });
    expect(target.hitsLeft).toBe(2);
    expect(target.note.pitch.midi).not.toBe(first.pitch.midi);
    expect(target.deadline).toBeGreaterThan(deadline);
    s.heard({ midi: target.note.pitch.midi, time: 3 });
    s.heard({ midi: target.note.pitch.midi, time: 4 });
    expect(events.filter(([e]) => e === 'hit').map(([, v]) => (v as TargetEvents['hit']).defeated)).toEqual([false, false, true]);
    expect(s.results).toHaveLength(3);
  });

  it('counts a wrong key against the nearest live note, and fizzles on mashing', () => {
    const { s, events, count } = siege({ pool: notes('C4', 'G4'), concurrent: 1, judge: { fizzle: { wrong: 2, within: 1, cooldown: 1 } } });
    s.start(0);
    const target = s.live[0]!;
    s.heard({ midi: target.note.pitch.midi + 2, time: 1 });
    const wrong = events.find(([e]) => e === 'wrong')![1] as TargetEvents['wrong'];
    expect(wrong.target?.id).toBe(target.id);
    expect(wrong.steps).toBe(1);
    s.heard({ midi: target.note.pitch.midi + 2, time: 1.4 });
    expect(count('fizzle')).toBe(1);
    s.heard({ midi: target.note.pitch.midi, time: 1.8 }); // cooling down: ignored
    expect(s.defeated).toBe(0);
    s.heard({ midi: target.note.pitch.midi, time: 2.6 });
    expect(s.results[0]).toMatchObject({ outcome: 'recovered' });
    expect(s.stats.get(target.note.key)?.confusions).toBeTruthy();
  });

  it('records an arrival as a breach, and ends when the lives run out', () => {
    const { s, events } = siege({ concurrent: 1, lives: 2, count: 10, travel: { start: 4, min: 4, max: 4, factor: 1 } });
    s.start(0);
    for (let t = 0; t <= 20 && !s.finished; t += 0.25) s.tick(t);
    expect(s.breaches).toBe(2);
    expect(s.finished).toBe(true);
    const done = events.find(([e]) => e === 'finished')![1] as TargetEvents['finished'];
    expect(done).toMatchObject({ breaches: 2, held: false });
    expect(s.results.every((r) => r.outcome === 'timeout')).toBe(true);
  });

  it('finishes when every target is dealt with', () => {
    const { s, events } = siege({ count: 3, concurrent: 1 });
    s.start(0);
    for (let i = 0; i < 3; i++) s.heard({ midi: s.live[0]!.note.pitch.midi, time: 1 + i });
    expect(s.finished).toBe(true);
    expect(events.find(([e]) => e === 'finished')![1]).toMatchObject({ defeated: 3, breaches: 0, held: true, items: 3 });
  });

  it('sets the pace from the learner: quicker readers face quicker raiders, and a struggling one is not overrun', () => {
    const run = (reaction: number, accuracy = 0.95) => {
      const s = new TargetSession({ pool: NOTE_SETS.landmarksAndNeighbours(), count: 20, concurrent: 2, lives: 99, random: seededRandom(5), clock: () => 0 });
      simulateTargets(s, { accuracy, reaction }, { random: seededRandom(6) });
      return { travel: s.travelTime(), breaches: s.breaches, defeated: s.defeated };
    };
    const quick = run(0.9);
    const slow = run(2.2);
    expect(quick.travel).toBeLessThan(slow.travel);
    expect(quick.breaches).toBeLessThanOrEqual(2);
    // The slow reader still stops most raiders: the pace adapts rather than swamping them.
    expect(slow.defeated).toBeGreaterThan(slow.breaches * 2);
  });

  it('starts from the learner record when there is one', () => {
    const stats = new StatsBook();
    for (const n of NOTE_SETS.landmarks()) for (let i = 0; i < 3; i++) stats.record(n.key, { firstTry: true, correct: true, timedOut: false, reaction: 1, wrong: [] }, 0);
    const known = new TargetSession({ pool: NOTE_SETS.landmarks(), count: 5, stats });
    const fresh = new TargetSession({ pool: NOTE_SETS.landmarks(), count: 5 });
    expect(known.travelTime()).toBeLessThan(fresh.travelTime());
  });
});

describe('a convoy', () => {
  const convoy = (over: Partial<ConstructorParameters<typeof TargetSession>[0]> = {}) =>
    siege({ concurrent: 3, spacing: 3, side: () => 'left', convoy: { sides: ['left'], gap: 0.3 }, ...over });

  it('keeps every target on its side at the first one\'s speed', () => {
    const { s } = convoy({ toughness: () => 3, pushBack: 0, travel: { start: 10, min: 2, max: 12, factor: 1 } });
    s.start(0);
    // A quick answer would speed later targets up, but not in a convoy.
    s.heard({ midi: s.live[0]!.note.pitch.midi, time: 0.5 });
    s.tick(1);
    s.tick(4);
    s.tick(7.5);
    expect(s.live.length).toBeGreaterThan(1);
    for (const t of s.live) expect(t.travel).toBe(10);
  });

  it('knocks the one behind back too, keeping the gap, and holds it while the front recovers', () => {
    const { s } = convoy({ toughness: () => 2, pushBack: 0.3, recover: 2, travel: { start: 10, min: 10, max: 10, factor: 1 } });
    s.start(0);
    s.tick(3);
    const [front, back] = s.live;
    expect(s.progress(front!, 4)).toBeCloseTo(0.4);
    expect(s.progress(back!, 4)).toBeCloseTo(0.1);
    s.heard({ midi: front!.note.pitch.midi, time: 4 });
    // Front knocked back to 10%; the one behind, which was at 10%, goes back to the start.
    expect(s.progress(front!, 5)).toBeCloseTo(0.1);
    expect(s.progress(back!, 5)).toBeCloseTo(0);
    // Both wait while the front recovers, then set off together, still apart.
    expect(s.progress(back!, 5.9)).toBeCloseTo(0);
    expect(s.progress(front!, 8) - s.progress(back!, 8)).toBeCloseTo(0.1);
    // The one held up can still be hit while it waits.
    s.heard({ midi: back!.note.pitch.midi, time: 5 });
    expect(s.live.find((t) => t.id === back!.id)?.hitsLeft ?? 0).toBe(1);
  });

  it('only sends another along a side when there is room at its start', () => {
    const { s } = convoy({ count: 12, lives: 99, concurrent: 4, spacing: 0.1, side: (n) => (n.clef === 'treble' ? 'right' : 'left'), travel: { start: 10, min: 10, max: 10, factor: 1 } });
    s.start(0);
    for (let t = 0; t < 60; t += 0.1) {
      s.tick(t);
      const left = s.live.filter((x) => x.side === 'left').map((x) => s.progress(x, t)).sort((a, b) => b - a);
      for (let i = 1; i < left.length; i++) expect(left[i - 1]! - left[i]!).toBeGreaterThanOrEqual(0.3 - 1e-9);
    }
    expect(s.results.length).toBe(12);
  });

});

describe('potions in battle', () => {
  it('mends a breach, so the wall stands one more', () => {
    const { s } = siege({ lives: 2, count: 6, concurrent: 1, travel: { start: 2, min: 2, max: 2, factor: 1 } });
    let finished = false;
    s.on('finished', () => (finished = true));
    s.start(0);
    expect(s.mend()).toBe(false);
    s.tick(2.1);
    expect(s.breaches).toBe(1);
    expect(s.mend()).toBe(true);
    s.tick(4.2);
    expect(finished).toBe(false);
    s.tick(6.3);
    expect(finished).toBe(true);
  });

  it('holds every target still for a while, and they can still be hit', () => {
    const { s } = siege({ count: 4, concurrent: 2, spacing: 1, toughness: () => 1, travel: { start: 10, min: 10, max: 10, factor: 1 } });
    s.start(0);
    s.tick(2);
    const first = s.live[0]!;
    const at = s.progress(first, 2);
    s.holdAll(3, 2);
    expect(s.progress(first, 4.9)).toBeCloseTo(at);
    expect(s.progress(first, 6)).toBeCloseTo(at + 0.1);
    s.heard({ midi: first.note.pitch.midi, time: 3 });
    expect(s.live.includes(first)).toBe(false);
  });
});
