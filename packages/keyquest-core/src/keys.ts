import { keyAlter, majorKeyName, type DrillNote, type Random } from '@pianomg/drill-engine';
import type { Quality } from './forge.js';
import type { Player } from './players.js';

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
 * more often. A metal of sharps takes only sharp keys, and one of flats only flat keys, so a piece
 * never mixes the two.
 */
export function offerKeyOrder(player: Player, random: Random, chance = KEY_ORDER_CHANCE, pool: readonly DrillNote[] = []): number | null {
  const sharps = pool.some((n) => n.pitch.alter > 0);
  const flats = pool.some((n) => n.pitch.alter < 0);
  const keys = keysReached(player).filter((k) => !(sharps && k < 0) && !(flats && k > 0));
  if (!keys.length || random() >= chance) return null;
  const weights = keys.map((k) => Math.abs(k));
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < keys.length; i++) {
    r -= weights[i]!;
    if (r < 0) return keys[i]!;
  }
  return keys[keys.length - 1]!;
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

/** What a key does, in a child's words: "every F is F♯", "every B and E is flat". */
export function keyRule(fifths: number): string {
  const letters = (['F', 'C', 'G', 'D', 'A', 'E', 'B'] as const).filter((s) => keyAlter(fifths, s) !== 0);
  const order = fifths > 0 ? letters : [...letters].sort((a, b) => 'BEADGCF'.indexOf(a) - 'BEADGCF'.indexOf(b));
  if (order.length === 1) return `every ${order[0]} is ${order[0]}${fifths > 0 ? '♯' : '♭'}`;
  return `every ${order.slice(0, -1).join(', ')} and ${order[order.length - 1]} is ${fifths > 0 ? 'sharp' : 'flat'}`;
}

/** The order, as the Forger offers it. */
export const keyOrderWords = (fifths: number, quality = 'fine' as Quality): string =>
  `An order has come in for this piece in ${majorKeyName(fifths)}: ${keyRule(fifths)}. The key signature at the start of the stave says so, and no sign by the note will remind you. Up to ${keyOrderGold('flawless')} gold extra (${keyOrderGold(quality)} for a Fine piece).`;
