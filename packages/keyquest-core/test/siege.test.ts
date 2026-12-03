import { describe, expect, it } from 'vitest';
import { StatsBook, TargetSession, seededRandom, simulateTargets } from '@pianomg/drill-engine';
import {
  OGRES,
  ROADS,
  SCRAPS_NEEDED,
  STICK_POWER,
  addPlayer,
  blueprintComplete,
  emptySave,
  hitsFor,
  nextWave,
  parseSave,
  recordDefence,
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
    const scraps = siegeRewards(['chieftain'], 0, true, seededRandom(1)).scraps;
    expect(Object.values(scraps).reduce((a, b) => a + b, 0)).toBe(1);
  });
});

describe('progress', () => {
  it('records gold, scraps and the highest wave held', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Woody', 1);
    expect(nextWave(p, 'landmarks')).toBe(1);
    recordDefence(p, { roads: 'landmarks', wave: 1 }, { held: true, defeated: 8, gold: 21, scraps: { plate: 2 } });
    recordDefence(p, { roads: 'landmarks', wave: 2 }, { held: false, defeated: 4, gold: 5, scraps: { plate: 3 } });
    expect(p.gold).toBe(26);
    expect(nextWave(p, 'landmarks')).toBe(2);
    expect(blueprintComplete(p.scraps, 'plate')).toBe(p.scraps.plate! >= SCRAPS_NEEDED);
    expect(p.scraps.plate).toBe(5);
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(back.players[0]).toMatchObject({ gold: 26, scraps: { plate: 5 }, waves: { landmarks: 1 } });
  });

  it('reads saves from before the village had defences', () => {
    const old = { version: 1, players: [{ id: 'a', name: 'Ted', created: 1, stats: [], inventory: [], choices: {} }], current: 'a' };
    expect(parseSave(old).players[0]).toMatchObject({ gold: 0, scraps: {}, waves: {} });
    expect(parseSave({ ...old, players: [{ ...old.players[0], gold: -4, scraps: { plate: 'x', nonsense: 3 } }] }).players[0]).toMatchObject({ gold: 0, scraps: {} });
  });
});
