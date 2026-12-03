import { describe, expect, it } from 'vitest';
import { DrillSession, StatsBook, seededRandom, simulate, type PupilModel } from '@pianomg/drill-engine';
import {
  BLUEPRINTS,
  METALS,
  addPlayer,
  bestGear,
  currentPlayer,
  edgeFor,
  emptySave,
  forgeDrill,
  forgeItem,
  heatAvailable,
  itemName,
  parseSave,
  qualityFor,
  scoreForging,
  type ForgeChoice,
} from '../src/index.js';

function forge(choice: ForgeChoice, pupil: PupilModel, stats = new StatsBook(), seed = 1) {
  const drill = new DrillSession({ ...forgeDrill(choice, stats), random: seededRandom(seed), clock: () => 0 });
  simulate(drill, pupil, { random: seededRandom(seed + 100) });
  return { drill, item: forgeItem(choice, drill.results, 1000), score: scoreForging(drill.results) };
}

const cold = (metal: ForgeChoice['metal'], blueprint: ForgeChoice['blueprint']): ForgeChoice => ({ metal, blueprint, hot: false, darkQuench: false });

describe('the Forge', () => {
  it('forges every available metal and blueprint, with the right number of strikes', () => {
    for (const m of METALS.filter((x) => x.notes)) {
      for (const b of BLUEPRINTS.filter((x) => x.shapes)) {
        const { drill } = forge(cold(m.id, b.id), { accuracy: 1, reaction: 1 });
        expect(drill.results).toHaveLength(b.strikes);
        const pool = new Set(m.notes!().map((n) => n.key));
        // Runs may pass through notes between the set's own, but stay on its stave and range.
        for (const r of drill.results) expect(pool.has(r.item.notes[0]!.key)).toBe(true);
        // Buckler and longsword ask runs, not single notes, even from the sparse iron set.
        if (b.id !== 'dagger') expect(drill.results.filter((r) => r.item.notes.length > 1).length).toBeGreaterThanOrEqual(b.strikes - 1);
      }
    }
  });

  it("won't forge what isn't in the game yet", () => {
    expect(() => forgeDrill(cold('obsidian', 'dagger'), new StatsBook())).toThrow(/can't be forged yet/);
    expect(() => forgeDrill(cold('iron', 'greatsword'), new StatsBook())).toThrow(/can't be forged yet/);
  });

  it('grades quality from first-try accuracy', () => {
    expect(qualityFor(1)).toBe('flawless');
    expect(qualityFor(0.96)).toBe('fine');
    expect(qualityFor(0.85)).toBe('tempered');
    expect(qualityFor(0.7)).toBe('crude');
    expect(qualityFor(0.4)).toBe('cracked');
    expect(forge(cold('iron', 'dagger'), { accuracy: 1, reaction: 1.5 }).item.quality).toBe('flawless');
    expect(forge(cold('iron', 'dagger'), { accuracy: 0.3, reaction: 1.5 }).item.quality).toBe('cracked');
  });

  it('gives an edge only for hot forging that is accurate, quick and rarely cooled', () => {
    const quick = { notes: 10, accuracy: 1, cracks: 0, cooled: 0, typicalReaction: 0.9 };
    expect(edgeFor(quick, true)).toBe('masterwork');
    expect(edgeFor({ ...quick, typicalReaction: 1.3 }, true)).toBe('razor-honed');
    expect(edgeFor({ ...quick, typicalReaction: 1.8 }, true)).toBe('balanced');
    expect(edgeFor(quick, false)).toBeNull();
    expect(edgeFor({ ...quick, accuracy: 0.8 }, true)).toBeNull();
    expect(edgeFor({ ...quick, cooled: 3 }, true)).toBeNull();
  });

  it('lets a cooled note cost the edge, not the quality', () => {
    const stats = new StatsBook();
    const hot: ForgeChoice = { metal: 'iron', blueprint: 'dagger', hot: true, darkQuench: false };
    // Always right, but often too slow for the clock.
    const { item, score } = forge(hot, { accuracy: 1, reaction: 2.8, spread: 0.4 }, stats, 3);
    expect(score.cooled).toBeGreaterThan(0);
    expect(score.cracks).toBe(0);
    expect(item.quality).toBe('flawless');
    expect(item.edge).toBeNull();
  });

  it('names and powers items', () => {
    expect(itemName({ blueprint: 'longsword', metal: 'silver', quality: 'fine', edge: 'razor-honed', darkQuench: true })).toBe(
      'Dark-quenched Razor-honed Fine Silver longsword',
    );
    const crude = forge(cold('iron', 'dagger'), { accuracy: 0.7, reaction: 1.5 }, new StatsBook(), 5).item;
    const flawless = forge(cold('silver', 'dagger'), { accuracy: 1, reaction: 1.5 }).item;
    expect(flawless.power).toBeGreaterThan(crude.power);
    expect(flawless.name).toBe('Flawless Silver dagger');
  });

  it('opens hot forging only once the metal is known', () => {
    const stats = new StatsBook();
    expect(heatAvailable(stats.readiness(METALS[0]!.notes!())).open).toBe(false);
    for (let i = 0; i < 6; i++) forge(cold('iron', 'dagger'), { accuracy: 0.99, reaction: 1.2 }, stats, 10 + i);
    expect(heatAvailable(stats.readiness(METALS[0]!.notes!()))).toMatchObject({ open: true });
    expect(heatAvailable(stats.readiness(METALS[1]!.notes!())).reason).toMatch(/every note/);
  });
});

describe('players', () => {
  it('adds players with tidy, different names and picks the new one', () => {
    const save = emptySave();
    addPlayer(save, '  Woody  ', 1);
    expect(currentPlayer(save)?.name).toBe('Woody');
    expect(() => addPlayer(save, 'woody')).toThrow(/already a player/);
    expect(() => addPlayer(save, '   ')).toThrow(/Type a name/);
    addPlayer(save, 'A name that is far too long for the screen', 2);
    expect(currentPlayer(save)?.name).toHaveLength(20);
  });

  it('reads saves back safely, dropping anything broken', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ted', 1);
    p.inventory.push(forge(cold('iron', 'dagger'), { accuracy: 1, reaction: 1 }).item);
    p.inventory.push({ nonsense: true } as never);
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(back.players[0]!.inventory).toHaveLength(1);
    expect(back.current).toBe(p.id);
    expect(parseSave('garbage')).toEqual(emptySave());
    expect(parseSave({ players: [{ id: 'x', name: 'Ann' }], current: 'nobody' }).current).toBeNull();
  });

  it('finds the best weapon and armour', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ted', 1);
    p.inventory.push(forge(cold('iron', 'dagger'), { accuracy: 0.7, reaction: 1 }, new StatsBook(), 7).item);
    p.inventory.push(forge(cold('silver', 'longsword'), { accuracy: 1, reaction: 1 }).item);
    p.inventory.push(forge(cold('iron', 'buckler'), { accuracy: 1, reaction: 1 }).item);
    const gear = bestGear(p);
    expect(gear.weapon?.blueprint).toBe('longsword');
    expect(gear.armour?.blueprint).toBe('buckler');
  });
});
