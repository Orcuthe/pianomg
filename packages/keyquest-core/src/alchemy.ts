import { DRILL_STYLES, NOTE_SETS, drillNote, parseNote, type DrillNote, type DrillSettings, type ItemResult, type StatsBook } from '@pianomg/drill-engine';
import type { Player } from './players.js';

/**
 * The Alchemy Lab: calm, untimed practice of each child's weakest notes, brewed into potions.
 * The notes are chosen for them: the ones they get wrong most, play slowest or haven't met for a
 * while, and both notes of a pair they keep mixing up. First-try accuracy sets the potion's
 * strength. Potions help a little in Defend the Village and at the Forge, and never read for the
 * child. Brewing is free; gold buys rare ingredients (a stronger potion), potions ready-made
 * (expensive), and more shelf space.
 *
 * Hands stay on the keys: before a battle or a hot forging the child chooses which potions to
 * take, and each is used by itself when it is needed (see `Satchel`). One not needed goes back on
 * the shelf.
 */

export type PotionId = 'clarity' | 'mending' | 'steady' | 'slowing';
export type Strength = 'weak' | 'good' | 'strong';
export type PotionPlace = 'siege' | 'forge';

export interface PotionKind {
  id: PotionId;
  name: string;
  /** What it does, in plain words; `{n}` is the amount for its strength. */
  about: string;
  where: readonly PotionPlace[];
  /** How much it does at each strength: strikes or seconds of light, breaches, keys, seconds. */
  amount: Record<Strength, number>;
  /** Gold for a good one, ready-made. */
  price: number;
  colour: string;
}

export const POTIONS: readonly PotionKind[] = [
  {
    id: 'clarity',
    name: 'Potion of clarity',
    about: 'Lights every landmark, the Cs too, even in a dark quench: for {n} strikes at the Forge, or {s} seconds in battle.',
    where: ['siege', 'forge'],
    amount: { weak: 4, good: 6, strong: 10 },
    price: 90,
    colour: '#f0c419',
  },
  {
    id: 'mending',
    name: 'Mending tonic',
    about: 'Repairs the tower: mends {n} of breach.',
    where: ['siege'],
    amount: { weak: 1, good: 1, strong: 2 },
    price: 120,
    colour: '#3fa96b',
  },
  {
    id: 'steady',
    name: 'Steady-hand elixir',
    about: 'At the Forge, {keys} no crack or dent.',
    where: ['forge'],
    amount: { weak: 1, good: 2, strong: 3 },
    price: 100,
    colour: '#4a7fd6',
  },
  {
    id: 'slowing',
    name: 'Slowing draught',
    about: 'Raiders stand still for {n} seconds.',
    where: ['siege'],
    amount: { weak: 5, good: 8, strong: 12 },
    price: 110,
    colour: '#9a5fd0',
  },
];

export const potionKind = (id: PotionId): PotionKind => POTIONS.find((p) => p.id === id)!;
export const isPotionId = (id: unknown): id is PotionId => POTIONS.some((p) => p.id === id);
const STRENGTHS: readonly Strength[] = ['weak', 'good', 'strong'];
export const isStrength = (s: unknown): s is Strength => STRENGTHS.includes(s as Strength);

export interface Potion {
  potion: PotionId;
  strength: Strength;
}

/** A potion's effect: strikes of light at the Forge; seconds of light in battle (three a strike). */
export const potionAmount = (p: Potion): number => potionKind(p.potion).amount[p.strength];
export const claritySeconds = (p: Potion): number => potionAmount(p) * 3;

export const STRENGTH_NAMES: Record<Strength, string> = { weak: 'Weak', good: 'Good', strong: 'Strong' };
export const potionName = (p: Potion): string => `${STRENGTH_NAMES[p.strength]} ${potionKind(p.potion).name.charAt(0).toLowerCase()}${potionKind(p.potion).name.slice(1)}`;
export const potionAbout = (p: Potion): string => {
  const n = potionAmount(p);
  return potionKind(p.potion)
    .about.replace('{keys}', n === 1 ? 'the next wrong key leaves' : `the next ${n} wrong keys leave`)
    .replace('{n} of breach', n === 1 ? 'one breach' : `${n} breaches`)
    .replace('{n}', String(n))
    .replace('{s}', String(claritySeconds(p)));
};

/** Ingredients in one brew: each a note dropped in the cauldron. */
export const BREW_LENGTH = 8;
/** Gold for a rare ingredient, which makes the brew a strength stronger. */
export const RARE_PRICE = 30;
/** Bottles a new shelf holds, and the gold for each extra space after it. */
export const SHELF_START = 3;
export const SHELF_PRICES: readonly number[] = [60, 120, 240];

/** Strength from first-try accuracy, and a strength more for a rare ingredient. */
export function brewStrength(accuracy: number, rare = false): Strength {
  const base = accuracy >= 0.95 ? 2 : accuracy >= 0.75 ? 1 : 0;
  return STRENGTHS[Math.min(2, base + (rare ? 1 : 0))]!;
}

export interface BrewPlan {
  /** The notes this brew works on, weakest first. */
  notes: DrillNote[];
  /** A pair the learner keeps mixing up, worked on together, if there is one. */
  mixup: [DrillNote, DrillNote] | null;
}

/**
 * The notes to brew with: the learner's weakest six, from every note they have met. A note
 * mixed up with another at least twice brings its partner in too. A new learner, with few notes
 * met, brews with the landmarks and their neighbours.
 */
