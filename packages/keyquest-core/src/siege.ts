import { NOTE_SETS, notes, poolInKey, type DrillNote, type ItemResult, type Random, type StatsBook, type TargetSettings } from '@pianomg/drill-engine';
import { METALS, METAL_TIERS, type MetalId } from './forge.js';
import type { Item } from './forge.js';

/**
 * Defend the Village. Ogres walk in from both ends of the stave, each carrying a boulder that is
 * a note, along that note's own line or space. Play the note to stop the ogre before it smashes
 * the wall. Tough ogres need more than one hit: each hit staggers them, and they hoist the
 * boulder onto a different line, so every hit is a fresh read. A better weapon means fewer hits.
 */

export type RoadsId = 'green' | 'landmarks' | 'middle' | 'grand';

export interface Roads {
  id: RoadsId;
  name: string;
  about: string;
  /** The notes on these roads, for a wave (only the village green widens as the waves go on). */
  notes: (wave: number) => DrillNote[];
}

/**
 * The village green: the right hand only, around treble G, so the first waves are gentle. Wave 1
 * is G and its neighbours; wave 2 reaches E to B; from wave 3, D to C.
 */
export function greenNotes(wave: number): DrillNote[] {
  if (wave <= 1) return notes('treble:F4', 'treble:G4', 'treble:A4');
  if (wave === 2) return notes('treble:E4', 'treble:F4', 'treble:G4', 'treble:A4', 'treble:B4');
  return notes('treble:D4', 'treble:E4', 'treble:F4', 'treble:G4', 'treble:A4', 'treble:B4', 'treble:C5');
}

export const ROADS: readonly Roads[] = [
  { id: 'green', name: 'The village green', about: 'Right hand only, around treble G: vultures, no ogres yet', notes: greenNotes },
  { id: 'landmarks', name: 'The near fields', about: 'Landmarks and their neighbours', notes: NOTE_SETS.landmarksAndNeighbours },
  { id: 'middle', name: 'The valley roads', about: 'Both staves around middle C (C3 to G4)', notes: NOTE_SETS.middle },
  { id: 'grand', name: 'The far hills', about: 'Both staves, with ledger lines (C2 to C6)', notes: NOTE_SETS.grandStaff },
];

export const roads = (id: RoadsId): Roads => ROADS.find((r) => r.id === id)!;

export type OgreKind = 'grunt' | 'brute' | 'chieftain';

export interface Ogre {
  kind: OgreKind;
  name: string;
  /** How much it takes to stop: weapon power is taken off per hit. */
  health: number;
  gold: number;
}

export const OGRES: Record<OgreKind, Ogre> = {
  grunt: { kind: 'grunt', name: 'Ogre', health: 4, gold: 2 },
  brute: { kind: 'brute', name: 'Ogre brute', health: 9, gold: 5 },
  chieftain: { kind: 'chieftain', name: 'Ogre chieftain', health: 14, gold: 10 },
};

/** With no weapon forged yet, the village defends with a stout stick. */
export const STICK_POWER = 2;

/** Hits an ogre needs from a weapon of `power`: at least one, at most three. */
export function hitsFor(kind: OgreKind, power: number): number {
  return Math.max(1, Math.min(3, Math.ceil(OGRES[kind].health / Math.max(1, power))));
}

/** Least room between vulture flocks, as a share of the road. */
export const VULTURE_GAP = 0.3;

/** Seconds a tough ogre takes, after a hit it survives, to pick its boulder up again. */
export const OGRE_RECOVERY = 1.9;

export interface Wave {
  number: number;
  /** Ogres in the wave. */
  count: number;
  /** The most on the roads at once. */
  concurrent: number;
  /** Each ogre's kind, in order. */
  kinds: OgreKind[];
  /** Stretches of wall: this many ogres getting through and the village falls. */
  walls: number;
}

/**
 * Wave `n`, from 1: longer, busier and tougher as it goes. Wave 1 is one ogre at a time; from
 * wave 4 there can be three on the roads; brutes join from wave 2 and a chieftain ends every
 * wave from 3.
 */
export function wave(n: number): Wave {
  const number = Math.max(1, Math.floor(n));
  const count = Math.min(20, 6 + 2 * number);
  const concurrent = number === 1 ? 1 : number <= 3 ? 2 : 3;
  const kinds: OgreKind[] = Array.from({ length: count }, (_, i) => {
    if (number >= 3 && i === count - 1) return 'chieftain';
    // Every fifth ogre is a brute from wave 2, every third from wave 5.
    const every = number >= 5 ? 3 : 5;
    return number >= 2 && i % every === every - 1 ? 'brute' : 'grunt';
  });
  return { number, count, concurrent, kinds, walls: 3 };
}

export interface SiegeChoice {
  roads: RoadsId;
  wave: number;
  /** The raiders' notes in a key (sharps positive, flats negative): a quarter more gold. */
  key?: number;
}

