import { keysReached, landOf } from './keys.js';
import type { Player } from './players.js';

/**
 * Patrons' gifts. Each land's patron rewards work in their key with a set of clothes and armour,
 * a piece at a time (ten of them): the first after one piece of work in the key, then at widening
 * gaps, the crown last. Work in a key is an order for that patron at the Forge, or a wave of that land's raiders
 * beaten off (or fought to the end) in Defend the Village. Nothing else counts: the sets reward the
 * key. The pupil can seek a patron's work: ask for their order at the Forge, or call out their
 * raiders in Defend the Village.
 */

/** Work in a key done before each piece arrives, in order: the crown after 45. */
export const GIFT_STEPS = [1, 3, 6, 10, 14, 19, 25, 31, 38, 45] as const;

/** Where a gift is worn (as in the hero's pictures). */
export type GiftPlace = 'head' | 'chest' | 'arms' | 'legs' | 'cloak';
export const GIFT_PLACES: readonly GiftPlace[] = ['head', 'cloak', 'chest', 'arms', 'legs'];

export interface Gift {
  id: string;
  key: number;
  /** The hero's picture. */
  look: string;
  place: GiftPlace;
  name: string;
  /** Work in the key it takes. */
  after: number;
}

/** Each land's set, by the pictures' sheet number, with its name for the land and its cap. */
const SETS: Record<number, { sheet: number; of: string; cap: string }> = {
  1: { sheet: 6, of: 'Glacierholm', cap: 'fur cap' },
  [-1]: { sheet: 7, of: 'Fenland', cap: 'woven circlet' },
  2: { sheet: 8, of: 'Dragonspire', cap: 'rune circlet' },
  [-2]: { sheet: 9, of: 'Brinehaven', cap: "captain's cap" },
  3: { sheet: 10, of: 'Aerie', cap: 'winged cap' },
  [-3]: { sheet: 11, of: 'Evenmere', cap: 'moon circlet' },
};

/** The pieces, in the order they're given: the picture, where it's worn and what it's called. */
const PIECES: readonly [(n: number) => string, GiftPlace, string][] = [
  [(n) => `hat${n}-4`, 'head', ''],
  [(n) => `cloak${n}-2`, 'cloak', 'hooded cloak'],
  [(n) => `hat${n}-6`, 'head', 'mask'],
  [(n) => `hat${n}-1`, 'head', 'helm'],
  [(n) => `chest${n}-1`, 'chest', 'breastplate'],
  [(n) => `arms${n}-1`, 'arms', 'arm guards'],
  [(n) => `legs${n}-1`, 'legs', 'leg guards'],
  [(n) => `hat${n}-2`, 'head', 'visored helm'],
  [(n) => `hat${n}-3`, 'head', 'plumed helm'],
  [(n) => `hat${n}-7`, 'head', 'crown'],
];

/** A land's set, in the order it's given. */
export function giftsOf(key: number): Gift[] {
  const s = SETS[key];
  if (!s) return [];
  return PIECES.map(([look, place, name], i) => ({ id: `${key}:${i}`, key, look: look(s.sheet), place, name: `${s.of} ${name || s.cap}`, after: GIFT_STEPS[i]! }));
}

export const ALL_GIFTS: readonly Gift[] = [1, -1, 2, -2, 3, -3].flatMap(giftsOf);
export const giftById = (id: string): Gift | undefined => ALL_GIFTS.find((g) => g.id === id);

/** Work done in a key so far. */
export const keyWork = (player: Player, key: number): number => player.gifts?.work[String(key)] ?? 0;

/** The gifts the pupil has had. */
export const giftsHad = (player: Player): Gift[] => ALL_GIFTS.filter((g) => keyWork(player, g.key) >= g.after);

/** The next gift from a patron, and the work still to do for it; null once the set is complete. */
export function nextGift(player: Player, key: number): { gift: Gift; more: number } | null {
  const done = keyWork(player, key);
  const gift = giftsOf(key).find((g) => g.after > done);
  return gift ? { gift, more: gift.after - done } : null;
}

