import { describe, expect, it } from 'vitest';
import { DrillSession, StatsBook, seededRandom, simulate, type PupilModel } from '@pianomg/drill-engine';
import {
  ARMOURS,
  BLUEPRINTS,
  METALS,
  WEAPONS,
  blueprint,
  forgeLandmarks,
  howToOpen,
  metal,
  nextLocked,
  openBlueprints,
  metalsFound,
  metalSuits,
  PRACTICE_STRIKES,
  addMetal,
  ingotsFor,
  spendIngots,
  strikesFor,
  ingotCost,
  METAL_TIERS,
  nextToPiece,
  pieceTogether,
  practiceGold,
  scrapCost,
  skilledFor,
  addPlayer,
  bestGear,
  currentPlayer,
  edgeFor,
  emptySave,
  forgeDrill,
  forgeItem,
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
const hot = (metal: ForgeChoice['metal'], blueprint: ForgeChoice['blueprint']): ForgeChoice => ({ metal, blueprint, hot: true, darkQuench: false });

describe('the Forge', () => {
  it('has fourteen metals in five tiers, and long ladders of weapons and armour', () => {
    expect(METALS.map((m) => m.name)).toEqual([
      'Copper', 'Soft iron', 'Bronze', 'Wrought iron', 'Mild steel', 'High-carbon steel', 'Damascus steel',
      'Silver', 'Cold iron', 'Orichalcum', 'Mithril', 'Star-metal', 'Sunsteel', 'Adamantine',
    ]);
    expect(WEAPONS).toHaveLength(27);
    expect(WEAPONS.slice(0, 5).map((b) => b.name)).toEqual(['Belt knife', 'Seax', 'Dagger', 'Stiletto', 'Hatchet']);
    expect(ARMOURS).toHaveLength(28);
    // Armour in sets: each tier a piece for every place and a shield, some with a second body piece.
    for (const tier of ['simple', 'mail', 'guard', 'plate', 'harness'])
      expect(new Set(ARMOURS.filter((b) => b.tier === tier).map((b) => b.place))).toEqual(new Set(['head', 'body', 'arms', 'legs', 'shield']));
    expect(new Set(BLUEPRINTS.map((b) => b.id)).size).toBe(BLUEPRINTS.length);
    // Each step up is at least as strong.
    for (const list of [WEAPONS, ARMOURS]) for (let i = 1; i < list.length; i++) expect(list[i]!.power).toBeGreaterThanOrEqual(list[i - 1]!.power);
    for (let i = 1; i < METALS.length; i++) expect(METALS[i]!.strength).toBeGreaterThan(METALS[i - 1]!.strength);
    expect(blueprint('executionersaxe')).toMatchObject({ name: "Executioner's axe", axe: true, tier: 'twohand' });
    expect(blueprint('kiteshield')).toMatchObject({ kind: 'armour', form: 'shield' });
  });

  it('spells sharps and flats on the right stave', () => {
    const sharps = metal('silver').notes();
    expect(sharps.every((n) => n.pitch.alter === 1)).toBe(true);
    expect(sharps.every((n) => (n.pitch.midi < 60 ? n.clef === 'bass' : n.clef === 'treble'))).toBe(true);
    expect(metal('coldiron').notes().every((n) => n.pitch.alter === -1)).toBe(true);
    expect(metal('mithril').notes().map((n) => n.pitch.name)).toEqual(expect.arrayContaining(['A1', 'E6']));
  });

  it('forges a blueprint of every tier in every metal, with the right number of strikes', () => {
    const tiers = new Map(BLUEPRINTS.map((b) => [b.tier, b]));
    for (const m of METALS) {
      for (const b of tiers.values()) {
        if (!metalSuits(b.id, m.id).ok) continue;
        const { drill } = forge(hot(m.id, b.id), { accuracy: 1, reaction: 1 });
        // Finer metals take a strike more for each tier; practice is always six.
        expect(drill.results).toHaveLength(b.strikes + METAL_TIERS.indexOf(m.tier));
        expect(forge(cold(m.id, b.id), { accuracy: 1, reaction: 1 }).drill.results).toHaveLength(PRACTICE_STRIKES);
        const pool = new Set(m.notes().map((n) => n.key));
        for (const r of drill.results) expect(pool.has(r.item.notes[0]!.key)).toBe(true);
      }
    }
    // Armour asks rows; the heavier the tier, the longer the row (where the notes allow).
    const rows = (id: string) => Math.max(...forge(hot('highcarbon', id), { accuracy: 1, reaction: 1 }).drill.results.map((r) => r.item.notes.length));
    expect(rows('skullcap')).toBe(3);
    expect(rows('fullplate')).toBe(8);
  });

  it('grades quality from first-try accuracy', () => {
    expect(qualityFor(1)).toBe('flawless');
    expect(qualityFor(0.96)).toBe('fine');
    expect(qualityFor(0.85)).toBe('tempered');
    expect(qualityFor(0.7)).toBe('crude');
    expect(qualityFor(0.4)).toBe('cracked');
    expect(forge(hot('softiron', 'dagger'), { accuracy: 1, reaction: 1.5 }).item.quality).toBe('flawless');
    expect(forge(hot('softiron', 'dagger'), { accuracy: 0.3, reaction: 1.5 }).item.quality).toBe('cracked');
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
    // Always right, but often too slow for the clock.
    const { item, score } = forge(hot('softiron', 'dagger'), { accuracy: 1, reaction: 2.8, spread: 0.4 }, stats, 3);
    expect(score.cooled).toBeGreaterThan(0);
    expect(score.cracks).toBe(0);
    expect(item.quality).toBe('flawless');
    expect(item.edge).toBeNull();
  });

  it('gives the quickest metals a quicker heat, and the darkest no landmark lines', () => {
    const limit = (id: ForgeChoice['metal']) => (forgeDrill(hot(id, 'dagger'), new StatsBook()).timing as { start: number }).start;
    expect(limit('sunsteel')).toBeCloseTo(limit('starmetal') * 0.75);
    expect(forgeLandmarks(hot('starmetal', 'dagger'))).toBe(false);
    expect(forgeLandmarks(hot('sunsteel', 'dagger'))).toBe(true);
    expect(forgeLandmarks({ ...hot('sunsteel', 'dagger'), darkQuench: true })).toBe(false);
    expect(forge(hot('adamantine', 'dagger'), { accuracy: 1, reaction: 1 }).item.name).toMatch(/^Dark-quenched/);
  });

  it('names and powers items', () => {
    expect(itemName({ blueprint: 'longsword', metal: 'silver', quality: 'fine', edge: 'razor-honed', darkQuench: true })).toBe(
      'Dark-quenched Razor-honed Fine Silver longsword',
    );
    const crude = forge(hot('softiron', 'dagger'), { accuracy: 0.7, reaction: 1.5 }, new StatsBook(), 5).item;
    const flawless = forge(hot('silver', 'dagger'), { accuracy: 1, reaction: 1.5 }).item;
    expect(flawless.power).toBeGreaterThan(crude.power);
    expect(flawless.name).toMatch(/Flawless Silver dagger$/);
  });

  it('makes finer metals tougher and more exacting, and bigger items need more ingots', () => {
    expect(strikesFor({ blueprint: 'beltknife', metal: 'copper' })).toBe(6);
    expect(strikesFor({ blueprint: 'beltknife', metal: 'adamantine' })).toBe(10);
    expect(strikesFor({ blueprint: 'beltknife', metal: 'adamantine', master: true })).toBe(12);
    expect(qualityFor(0.94, 'copper')).toBe('fine');
    expect(qualityFor(0.94, 'mithril')).toBe('tempered');
    expect(qualityFor(0.97, 'starmetal')).toBe('tempered');
    expect(qualityFor(0.98, 'starmetal')).toBe('fine');
    expect(qualityFor(0.85, 'starmetal')).toBe('crude');
    expect(ingotCost('beltknife')).toBe(1);
    expect(ingotCost('greataxe')).toBe(4);
    expect(ingotCost('fullplate')).toBe(6);
  });

  it('uses ingots for hot forging; new smiths start with copper', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    expect(p.metals).toEqual({ copper: 4 });
    expect([...metalsFound(p)]).toEqual(['copper']);
    expect(ingotsFor(p, { blueprint: 'skullcap', metal: 'copper' })).toEqual({ enough: true, need: 1, have: 4 });
    expect(ingotsFor(p, { blueprint: 'skullcap', metal: 'bronze' }).enough).toBe(false);
    spendIngots(p, { blueprint: 'skullcap', metal: 'copper' });
    expect(p.metals.copper).toBe(3);
    addMetal(p, 'bronze', 2);
    expect(p.found).toEqual(['copper', 'bronze']);
    expect(parseSave(JSON.parse(JSON.stringify({ version: 2, players: [p], current: p.id }))).players[0]).toMatchObject({ metals: { copper: 3, bronze: 2 }, found: ['copper', 'bronze'] });
  });

  it('opens the next blueprint with both the skill and the blueprint, pieced together from scraps', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    expect([...openBlueprints(p)].sort()).toEqual(['beltknife', 'grapplinghook', 'skullcap']);
    expect(howToOpen({ blueprint: 'seax' }, p)).toBe('Needs a Fine belt knife, hot-forged, and the blueprint (2 scraps from Defend the Village).');
    // The skill alone isn't enough...
    p.inventory.push(forge(hot('copper', 'beltknife'), { accuracy: 1, reaction: 1 }).item);
    expect(openBlueprints(p).has('seax')).toBe(false);
    expect(howToOpen({ blueprint: 'seax' }, { ...p, scraps: 1 })).toBe('Skill: done. Still needs the blueprint (2 scraps from Defend the Village): you have 1.');
    // ...and the blueprint is pieced together in order, when there are enough scraps.
    p.scraps = 1;
    expect(pieceTogether(p, 'seax')).toBe(false);
    p.scraps = 9;
    expect(pieceTogether(p, 'dagger')).toBe(false);
    expect(pieceTogether(p, 'seax')).toBe(true);
    expect(p.scraps).toBe(7);
    expect(openBlueprints(p).has('seax')).toBe(true);
    // A blueprint in hand still needs the skill.
    expect(pieceTogether(p, 'dagger')).toBe(true);
    expect(openBlueprints(p).has('dagger')).toBe(false);
    expect(howToOpen({ blueprint: 'dagger' }, p)).toBe('Blueprint: in hand. Still needs a Fine seax, hot-forged.');
    expect(nextLocked(p, 'weapon')?.id).toBe('dagger');
    expect(nextToPiece(p, 'weapon')?.id).toBe('stiletto');
    expect(scrapCost('executionersaxe')).toBe(5);
    expect(parseSave(JSON.parse(JSON.stringify({ version: 2, players: [p], current: p.id }))).players[0]!.opened).toEqual(['seax', 'dagger']);
  });

  it('pays a little gold for practice', () => {
    expect(practiceGold(0)).toBe(1);
    expect(practiceGold(8)).toBe(2);
    expect(practiceGold(18)).toBe(6);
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
    p.inventory.push(forge(hot('softiron', 'dagger'), { accuracy: 1, reaction: 1 }).item);
    p.inventory.push({ nonsense: true } as never);
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    expect(back.players[0]!.inventory).toHaveLength(1);
    expect(back.current).toBe(p.id);
    expect(parseSave('garbage')).toEqual(emptySave());
    expect(parseSave({ players: [{ id: 'x', name: 'Ann' }], current: 'nobody' }).current).toBeNull();
  });

  it('brings version 1 saves up to date: the old metals renamed, scraps in one pile', () => {
    const item = (metalId: string) => ({ id: metalId, blueprint: 'dagger', metal: metalId, quality: 'fine', edge: null, darkQuench: false, hot: false, name: 'old', power: 4, made: 1, accuracy: 1, typicalReaction: 1 });
    const old = { version: 1, current: 'a', players: [{ id: 'a', name: 'Ted', inventory: [item('iron'), item('silver'), item('bronze')], scraps: { plate: 2 } }] };
    const p = parseSave(old).players[0]!;
    // One of each on the rack now: the first of three equal daggers stays, the others are smelted.
    expect(p.inventory.map((i) => [i.metal, i.name])).toEqual([['softiron', 'Fine Soft iron dagger']]);
    expect(p.history.map((i) => i.metal)).toEqual(['softiron', 'bronze', 'wroughtiron']);
    expect(p.scraps).toBe(2);
    // Things made before still count: daggers can still be forged, and a Fine one is the skill
    // for the stiletto (whose blueprint is still to find). Their metals count as found, and they
    // get a first stock of copper.
    expect(openBlueprints(p).has('dagger')).toBe(true);
    expect(skilledFor(p, 'stiletto')).toBe(true);
    expect([...metalsFound(p)].sort()).toEqual(['bronze', 'copper', 'softiron', 'wroughtiron']);
    expect(p.metals).toEqual({ copper: 4, bronze: 1, wroughtiron: 1 });
    // In a version 2 save, silver and bronze are themselves (iron isn't a metal any more).
    expect(parseSave({ ...old, version: 2 }).players[0]!.history.map((i) => i.metal)).toEqual(['silver', 'bronze']);
  });

  it('finds the best weapon and armour', () => {
    const save = emptySave();
    const p = addPlayer(save, 'Ted', 1);
    p.inventory.push(forge(hot('softiron', 'dagger'), { accuracy: 0.7, reaction: 1 }, new StatsBook(), 7).item);
    p.inventory.push(forge(hot('silver', 'longsword'), { accuracy: 1, reaction: 1 }).item);
    p.inventory.push(forge(hot('softiron', 'buckler'), { accuracy: 1, reaction: 1 }).item);
    const gear = bestGear(p);
    expect(gear.weapon?.blueprint).toBe('longsword');
    expect(gear.armour?.blueprint).toBe('buckler');
  });
});