/** The engine settings for a defence, given the player's weapon. */
export function siegeTargets(choice: SiegeChoice, weapon: Item | null, stats: StatsBook): TargetSettings {
  const w = wave(choice.wave);
  const power = weapon?.power ?? STICK_POWER;
  return {
    pool: choice.key ? poolInKey(roads(choice.roads).notes(choice.wave), choice.key) : roads(choice.roads).notes(choice.wave),
    ...(choice.key ? { key: choice.key } : {}),
    count: w.count,
    concurrent: w.concurrent,
    lives: w.walls,
    toughness: (i) => hitsFor(w.kinds[i] ?? 'grunt', power),
    tag: (i) => w.kinds[i] ?? 'grunt',
    judge: { fizzle: { wrong: 2, within: 1, cooldown: 1 } },
    // A tough ogre drops its boulder when hit and picks it up again: the arrow's flight and that
    // take about this long, and meanwhile it stands still and its new note isn't showing yet.
    recover: OGRE_RECOVERY,
    // …onto a note close by on the same stave, so it shifts its boulder rather than leaping.
    nextNear: 3,
    // Two lanes, both coming in from the right: vultures with the treble's notes, ogres with the bass's.
    side: (note) => (note.clef === 'treble' ? 'right' : 'left'),
    // The vultures fly in a convoy: all at one speed, never closing up, and a flock knocked back
    // into the one behind knocks that one back too.
    convoy: { sides: ['right'], gap: VULTURE_GAP },
    stats,
  };
}

export interface SiegeRewards {
  held: boolean;
  defeated: number;
  gold: number;
  /** Blueprint scraps found. */
  scraps: number;
  /** Ingots found, by metal. */
  metals: Partial<Record<MetalId, number>>;
}

/**
 * The finest metal tier raiders carry: the far roads and later waves carry finer metal. Wave 1 on
 * the near fields is Primitive only; each two waves, or each road further out, a tier more.
 */
export function finestTier(choice: SiegeChoice): number {
  // The village green carries what the near fields do.
  const road = Math.max(0, ROADS.findIndex((r) => r.id === choice.roads) - 1);
  return Math.min(METAL_TIERS.length - 1, Math.floor((choice.wave - 1) / 2) + road);
}

/**
 * One ingot a raider carries: from the tiers open on this road and wave, each tier up a third as
 * likely as the one below, so the finest metals are rare. A chieftain carries the finest there is.
 */
export function raiderMetal(choice: SiegeChoice, random: Random, finest = false, prospect = 0): MetalId {
  const top = finestTier(choice);
  let tier = top;
  if (!finest) {
    // A prospector's charm makes each tier up more likely than a third of the one below.
    const ratio = Math.min(0.7, 1 / 3 + prospect);
    const weights = Array.from({ length: top + 1 }, (_, t) => ratio ** t);
    let r = random() * weights.reduce((a, b) => a + b, 0);
    tier = weights.findIndex((w) => (r -= w) < 0);
    if (tier < 0) tier = top;
  }
  const choices = METALS.filter((m) => m.tier === METAL_TIERS[tier]);
  return choices[Math.floor(random() * choices.length)]!.id;
}

/**
 * What a defence earned: gold for every ogre stopped (half, if the village fell), a bonus for
 * holding without a breach, now and then a blueprint scrap (one in four raiders; always one
 * from a chieftain), and metal (see `raiderMetal`).
 */
export function siegeRewards(
  kindsDefeated: readonly OgreKind[],
  breaches: number,
  held: boolean,
  random: Random,
  choice: SiegeChoice = { roads: 'landmarks', wave: 1 },
  charms: { scraps: number; prospect: number } = { scraps: 0, prospect: 0 },
): SiegeRewards {
  let gold = kindsDefeated.reduce((sum, k) => sum + OGRES[k].gold, 0);
  if (!held) gold = Math.floor(gold / 2);
  else if (breaches === 0) gold += 5;
  if (choice.key) gold = Math.round(gold * 1.25);
  let scraps = 0;
  for (const kind of kindsDefeated) if (kind === 'chieftain' || random() < 0.25 + charms.scraps) scraps++;
  // About half the raiders carry an ingot; brutes always do, and chieftains the finest metal.
  const metals: Partial<Record<MetalId, number>> = {};
  for (const kind of kindsDefeated) {
    if (kind === 'grunt' && random() >= 0.5) continue;
    const id = raiderMetal(choice, random, kind === 'chieftain', charms.prospect);
    metals[id] = (metals[id] ?? 0) + 1;
  }
  return { held, defeated: kindsDefeated.length, gold, scraps, metals };
}

/** How a defence went, from the engine's results: notes read right first time, and how quickly. */
export function siegeAccuracy(results: readonly ItemResult[]): { asked: number; firstTry: number; reached: number } {
  return {
    asked: results.length,
    firstTry: results.filter((r) => r.outcome === 'clean').length,
    reached: results.filter((r) => r.outcome === 'timeout').length,
  };
}