export function planBrew(stats: StatsBook, now = Date.now()): BrewPlan {
  const met = stats
    .all()
    .filter((s) => s.seen > 0)
    .map((s) => {
      try {
        return parseNote(s.key);
      } catch {
        return null;
      }
    })
    .filter((n): n is DrillNote => !!n);
  const pool = met.length >= 4 ? met : NOTE_SETS.landmarksAndNeighbours();
  const notes = stats.weakest(pool, 6, now);
  let mixup: BrewPlan['mixup'] = null;
  for (const n of notes) {
    const worst = stats.confusionsFor(n.key)[0];
    if (!worst || worst.count < 2) continue;
    try {
      const partner = drillNote(parseNote(worst.played).pitch, n.clef);
      if (partner.key === n.key) continue;
      mixup = [n, partner];
      if (!notes.some((x) => x.key === partner.key)) notes.push(partner);
      break;
    } catch {
      continue;
    }
  }
  return { notes, mixup };
}

/** The drill for a brew: no clock, retries until found, weak notes and any mix-up most often. */
export function brewDrill(plan: BrewPlan, stats: StatsBook): DrillSettings {
  // A mix-up's two notes go in twice over, so they come round more.
  const pool = plan.mixup ? [...plan.notes, ...plan.mixup, ...plan.mixup] : plan.notes;
  return { ...DRILL_STYLES.accuracy, pool, selection: 'adaptive', stats, end: { items: BREW_LENGTH } };
}

/** First-try accuracy of a brew. */
export function brewAccuracy(results: readonly ItemResult[]): number {
  return results.length ? results.filter((r) => r.outcome === 'clean').length / results.length : 0;
}

// ---- The shelf and the shop ----

/** Room left on the shelf. */
export const shelfRoom = (player: Player): number => player.shelf - player.potions.length;

/** Put a potion on the shelf. False if the shelf is full. */
export function shelve(player: Player, potion: Potion): boolean {
  if (shelfRoom(player) <= 0) return false;
  player.potions.push({ ...potion });
  return true;
}

/** Buy a good potion, ready-made. False if there isn't the gold or the room. */
export function buyPotion(player: Player, id: PotionId): boolean {
  const price = potionKind(id).price;
  if (player.gold < price || shelfRoom(player) <= 0) return false;
  player.gold -= price;
  player.potions.push({ potion: id, strength: 'good' });
  return true;
}

/** Gold for the next shelf space, or null when the shelf is as big as it gets. */
export const shelfPrice = (player: Player): number | null => SHELF_PRICES[player.shelf - SHELF_START] ?? null;

export function buyShelf(player: Player): boolean {
  const price = shelfPrice(player);
  if (price === null || player.gold < price) return false;
  player.gold -= price;
  player.shelf++;
  return true;
}

/** Pay for a rare ingredient. False if there isn't the gold. */
export function buyRare(player: Player): boolean {
  if (player.gold < RARE_PRICE) return false;
  player.gold -= RARE_PRICE;
  return true;
}

/** Potions on the shelf that can be drunk in a place, with their places on the shelf. */
export function potionsFor(player: Player, place: PotionPlace): Array<Potion & { at: number }> {
  return player.potions.map((p, at) => ({ ...p, at })).filter((p) => potionKind(p.potion).where.includes(place));
}

/**
 * When each potion is needed, used by itself:
 * - clarity: at a wrong key, the lines light for a while;
 * - mending: when the tower is breached, one breach mended for each of its charges;
 * - steady hand: at a wrong key at the Forge, no crack, for each of its charges;
 * - slowing: when a raider comes close to the tower, they all stand still.
 */
export const WHEN_NEEDED: Record<PotionId, string> = {
  clarity: 'Lights up by itself at a wrong key.',
  mending: 'Mends the tower by itself when it is breached.',
  steady: 'Steadies your hand by itself at a wrong key.',
  slowing: 'Stops the raiders by itself when one comes close to the tower.',
};

/** Uses in one potion: steady hand and mending have one for each wrong key or breach; the others, one. */
export const chargesOf = (p: Potion): number => (p.potion === 'steady' || p.potion === 'mending' ? potionAmount(p) : 1);

/**
 * The potions taken into a battle or a forging. Each is used when it's needed: the bottle leaves
 * the shelf the first time, and its charges last the rest of the game. Potions never needed stay
 * on the shelf. `taken` must be the player's own potion objects, from `player.potions`.
 */
export class Satchel {
  private readonly charges = new Map<Potion, number>();

  constructor(
    private readonly player: Player,
    readonly taken: readonly Potion[],
  ) {}

  /** Whether a potion of this kind is still to hand. */
  has(kind: PotionId): boolean {
    return this.taken.some((p) => p.potion === kind && (this.charges.get(p) ?? 1) > 0);
  }

  /** Use a charge of a potion of this kind: the potion, for its strength, or null if none is left. */
  use(kind: PotionId): Potion | null {
    for (const p of this.taken) {
      if (p.potion !== kind) continue;
      let left = this.charges.get(p);
      if (left === undefined) {
        left = chargesOf(p);
        const at = this.player.potions.indexOf(p);
        if (at >= 0) this.player.potions.splice(at, 1);
      }
      if (left <= 0) continue;
      this.charges.set(p, left - 1);
      return p;
    }
    return null;
  }

  /** Uses left in a potion taken: all of them until it's first needed. */
  left(p: Potion): number {
    return this.charges.get(p) ?? chargesOf(p);
  }

  /** Potions opened in this game. */
  get used(): Potion[] {
    return this.taken.filter((p) => this.charges.has(p));
  }
}

/** Read saved potions back, keeping what is valid and what fits the shelf. */
export function parsePotions(data: unknown, shelf: number): Potion[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((p): p is Potion => !!p && isPotionId((p as Potion).potion) && isStrength((p as Potion).strength))
    .map((p) => ({ potion: p.potion, strength: p.strength }))
    .slice(0, shelf);
}