/** Whether a patron still has gifts to give. */
export const setUnfinished = (player: Player, key: number): boolean => nextGift(player, key) !== null;

/** Record a piece of work in a key: the gifts it brings, if any. */
export function recordKeyWork(player: Player, key: number): Gift[] {
  if (!SETS[key]) return [];
  const gifts = (player.gifts ??= { work: {}, worn: {} });
  const before = keyWork(player, key);
  gifts.work[String(key)] = before + 1;
  return giftsOf(key).filter((g) => g.after === before + 1);
}

/** The words for a gift, and for what's next, after work in a key. */
export function giftWords(player: Player, key: number, got: Gift[]): string[] {
  const l = landOf(key);
  const lines = got.map((g) => `${l.mark} ${l.patron} ${l.one ? 'sends' : 'send'} you a gift: ${aOrAn(g.name)}! Wear it at the mirror.`);
  const next = nextGift(player, key);
  if (!next) {
    if (got.length) lines.push(`That's the whole ${giftsOf(key)[0]!.name.split(' ')[0]} set.`);
  } else lines.push(`${next.more === 1 ? 'One more piece of work' : `${next.more} more pieces of work`} in their mark for the next gift.`);
  return lines;
}
const aOrAn = (name: string) => (/^[AEIOU]/i.test(name) ? `an ${name}` : `a ${name}`);

/** What the hero wears from the gifts, by place: only gifts the pupil has had. */
export function giftsWorn(player: Player): Partial<Record<GiftPlace, string>> {
  const had = new Set(giftsHad(player).map((g) => g.id));
  const out: Partial<Record<GiftPlace, string>> = {};
  for (const [place, id] of Object.entries(player.gifts?.worn ?? {})) if (id && had.has(id) && giftById(id)?.place === place) out[place as GiftPlace] = id;
  return out;
}

/** Put a gift on (in its place, instead of what was there) or take it off. */
export function wearGift(player: Player, id: string, on = true): void {
  const g = giftById(id);
  if (!g) return;
  const gifts = (player.gifts ??= { work: {}, worn: {} });
  if (on) {
    gifts.worn[g.place] = id;
    // A forged piece in the same place comes off (armour.ts).
    const place = ({ head: 'head', chest: 'body', arms: 'arms', legs: 'legs' } as const)[g.place as 'head'];
    if (place && player.armour?.[place]) delete player.armour[place];
  }
  else if (gifts.worn[g.place] === id) delete gifts.worn[g.place];
}

/** Bring saved gifts up to date: counts by key, and what's worn by place. */
export function parseGifts(raw: unknown): Player['gifts'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { work?: unknown; worn?: unknown };
  const work: Record<string, number> = {};
  if (r.work && typeof r.work === 'object')
    for (const [k, v] of Object.entries(r.work)) if (SETS[Number(k)] && typeof v === 'number' && v > 0) work[k] = Math.floor(v);
  const worn: Partial<Record<GiftPlace, string>> = {};
  if (r.worn && typeof r.worn === 'object')
    for (const [k, v] of Object.entries(r.worn)) if (GIFT_PLACES.includes(k as GiftPlace) && typeof v === 'string' && giftById(v)?.place === k) worn[k as GiftPlace] = v;
  return Object.keys(work).length || Object.keys(worn).length ? { work, worn } : undefined;
}

// ---- Seeking a patron's work ----

/**
 * Patrons the pupil can seek work from: lands reached whose sets aren't finished, newest first so
 * a freshly opened land is at hand. (A complete set's patron still sends orders, just not sought.)
 */
export const patronsToSeek = (player: Player): number[] => keysReached(player).filter((k) => setUnfinished(player, k)).reverse();

/**
 * How often the Forger has an order in a key: more often while any reached patron still has gifts
 * to give (so the sets keep coming), as before once every set is complete.
 */
export const KEY_ORDER_CHANCE_WITH_GIFTS = 0.6;

/** Weights for which patron's order comes up: twice as likely for a patron with gifts still to give. */
export function patronWeight(player: Player, key: number): number {
  return Math.abs(key) * (setUnfinished(player, key) ? 2 : 1);
}
