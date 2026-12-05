import { describe, expect, it } from 'vitest';
import { StatsBook, TargetSession, seededRandom, simulateTargets } from '@pianomg/drill-engine';
import {
  OGRES,
  ROADS,
  STICK_POWER,
  addPlayer,
  emptySave,
  hitsFor,
  nextWave,
  parseSave,
  recordDefence,
  finestTier,
  raiderMetal,
  METALS,
  siegeRewards,
  siegeTargets,
  wave,
  type Item,
  type OgreKind,
} from '../src/index.js';

const weapon = (power: number) => ({ power }) as Item;

describe('Defend the Village', () => {
  it('needs more hits from weaker weapons, never more than three', () => {
    expect(hitsFor('grunt', STICK_POWER)).toBe(2);
    expect(hitsFor('grunt', 4)).toBe(1);
    expect(hitsFor('brute', 3)).toBe(3);
    expect(hitsFor('brute', 5)).toBe(2);
    expect(hitsFor('chieftain', 1)).toBe(3);
    expect(hitsFor('chieftain', 14)).toBe(1);
  });

  it('builds waves that grow longer, busier and tougher', () => {
    expect(wave(1)).toMatchObject({ count: 8, concurrent: 1, walls: 3 });
    expect(wave(1).kinds.every((k) => k === 'grunt')).toBe(true);
    expect(wave(2).kinds.filter((k) => k === 'brute')).toHaveLength(2);
    expect(wave(3).kinds.at(-1)).toBe('chieftain');
    expect(wave(4).concurrent).toBe(3);
    expect(wave(30).count).toBe(20);
  });

  it('gives a stick-armed defender tougher fights than a well-armed one', () => {
    const stats = new StatsBook();
    const roads = ROADS[0]!;
    const stick = siegeTargets({ roads: roads.id, wave: 2 }, null, stats);
    const sword = siegeTargets({ roads: roads.id, wave: 2 }, weapon(11), stats);
    const hits = (s: typeof stick) => Array.from({ length: s.count }, (_, i) => s.toughness!(i)).reduce((a, b) => a + b, 0);
    expect(hits(stick)).toBeGreaterThan(hits(sword));
    expect(hits(sword)).toBe(stick.count);
    expect(stick.tag!(4)).toBe('brute');
  });

  it('plays a whole defence: a good reader holds the village', () => {
    const settings = siegeTargets({ roads: 'landmarks', wave: 2 }, weapon(5), new StatsBook());
    const s = new TargetSession({ ...settings, random: seededRandom(3), clock: () => 0 });
    const defeatedKinds: OgreKind[] = [];
    s.on('hit', (h) => h.defeated && defeatedKinds.push(h.target.tag as OgreKind));
    simulateTargets(s, { accuracy: 0.95, reaction: 1.2 }, { random: seededRandom(4) });
    expect(s.breaches).toBeLessThan(3);
    expect(defeatedKinds).toHaveLength(s.defeated);
    const rewards = siegeRewards(defeatedKinds, s.breaches, s.breaches < 3, seededRandom(9));
    expect(rewards.held).toBe(true);
    expect(rewards.gold).toBeGreaterThanOrEqual(defeatedKinds.reduce((sum, k) => sum + OGRES[k].gold, 0));
  });

  it('pays half for a fallen village, a bonus for no breaches, and scraps now and then', () => {
    const kinds: OgreKind[] = ['grunt', 'grunt', 'brute', 'chieftain'];
    const full = OGRES.grunt.gold * 2 + OGRES.brute.gold + OGRES.chieftain.gold;
    expect(siegeRewards(kinds, 0, true, seededRandom(1)).gold).toBe(full + 5);
    expect(siegeRewards(kinds, 1, true, seededRandom(1)).gold).toBe(full);
    expect(siegeRewards(kinds, 3, false, seededRandom(1)).gold).toBe(Math.floor(full / 2));
    expect(siegeRewards(['chieftain'], 0, true, seededRandom(1)).scraps).toBe(1);
  });
});

