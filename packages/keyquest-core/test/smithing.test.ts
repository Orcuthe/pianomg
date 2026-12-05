import { describe, expect, it } from 'vitest';
import { DrillSession, StatsBook, seededRandom, type ItemResult } from '@pianomg/drill-engine';
import {
  addPlayer,
  allDone,
  bestOf,
  charms,
  emptySave,
  forgeDrill,
  forgeItem,
  forgeLandmarks,
  hotChecks,
  judgePractice,
  masterChecks,
  masterOpen,
  metalOpen,
  metalSuits,
  parseSave,
  rack,
  recordPractice,
  scoreJourney,
  unlockChecks,
  withFortune,
  keepForging,
  sellItem,
  sellPrice,
  smeltItem,
  type ForgeChoice,
} from '../src/index.js';

/** A practice, right first time except at the notes listed (counted across the practice). */
function practise(choice: ForgeChoice, slipAt: number[] = []): ItemResult[] {
  const s = new DrillSession({ ...forgeDrill(choice, new StatsBook()), random: seededRandom(2) });
  let t = 0;
  let n = 0;
  s.on('prompt', ({ item }) => {
    for (const note of item.notes) {
      // Counted before playing: the last right note starts the next item straight away.
      const k = n++;
      if (slipAt.includes(k)) s.heard({ midi: note.pitch.midi + 1, time: (t += 1) });
      s.heard({ midi: note.pitch.midi, time: (t += 1) });
    }
  });
  s.on('itemDone', () => s.next((t += 1)));
  s.start(0);
  return [...s.results];
}
const cold = (metal: ForgeChoice['metal'], blueprint: string): ForgeChoice => ({ metal, blueprint, hot: false, darkQuench: false });
const hot = (metal: ForgeChoice['metal'], blueprint: string, master = false): ForgeChoice => ({ metal, blueprint, hot: true, darkQuench: false, master });

