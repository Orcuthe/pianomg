import { journeyProgress } from './journey.js';
import { mineProgress } from './mine.js';
import type { Player } from './players.js';
import { magicLevel } from './spells.js';

/**
 * The Market: clothes and accessories for the pupil's hero, bought with gold or earned. Purely for
 * looks: nothing here makes a game easier, so the Forge's weapons, armour and special items keep
 * their worth. An outfit is worn over the hero's own clothes (the villager's), and a bag, a trinket
 * and a light beside it; the best forged weapon and armour are shown too.
 */

export type Slot = 'outfit' | 'bag' | 'trinket' | 'light';

/** What earns an item that can't be bought: a kind of practice done well. */
export interface Earned {
  /** For the shop card: what it takes, in a child's words. */
  how: string;
  test: (player: Player) => boolean;
}

export interface Ware {
  id: string;
  slot: Slot;
  name: string;
  /** The picture's name in the art folder. */
  art: string;
  /** The part of the hero's picture library worn (art/hero/hero.json); none for the villager's own clothes. */
  look?: string;
  /** Gold, for things bought. */
  price?: number;
  /** For things earned. */
  earned?: Earned;
}

const anyStage = (progress: (route: 'fields' | 'valley' | 'hills', hand: 'right' | 'left') => { stage: number }, stage: number) =>
  (['fields', 'valley', 'hills'] as const).some((r) => (['right', 'left'] as const).some((h) => progress(r, h).stage >= stage));

export const WARES: readonly Ware[] = [
  // Outfits, at the tailor's, cheapest first; the villager's tunic is everyone's to start.
  { id: 'villager', slot: 'outfit', name: "Villager's tunic", art: 'hero-villager', price: 0 },
  { id: 'traveller', slot: 'outfit', name: "Traveller's cloak", art: 'hero-traveller', look: 'outfits4-4', price: 80 },
  { id: 'ranger', slot: 'outfit', name: "Ranger's greens", art: 'hero-ranger', look: 'outfits1-2', price: 200 },
  { id: 'apprentice', slot: 'outfit', name: "Apprentice's doublet", art: 'hero-apprentice', look: 'outfits3-4', price: 350 },
  { id: 'squire', slot: 'outfit', name: "Squire's tabard", art: 'hero-squire', look: 'outfits1-5', price: 600 },
  { id: 'noble', slot: 'outfit', name: 'Noble finery', art: 'hero-noble', look: 'outfits1-3', price: 1200 },
  {
    id: 'mage',
    slot: 'outfit',
    name: "Mage's robes",
    art: 'hero-mage',
    look: 'outfits1-4',
    earned: { how: 'Earned by becoming an Initiate at the Mage’s Tower', test: (p) => magicLevel(p).points >= 3 },
  },
  {
    id: 'miner',
    slot: 'outfit',
    name: "Miner's gear",
    art: 'hero-miner',
    look: 'outfits8-5',
    earned: { how: 'Earned by reaching stage 3 on the Mine Rails', test: (p) => anyStage((r, h) => mineProgress(p, r, h), 3) },
  },
  {
    id: 'bard',
    slot: 'outfit',
    name: "Bard's motley",
    art: 'hero-bard',
    look: 'outfits7-4',
    earned: { how: 'Earned by reaching stage 3 with the band at the Tavern', test: (p) => anyStage((r, h) => journeyProgress(p, r, h), 3) },
  },
  // Accessories, at the trinket stall.
  { id: 'satchel', slot: 'bag', name: 'Satchel', art: 'acc-satchel', price: 50 },
  { id: 'pack', slot: 'bag', name: "Explorer's pack", art: 'acc-pack', look: 'back-pack', price: 150 },
  { id: 'coin', slot: 'trinket', name: 'Lucky coin', art: 'acc-coin', price: 40 },
  { id: 'pendant', slot: 'trinket', name: 'Silver pendant', art: 'acc-pendant', price: 120 },
  { id: 'dragonscale', slot: 'trinket', name: 'Dragon-scale charm', art: 'acc-dragonscale', price: 300 },
  { id: 'lantern', slot: 'light', name: 'Lantern', art: 'acc-lantern', look: 'items1-1', price: 90 },
  {
    id: 'minerslamp',
    slot: 'light',
    name: "Miner's lamp",
    art: 'acc-minerslamp',
    look: 'hats1-3',
    earned: { how: 'Earned by reaching stage 4 on the Mine Rails', test: (p) => anyStage((r, h) => mineProgress(p, r, h), 4) },
  },
];

export const ware = (id: string): Ware | undefined => WARES.find((w) => w.id === id);

/** What the hero owns and wears. */
export interface Wardrobe {
  owned: string[];
  /** What's worn in each slot (an outfit always; the others may be empty). */
  wearing: Partial<Record<Slot, string>>;
}

/** The hero's wardrobe, starting in the villager's tunic. */
export function wardrobe(player: Player): Wardrobe {
  if (!player.wardrobe) player.wardrobe = { owned: ['villager'], wearing: { outfit: 'villager' } };
  return player.wardrobe;
}

export const owns = (player: Player, id: string): boolean => wardrobe(player).owned.includes(id);

/** Hand over anything newly earned, and say what it was (to tell the pupil). */
export function collectEarned(player: Player): Ware[] {
  const w = wardrobe(player);
  const now = WARES.filter((x) => x.earned && !w.owned.includes(x.id) && x.earned.test(player));
  w.owned.push(...now.map((x) => x.id));
  return now;
}

export type BuyResult = 'bought' | 'owned' | 'short' | 'not for sale';

/** Buy something, and put it on. */
export function buy(player: Player, id: string): BuyResult {
  const x = ware(id);
  if (!x || x.price === undefined) return 'not for sale';
  if (owns(player, id)) return 'owned';
  if (player.gold < x.price) return 'short';
  player.gold -= x.price;
  wardrobe(player).owned.push(id);
  wear(player, id);
  return 'bought';
}

/** Put on something owned; wearing an accessory again takes it off (an outfit is always worn). */
export function wear(player: Player, id: string): void {
  const x = ware(id);
  if (!x || !owns(player, id)) return;
  const w = wardrobe(player);
  if (x.slot !== 'outfit' && w.wearing[x.slot] === id) delete w.wearing[x.slot];
  else w.wearing[x.slot] = id;
}

/** What's worn in a slot. */
export function worn(player: Player, slot: Slot): Ware | undefined {
  const id = wardrobe(player).wearing[slot];
  return id ? ware(id) : undefined;
}

/** A saved wardrobe, checked: only known wares, only owned ones worn, an outfit always. */
export function parseWardrobe(data: unknown): Wardrobe | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as { owned?: unknown; wearing?: unknown };
  const owned = Array.isArray(d.owned) ? [...new Set(d.owned.filter((id): id is string => typeof id === 'string' && !!ware(id)))] : [];
  if (!owned.includes('villager')) owned.unshift('villager');
  const wearing: Partial<Record<Slot, string>> = {};
  if (d.wearing && typeof d.wearing === 'object')
    for (const [slot, id] of Object.entries(d.wearing as Record<string, unknown>))
      if (typeof id === 'string' && owned.includes(id) && ware(id)?.slot === slot) wearing[slot as Slot] = id;
  if (!wearing.outfit) wearing.outfit = 'villager';
  return { owned, wearing };
}
