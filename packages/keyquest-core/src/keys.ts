import type { DrillNote, Random } from '@pianomg/drill-engine';
import type { Quality } from './forge.js';
import type { Player } from './players.js';
import { KEY_ORDER_CHANCE_WITH_GIFTS, patronWeight, setUnfinished } from './gifts.js';

/**
 * The lands, one for each key. KeyQuest never names a key: the music is real, but what it's called
 * comes from the world. Sharp keys come from the jagged north, flat keys from the flat, watery
 * lowlands, and each land's name starts with its key's letter. A land's patron sends orders to the
 * Forge, its ogres raid the village in later waves, and its road is a Key Dash route.
 */
export interface Land {
  /** Sharps positive, flats negative. */
  key: number;
  land: string;
  /** Who sends orders to the Forge. */
  patron: string;
  /** Whether the patron is one person ("wants") or many ("want"). */
  one?: boolean;
  /** The patron, possessive, for "Take the …'s order". */
  patrons: string;
  /** Raiders in Defend the Village. */
  raiders: string;
  /** The Key Dash route. */
  route: string;
  /** The land's mark: a small badge on orders, banners and routes. */
  mark: string;
}

export const LANDS: readonly Land[] = [
  { key: 1, land: 'Glacierholm', patron: 'The Glacier Guard', patrons: "the Glacier Guard's", raiders: 'Glacierholm ogres', route: 'The Glacier Road', mark: '❄️' },
  { key: -1, land: 'the Fens', patron: 'The Fenwardens', patrons: "the Fenwardens'", raiders: 'Fen ogres', route: 'The Fen Causeway', mark: '🌾' },
  { key: 2, land: 'Dragonspire', patron: 'The Dwarf-lords of Dragonspire', patrons: "the Dwarf-lords of Dragonspire's", raiders: 'Dragonspire ogres', route: 'The Dragonspire Pass', mark: '⛰️' },
  { key: -2, land: 'Brinehaven', patron: 'The Harbour Masters of Brinehaven', patrons: "the Harbour Masters of Brinehaven's", raiders: 'Brine ogres from the shore', route: 'The Brinehaven Shore', mark: '⚓' },
  { key: 3, land: 'the Aerie', patron: 'The Aerie Wardens', patrons: "the Aerie Wardens'", raiders: 'Avalanche ogres from the Aerie', route: 'The Aerie Climb', mark: '🪶' },
  { key: -3, land: 'Evenmere', patron: 'The Lady of Evenmere', one: true, patrons: "the Lady of Evenmere's", raiders: 'Evenmere ogres', route: 'Round Evenmere', mark: '🪷' },
];

export const landOf = (key: number): Land => LANDS.find((l) => l.key === key)!;

/**
 * Orders in a key, at the Forge. Once Silver (sharps) has been reached, the Master Forger sometimes
 * takes an order for a piece "in G major": the same item and metal, but the music has a key
 * signature, and every note it touches must be played sharp or flat. The pupil may take the order
 * or not; it pays extra gold. Keys come in grade order: G and F major (one sharp or flat, grade 1),
 * then D and B♭, then A and E♭ (grade 3), each pair after enough orders done in the keys before.
 */

/** The keys, as sharps (positive) or flats (negative), a rung at a time. */
export const KEY_LADDER: readonly (readonly number[])[] = [
  [1, -1],
  [2, -2],
  [3, -3],
];

/** Orders done in a key to reach the second rung, and the third. */
export const KEY_ORDERS_FOR_RUNG = [3, 8] as const;

/** How often the Forger has an order in a key, once they've started. */
export const KEY_ORDER_CHANCE = 0.4;

/** Orders in a key start once Silver, the sharps, has been found. */
export const keyOrdersOpen = (player: Player): boolean => player.found.includes('silver');

/** The keys reached so far: the first rung, and more after enough orders. */
export function keysReached(player: Player): number[] {
  if (!keyOrdersOpen(player)) return [];
  const done = player.keyOrders ?? 0;
  const rungs = 1 + KEY_ORDERS_FOR_RUNG.filter((n) => done >= n).length;
  return KEY_LADDER.slice(0, rungs).flat();
}