describe('armour on the beat', () => {
  it('plays hot armour to a steady beat, and weapons and practice without one', () => {
    expect(forgeDrill(hot('softiron', 'skullcap'), new StatsBook())).toMatchObject({ beat: true, timing: { mode: 'adaptive', start: 2.4 } });
    expect(forgeDrill(hot('softiron', 'beltknife'), new StatsBook()).beat).toBeUndefined();
    expect(forgeDrill(cold('softiron', 'skullcap'), new StatsBook()).beat).toBeUndefined();
  });

  it('counts a note that missed its beat as cooled, not cracked', () => {
    const drill = new DrillSession({ ...forgeDrill(hot('highcarbon', 'skullcap'), new StatsBook()), random: seededRandom(2), clock: () => 0 });
    let t = 0;
    drill.on('prompt', ({ item }) => {
      // Play the first and last of each row, letting the middle one miss its beat.
      drill.heard({ midi: item.notes[0]!.pitch.midi, time: t + 0.5 });
      drill.tick(t + 5);
      drill.heard({ midi: item.notes[2]!.pitch.midi, time: t + 5.1 });
    });
    drill.on('itemDone', () => drill.next((t += 10)));
    drill.start(0);
    const score = scoreForging(drill.results);
    expect(score.cooled).toBe(drill.results.length);
    expect(score.cracks).toBe(0);
    expect(score.accuracy).toBe(1);
  });
});