describe('metal from raiders', () => {
  it('carries finer metal on the far roads and in later waves, and the finest rarely', () => {
    expect(finestTier({ roads: 'landmarks', wave: 1 })).toBe(0);
    expect(finestTier({ roads: 'landmarks', wave: 3 })).toBe(1);
    expect(finestTier({ roads: 'grand', wave: 1 })).toBe(2);
    expect(finestTier({ roads: 'grand', wave: 9 })).toBe(4);
    const random = seededRandom(4);
    const tiers = Array.from({ length: 3000 }, () => METALS.findIndex((m) => m.id === raiderMetal({ roads: 'grand', wave: 9 }, random)));
    const share = (lo: number, hi: number) => tiers.filter((i) => i >= lo && i <= hi).length / tiers.length;
    expect(share(0, 1)).toBeGreaterThan(0.5); // Primitive: the commonest by far
    expect(share(11, 13)).toBeLessThan(0.03); // Mythic: about one in a hundred
    expect(share(11, 13)).toBeGreaterThan(0);
    expect(METALS.find((m) => m.id === raiderMetal({ roads: 'landmarks', wave: 1 }, random, true))!.tier).toBe('Primitive');
    expect(METALS.find((m) => m.id === raiderMetal({ roads: 'grand', wave: 9 }, random, true))!.tier).toBe('Mythic');
  });

  it('gives about half the raiders an ingot, every brute and chieftain', () => {
    const rewards = siegeRewards(['brute', 'chieftain'], 0, true, seededRandom(3), { roads: 'middle', wave: 5 });
    expect(Object.values(rewards.metals).reduce((a, b) => a + b, 0)).toBe(2);
    const many = siegeRewards(Array(400).fill('grunt'), 0, true, seededRandom(3));
    const n = Object.values(many.metals).reduce((a, b) => a + b, 0);
    expect(n).toBeGreaterThan(160);
    expect(n).toBeLessThan(240);
    expect(Object.keys(many.metals).every((id) => id === 'copper' || id === 'softiron')).toBe(true);
  });
});

describe('progress', () => {
  it('records gold, scraps and the highest wave held', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Woody', 1);
    expect(nextWave(p, 'landmarks')).toBe(1);
    recordDefence(p, { roads: 'landmarks', wave: 1 }, { held: true, defeated: 8, gold: 21, scraps: 2, metals: { copper: 2 } });
    recordDefence(p, { roads: 'landmarks', wave: 2 }, { held: false, defeated: 4, gold: 5, scraps: 3, metals: { bronze: 1 } });
    expect(p.gold).toBe(26);
    expect(nextWave(p, 'landmarks')).toBe(2);
    expect(p.scraps).toBe(5);
    expect(p.metals).toEqual({ copper: 6, bronze: 1 });
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(back.players[0]).toMatchObject({ gold: 26, scraps: 5, waves: { landmarks: 1 } });
  });

  it('reads saves from before the village had defences', () => {
    const old = { version: 1, players: [{ id: 'a', name: 'Ted', created: 1, stats: [], inventory: [], choices: {} }], current: 'a' };
    expect(parseSave(old).players[0]).toMatchObject({ gold: 0, scraps: 0, waves: {} });
    // Version 1 kept scraps by blueprint: they become one pile.
    expect(parseSave({ ...old, players: [{ ...old.players[0], gold: -4, scraps: { plate: 2, greatsword: 1, bad: 'x' } }] }).players[0]).toMatchObject({ gold: 0, scraps: 3 });
  });
});

describe('the village green', () => {
  it('starts gently: right hand only, around treble G, widening by wave', () => {
    const names = (w: number) => siegeTargets({ roads: 'green', wave: w }, null, new StatsBook()).pool.map((n) => n.key);
    const all = [1, 2, 3, 6].map((w) => siegeTargets({ roads: 'green', wave: w }, null, new StatsBook()).pool);
    expect(all.flat().every((n) => n.clef === 'treble')).toBe(true);
    expect(names(1)).toEqual(['treble:F4', 'treble:G4', 'treble:A4']);
    expect(names(2)).toHaveLength(5);
    expect(names(3)).toHaveLength(7);
    expect(ROADS[0]!.id).toBe('green');
    expect(finestTier({ roads: 'green', wave: 1 })).toBe(finestTier({ roads: 'landmarks', wave: 1 }));
  });
});