/**
 * Whether the Forger has an order in a key this time, and in which key. Newer keys come up a little
 * more often, and patrons with gifts still to give twice as often; while any has, orders in a key
 * come up more often too. A metal of sharps takes only sharp keys, and one of flats only flat keys,
 * so a piece never mixes the two. Pass `chance` to fix how often (tests).
 */
export function offerKeyOrder(player: Player, random: Random, chance?: number, pool: readonly DrillNote[] = []): number | null {
  const keys = keysFor(player, pool);
  const often = chance ?? (keys.some((k) => setUnfinished(player, k)) ? KEY_ORDER_CHANCE_WITH_GIFTS : KEY_ORDER_CHANCE);
  if (!keys.length || random() >= often) return null;
  const weights = keys.map((k) => patronWeight(player, k));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < keys.length; i++) {
    r -= weights[i]!;
    if (r < 0) return keys[i]!;
  }
  return keys[keys.length - 1]!;
}

/** The keys an order can be in for a metal: sharps only for a metal of sharps, flats only for flats. */
export function keysFor(player: Player, pool: readonly DrillNote[] = []): number[] {
  const sharps = pool.some((n) => n.pitch.alter > 0);
  const flats = pool.some((n) => n.pitch.alter < 0);
  return keysReached(player).filter((k) => !(sharps && k < 0) && !(flats && k > 0));
}

/** The extra gold for an order in a key, by how the piece came out. */
export function keyOrderGold(quality: Quality): number {
  return quality === 'flawless' ? 40 : quality === 'fine' ? 30 : quality === 'tempered' ? 20 : quality === 'crude' ? 10 : 5;
}

/** Record an order done in a key: the gold, and any keys newly reached. */
export function recordKeyOrder(player: Player, quality: Quality): { gold: number; newKeys: number[] } {
  const before = new Set(keysReached(player));
  player.keyOrders = (player.keyOrders ?? 0) + 1;
  const gold = keyOrderGold(quality);
  player.gold += gold;
  return { gold, newKeys: keysReached(player).filter((k) => !before.has(k)) };
}


/**
 * The order, as the Forger offers it. The first order from a patron explains their mark, the key
 * signature (once only); after that it's just who it's for.
 */
export function keyOrderWords(key: number, first: boolean): string {
  const l = landOf(key);
  const pay = `Up to ${keyOrderGold('flawless')} gold extra.`;
  if (!first) return `${l.patron} ${l.one ? 'wants' : 'want'} this one. ${pay}`;
  return `${l.patron} ${l.one ? 'wants' : 'want'} this one. ${l.one ? 'Her' : 'Their'} smiths strike ${keyLetters(key)} ${key > 0 ? 'sharp' : 'flat'}: that's their mark, just after the clef, and nothing by the note will remind you. ${pay}`;
}

/** The notes a key changes, in its order: "every F", "every F and C", "every B, E and A". */
export function keyLetters(fifths: number): string {
  const order = (fifths > 0 ? ['F', 'C', 'G', 'D', 'A', 'E', 'B'] : ['B', 'E', 'A', 'D', 'G', 'C', 'F']).slice(0, Math.abs(fifths));
  return order.length === 1 ? `every ${order[0]}` : `every ${order.slice(0, -1).join(', ')} and ${order[order.length - 1]}`;
}

/** Patrons who have sent an order before (their mark explained). */
export const patronMet = (player: Player, key: number): boolean => (player.patrons ?? []).includes(key);

/** Mark a patron as met, once the pupil has seen their first order through. */
export function meetPatron(player: Player, key: number): void {
  if (!patronMet(player, key)) player.patrons = [...(player.patrons ?? []), key];
}

// ---- Defend the Village: raiders from the lands ----

/**
 * Whether a wave comes from one of the lands, and which: once a land's patron has sent orders,
 * every third wave on the roads past the village green comes from a land the pupil knows, turn and
 * turn about. Waves are numbered as ever; a land's wave pays a quarter more gold. The pupil can
 * also call out a land's raiders (`called`) for any wave on the roads, to seek that patron's gifts.
 */
export function waveLand(player: Player, roads: string, wave: number, called = 0): number {
  if (called && roads !== 'green' && keysReached(player).includes(called)) return called;
  const keys = keysReached(player);
  if (!keys.length || roads === 'green' || wave % 3 !== 0) return 0;
  return keys[(wave / 3 - 1) % keys.length]!;
}
