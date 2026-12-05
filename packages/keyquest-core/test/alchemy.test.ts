import { describe, expect, it } from 'vitest';
import { DrillSession, StatsBook, parseNote, seededRandom } from '@pianomg/drill-engine';
import {
  BREW_LENGTH,
  RARE_PRICE,
  SHELF_START,
  addPlayer,
  brewAccuracy,
  brewDrill,
  brewStrength,
  buyPotion,
  buyShelf,
  Satchel,
  emptySave,
  forgeItem,
  parseSave,
  planBrew,
  potionAbout,
  potionName,
  potionsFor,
  scoreForging,
  shelfPrice,
  shelve,
} from '../src/index.js';

/** Play a brew: right first time unless `wrong(key)` says to slip first. */
function brew(stats: StatsBook, wrong: (key: string) => boolean = () => false) {
  const plan = planBrew(stats);
  const s = new DrillSession({ ...brewDrill(plan, stats), random: seededRandom(5) });
  let t = 0;
  s.on('prompt', ({ item }) => {
    const n = item.notes[0]!;
    if (wrong(n.key)) s.heard({ midi: n.pitch.midi + 1, time: (t += 1) });
    s.heard({ midi: n.pitch.midi, time: (t += 1) });
  });
  s.on('itemDone', () => s.next((t += 1)));
  s.start(0);
  return { plan, results: [...s.results] };
}

/** A record where the learner keeps playing E4 for G4, and is shaky on D3. */
function shaky(): StatsBook {
  const stats = new StatsBook();
  const now = Date.now();
  for (const name of ['treble:C4', 'treble:E4', 'treble:F4', 'treble:A4', 'bass:F3', 'bass:C3', 'bass:D3', 'treble:G4'])
    for (let i = 0; i < 5; i++) stats.record(name, { firstTry: true, correct: true, timedOut: false, reaction: 0.8, wrong: [] }, now);
  for (let i = 0; i < 3; i++) stats.record('treble:G4', { firstTry: false, correct: true, timedOut: false, reaction: 2.5, wrong: ['E4'] }, now);
  for (let i = 0; i < 2; i++) stats.record('bass:D3', { firstTry: false, correct: true, timedOut: false, reaction: 2.2, wrong: ['C3'] }, now);
  return stats;
}