describe('the Master Forger’s rules', () => {
  it('passes a practice only when it is perfect; armour allows a slip in twelve', () => {
    expect(judgePractice('weapon', practise(cold('softiron', 'dagger'))).passed).toBe(true);
    expect(judgePractice('weapon', practise(cold('softiron', 'dagger'), [2])).passed).toBe(false);
    const rows = practise(cold('highcarbon', 'chainshirt'), [3]); // rows of four: 24 notes, two slips allowed
    expect(judgePractice('armour', rows)).toMatchObject({ passed: true, notes: 24, slips: 1, allowed: 2 });
    expect(judgePractice('armour', practise(cold('highcarbon', 'chainshirt'), [1, 5, 9])).passed).toBe(false);
  });

  it('opens a metal after three passes (copper after one), and an item after one', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    const pass = { passed: true, notes: 6, slips: 0, allowed: 0 };
    expect(allDone(hotChecks(p, 'beltknife', 'copper'))).toBe(false);
    expect(recordPractice(p, cold('copper', 'beltknife'), pass)).toEqual({ metalOpened: true, itemOpened: true });
    expect(allDone(hotChecks(p, 'beltknife', 'copper'))).toBe(true);
    // Soft iron: three passes; any item counts. The skull cap still needs its own.
    for (let i = 0; i < 2; i++) recordPractice(p, cold('softiron', 'beltknife'), pass);
    expect(metalOpen(p, 'softiron')).toBe(false);
    expect(hotChecks(p, 'beltknife', 'softiron').map((c) => c.label)).toContain('Perfect practices in soft iron: 2 of 3');
    expect(recordPractice(p, cold('softiron', 'beltknife'), pass).metalOpened).toBe(true);
    expect(hotChecks(p, 'skullcap', 'softiron').find((c) => !c.done)?.label).toBe('A perfect practice of the skull cap');
    // A failed practice counts for nothing.
    expect(recordPractice(p, cold('bronze', 'skullcap'), { ...pass, passed: false })).toEqual({ metalOpened: false, itemOpened: false });
    expect(p.practice.metals.bronze).toBeUndefined();
    // Ingots: none of soft iron yet.
    expect(hotChecks(p, 'beltknife', 'softiron').find((c) => !c.done)?.label).toBe('1 soft iron ingot (you have 0)');
    expect(parseSave(JSON.parse(JSON.stringify({ version: 2, players: [p], current: p.id }))).players[0]!.practice).toEqual(p.practice);
  });

  it('opens the master forge with a Flawless forging, and master forging is harder and finer', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    expect(masterOpen(p, 'beltknife')).toBe(false);
    expect(masterChecks(p, 'beltknife', 'copper')[0]).toEqual({ label: 'A Flawless belt knife', done: false });
    p.inventory.push(forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife')), 1));
    expect(masterOpen(p, 'beltknife')).toBe(true);
    expect(forgeLandmarks(hot('copper', 'beltknife', true))).toBe(false);
    const master = forgeItem(hot('copper', 'beltknife', true), practise(hot('copper', 'beltknife')), 2);
    expect(master.name).toMatch(/^Master-forged .*Flawless Copper belt knife$/);
    expect(master.power).toBeGreaterThan(p.inventory[0]!.power);
    p.inventory.push(master);
    expect(bestOf(p, 'beltknife')).toBe(master);
  });

  it('shows one slot per item on the rack: forged, ready, locked, or a mystery', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    const r = rack(p, 'weapon');
    expect(r.tiers.map((t) => t.name)).toEqual(['Light & concealed', 'Sidearms & skirmish', '???', '???']);
    expect(r.tiers[0]!.slots.map((s) => s.state)).toEqual(['ready', 'locked', 'locked', 'locked', 'locked']);
    expect(r.tiers[2]!.slots.every((s) => s.state === 'mystery')).toBe(true);
    expect(r.hidden).toBe(6);
    p.inventory.push(forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife')), 1));
    p.inventory.push(forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife'), [0]), 2));
    const again = rack(p, 'weapon');
    expect(again.tiers[0]!.slots[0]).toMatchObject({ state: 'forged', best: { quality: 'flawless' } });
    expect(unlockChecks(p, 'seax')).toEqual([
      { label: 'Blueprint: 0 of 2 scraps', done: false },
      { label: 'A Fine belt knife, hot-forged', done: true },
    ]);
  });

  it('makes special items from both staves, rings in precious metal, and puts their charms to work', () => {
    expect(metalSuits('grapplinghook', 'bronze').ok).toBe(false);
    expect(metalSuits('grapplinghook', 'copper').ok).toBe(true);
    expect(metalSuits('ringoffortune', 'highcarbon').why).toMatch(/precious/);
    expect(metalSuits('ringoffortune', 'silver').ok).toBe(true);
    const items = practise(hot('mildsteel', 'grapplinghook'));
    for (const r of items) for (let k = 1; k < r.item.notes.length; k++) expect(r.item.notes[k]!.clef).not.toBe(r.item.notes[k - 1]!.clef);
    const p = addPlayer(emptySave(), 'Ted', 1);
    expect(charms(p)).toEqual({ gold: 0, scraps: 0, prospect: 0, hook: false });
    p.inventory.push(forgeItem(hot('mildsteel', 'grapplinghook'), items, 1));
    p.inventory.push(forgeItem(hot('silver', 'ringoffortune'), practise(hot('silver', 'ringoffortune')), 2));
    const c = charms(p);
    expect(c.hook).toBe(true);
    expect(c.gold).toBeGreaterThan(0);
    expect(withFortune(100, c)).toBeGreaterThan(100);
    // The hook: a splash scores as a stumble.
    const splashes = [{ result: 'splash' as const, offset: null }];
    expect(scoreJourney(splashes, true).score).toBe(0.5);
    expect(scoreJourney(splashes).score).toBe(0);
  });

  it('renames the shiv and utility knife in old saves', () => {
    const item = (blueprint: string) => ({ id: blueprint, blueprint, metal: 'copper', quality: 'fine', edge: null, darkQuench: false, hot: true, name: 'old', power: 3, made: 1, accuracy: 1, typicalReaction: 1 });
    const p = parseSave({ version: 2, current: 'a', players: [{ id: 'a', name: 'Ted', inventory: [item('shiv'), item('utilityknife')], opened: ['utilityknife'], practice: { metals: { copper: 2 }, items: ['shiv'] } }] }).players[0]!;
    expect(p.inventory.map((i) => [i.blueprint, i.name])).toEqual([
      ['beltknife', 'Fine Copper belt knife'],
      ['seax', 'Fine Copper seax'],
    ]);
    expect(p.opened).toEqual(['seax']);
    expect(p.practice).toEqual({ metals: { copper: 2 }, items: ['beltknife'] });
  });
});

describe('one of each', () => {
  it('keeps one of each item: a reforging replaces it only when better', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    const fine = forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife'), [0]), 1);
    const flawless = forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife')), 2);
    expect(keepForging(p, fine)).toEqual({ kept: true, replaced: null });
    expect(keepForging(p, flawless)).toEqual({ kept: true, replaced: fine });
    expect(keepForging(p, fine)).toEqual({ kept: false, replaced: null });
    expect(p.inventory).toEqual([flawless]);
    expect(p.history).toHaveLength(3);
  });

  it('sells or smelts a piece, and keeps its skill', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    const knife = forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife')), 1);
    keepForging(p, knife);
    expect(sellItem(p, knife.id)).toBe(sellPrice(knife));
    expect(p.gold).toBe(sellPrice(knife));
    expect(p.inventory).toEqual([]);
    // The skill and the master forge stay; the slot is ready to forge again.
    expect(masterOpen(p, 'beltknife')).toBe(true);
    expect(unlockChecks(p, 'seax')[1]!.done).toBe(true);
    expect(rack(p, 'weapon').tiers[0]!.slots[0]!.state).toBe('ready');
    const again = forgeItem(hot('copper', 'beltknife'), practise(hot('copper', 'beltknife')), 2);
    keepForging(p, again);
    expect(smeltItem(p, again.id)).toBe(1);
    expect(p.metals.copper).toBe(5);
    expect(parseSave(JSON.parse(JSON.stringify({ version: 2, players: [p], current: p.id }))).players[0]!.history).toHaveLength(2);
  });
});