describe('the Alchemy Lab', () => {
  it('brews with the weakest notes, and both notes of a mix-up', () => {
    const plan = planBrew(shaky());
    expect(plan.notes[0]!.key).toBe('treble:G4');
    expect(plan.notes.map((n) => n.key)).toContain('bass:D3');
    expect(plan.mixup?.map((n) => n.key)).toEqual(['treble:G4', 'treble:E4']);
  });

  it('starts a new learner on the landmarks and their neighbours', () => {
    const plan = planBrew(new StatsBook());
    expect(plan.notes).toHaveLength(6);
    expect(plan.mixup).toBeNull();
  });

  it('brews eight ingredients, untimed, and sets the strength by first-try accuracy', () => {
    const stats = shaky();
    const clean = brew(stats);
    expect(clean.results).toHaveLength(BREW_LENGTH);
    expect(brewAccuracy(clean.results)).toBe(1);
    expect(brewStrength(1)).toBe('strong');
    expect(brewStrength(0.8)).toBe('good');
    expect(brewStrength(0.5)).toBe('weak');
    expect(brewStrength(0.5, true)).toBe('good');
    expect(brewStrength(1, true)).toBe('strong');
    // The mix-up's notes come round most.
    const asked = clean.results.map((r) => r.item.notes[0]!.key);
    expect(asked.filter((k) => k === 'treble:G4' || k === 'treble:E4').length).toBeGreaterThanOrEqual(2);
  });

  it('keeps potions on a shelf, sells them dear, and sells more shelf space', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    expect(p.shelf).toBe(SHELF_START);
    p.gold = 100;
    expect(buyPotion(p, 'mending')).toBe(false); // 120 gold
    expect(buyPotion(p, 'clarity')).toBe(true);
    expect(p.gold).toBe(10);
    expect(p.potions).toEqual([{ potion: 'clarity', strength: 'good' }]);
    shelve(p, { potion: 'steady', strength: 'strong' });
    shelve(p, { potion: 'slowing', strength: 'weak' });
    expect(shelve(p, { potion: 'mending', strength: 'good' })).toBe(false);
    p.gold = 60;
    expect(shelfPrice(p)).toBe(60);
    expect(buyShelf(p)).toBe(true);
    expect(shelfPrice(p)).toBe(120);
    expect(shelve(p, { potion: 'mending', strength: 'good' })).toBe(true);
    expect(potionsFor(p, 'forge').map((x) => x.potion)).toEqual(['clarity', 'steady']);
    expect(potionsFor(p, 'siege').map((x) => x.potion)).toEqual(['clarity', 'slowing', 'mending']);
    expect(p.potions).toHaveLength(4);
    const back = parseSave(JSON.parse(JSON.stringify({ version: 2, players: [p], current: p.id }))).players[0]!;
    expect(back).toMatchObject({ shelf: 4, potions: p.potions });
    expect(RARE_PRICE).toBeGreaterThan(0);
  });

  it('uses potions taken into a game only when needed, and keeps the rest on the shelf', () => {
    const p = addPlayer(emptySave(), 'Ted', 1);
    p.shelf = 5;
    for (const potion of [{ potion: 'steady', strength: 'good' }, { potion: 'clarity', strength: 'weak' }, { potion: 'mending', strength: 'strong' }, { potion: 'slowing', strength: 'good' }] as const) shelve(p, potion);
    const bag = new Satchel(p, p.potions.slice(0, 3));
    expect(bag.has('slowing')).toBe(false); // left on the shelf
    expect(bag.use('steady')?.strength).toBe('good');
    expect(p.potions.map((x) => x.potion)).toEqual(['clarity', 'mending', 'slowing']);
    expect(bag.use('steady')).not.toBeNull(); // two charges
    expect(bag.use('steady')).toBeNull();
    expect(bag.has('steady')).toBe(false);
    expect(bag.use('mending')).not.toBeNull();
    expect(bag.has('mending')).toBe(true); // strong: a second breach
    // Clarity wasn't needed: it stays on the shelf.
    expect(bag.used.map((x) => x.potion)).toEqual(['steady', 'mending']);
    expect(p.potions.map((x) => x.potion)).toEqual(['clarity', 'slowing']);
  });

  it('names potions and says what they do', () => {
    expect(potionName({ potion: 'clarity', strength: 'strong' })).toBe('Strong potion of clarity');
    expect(potionAbout({ potion: 'clarity', strength: 'strong' })).toBe('Lights every landmark, the Cs too, even in a dark quench: for 10 strikes at the Forge, or 30 seconds in battle.');
    expect(potionAbout({ potion: 'mending', strength: 'strong' })).toBe('Repairs the tower: mends 2 breaches.');
    expect(potionAbout({ potion: 'steady', strength: 'weak' })).toBe('At the Forge, the next wrong key leaves no crack or dent.');
    expect(potionAbout({ potion: 'steady', strength: 'good' })).toBe('At the Forge, the next 2 wrong keys leave no crack or dent.');
    expect(potionAbout({ potion: 'mending', strength: 'good' })).toBe('Repairs the tower: mends one breach.');
  });

  it('lets a steady hand forgive the first wrong keys at the Forge', () => {
    const stats = new StatsBook();
    const s = new DrillSession({ pool: [parseNote('treble:G4'), parseNote('treble:A4')], end: { items: 4 }, random: seededRandom(1), stats });
    let t = 0;
    s.on('prompt', ({ item }) => {
      s.heard({ midi: item.notes[0]!.pitch.midi + 2, time: (t += 1) });
      s.heard({ midi: item.notes[0]!.pitch.midi, time: (t += 1) });
    });
    s.on('itemDone', () => s.next((t += 1)));
    s.start(0);
    expect(scoreForging(s.results).cracks).toBe(4);
    expect(scoreForging(s.results, 2)).toMatchObject({ cracks: 2, accuracy: 0.5 });
    const choice = { metal: 'copper', blueprint: 'beltknife', hot: true, darkQuench: false } as const;
    expect(forgeItem(choice, s.results, 1, 4).quality).toBe('flawless');
  });
});
