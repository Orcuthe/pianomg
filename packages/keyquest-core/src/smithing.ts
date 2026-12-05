import type { ItemResult } from '@pianomg/drill-engine';
import {
  BLUEPRINTS,
  METALS,
  QUALITY_NAMES,
  TIERS,
  TIER_ORDER,
  blueprint,
  heldBlueprints,
  ingotCost,
  listOfKind,
  metal,
  metalSuits,
  openBlueprints,
  opensNext,
  scrapCost,
  skilledFor,
  type Blueprint,
  type BlueprintId,
  type ForgeChoice,
  type Item,
  type ItemKind,
  type MetalId,
  type Quality,
} from './forge.js';
import type { Player } from './players.js';

/**
 * How a smith gets on at the Forge, in the Master Forger's terms.
 *
 * Practice (cold forging) has no clock and makes nothing: it asks only for the right notes. A
 * practice passes when it is perfect: every note right first time. Armour is more notes, so a
 * practice of armour allows a slip for every twelve. Passes open the fire:
 * - each metal opens for hot forging after three passing practices in it (any items); copper,
 *   the way in, after one;
 * - each item opens after one passing practice of it (in any metal).
 * Hot forging makes the item, and uses ingots; reforging makes it again, to beat the best. A
 * Flawless forging opens the master forge for that item.
 */

/** Passing practices that open a metal for hot forging. */
export const passesNeeded = (id: MetalId): number => (id === 'copper' ? 1 : 3);

/** Slips a practice can have and still pass: none, or one for every twelve notes of armour. */
export function slipsAllowed(kind: ItemKind, notes: number): number {
  return kind === 'armour' ? Math.floor(notes / 12) : 0;
}

export interface PracticeResult {
  passed: boolean;
  notes: number;
  slips: number;
  allowed: number;
}

/** Whether a practice passed: every note right first time (or nearly, for armour). */
export function judgePractice(kind: ItemKind, results: readonly ItemResult[]): PracticeResult {
  const notes = results.reduce((n, r) => n + r.notes.length, 0);
  const slips = results.reduce((n, r) => n + new Set(r.wrong.map((w) => w.noteIndex)).size, 0);
  const allowed = slipsAllowed(kind, notes);
  return { passed: notes > 0 && slips <= allowed, notes, slips, allowed };
}

/** Record a finished practice. Returns what it opened. */
export function recordPractice(player: Player, choice: Pick<ForgeChoice, 'blueprint' | 'metal'>, result: PracticeResult): { metalOpened: boolean; itemOpened: boolean } {
  if (!result.passed) return { metalOpened: false, itemOpened: false };
  const wasMetal = metalOpen(player, choice.metal);
  const wasItem = itemPractised(player, choice.blueprint);
  player.practice.metals[choice.metal] = (player.practice.metals[choice.metal] ?? 0) + 1;
  if (!player.practice.items.includes(choice.blueprint)) player.practice.items.push(choice.blueprint);
  return { metalOpened: !wasMetal && metalOpen(player, choice.metal), itemOpened: !wasItem };
}

/** Passing practices in a metal so far (anything already hot-forged in it counts as passed). */
export function metalPasses(player: Player, id: MetalId): number {
  const made = player.inventory.some((i) => i.metal === id && i.hot !== false);
  return Math.max(player.practice.metals[id] ?? 0, made ? passesNeeded(id) : 0);
}
export const metalOpen = (player: Player, id: MetalId): boolean => metalPasses(player, id) >= passesNeeded(id);
/** Whether an item has had its passing practice (or has been made already). */
export const itemPractised = (player: Player, id: BlueprintId): boolean => player.practice.items.includes(id) || player.inventory.some((i) => i.blueprint === id);

// ---- The best of each item ----

const RANK: Record<Quality, number> = { cracked: 0, crude: 1, tempered: 2, fine: 3, flawless: 4 };

/** The best one of an item made: master-forged first, then by quality, then power. */
export function bestOf(player: Player, id: BlueprintId): Item | null {
  let best: Item | null = null;
  for (const i of player.inventory) {
    if (i.blueprint !== id) continue;
    if (!best) best = i;
    else {
      const a = [i.master ? 1 : 0, RANK[i.quality], i.power];
      const b = [best.master ? 1 : 0, RANK[best.quality], best.power];
      if (a[0]! > b[0]! || (a[0] === b[0] && (a[1]! > b[1]! || (a[1] === b[1] && a[2]! > b[2]!)))) best = i;
    }
  }
  return best;
}

/** The master forge opens for an item once it has been forged Flawless. */
export const masterOpen = (player: Player, id: BlueprintId): boolean => player.inventory.some((i) => i.blueprint === id && i.quality === 'flawless');

// ---- What the Master Forger asks ----

export interface Check {
  label: string;
  done: boolean;
}

/** What it takes to open a locked item: its blueprint, and the skill (the one before it, Fine). */
export function unlockChecks(player: Player, id: BlueprintId): Check[] {
  const list = listOfKind(blueprint(id).kind);
  const i = list.findIndex((b) => b.id === id);
  if (i <= 0) return [];
  const before = list[i - 1]!;
  const held = heldBlueprints(player).has(id);
  return [
    { label: held ? 'Blueprint in hand' : `Blueprint: ${Math.min(player.scraps, scrapCost(id))} of ${scrapCost(id)} scraps`, done: held },
    { label: `A Fine ${before.name.toLowerCase()}, hot-forged`, done: skilledFor(player, id) },
  ];
}

/** What hot forging an item in a metal needs, as a checklist. */
export function hotChecks(player: Player, id: BlueprintId, metalId: MetalId): Check[] {
  const m = metal(metalId);
  const suits = metalSuits(id, metalId);
  const passes = metalPasses(player, metalId);
  const need = passesNeeded(metalId);
  const have = player.metals[metalId] ?? 0;
  const cost = ingotCost(id);
  return [
    ...(suits.ok ? [] : [{ label: suits.why, done: false }]),
    { label: `Perfect practices in ${m.name.toLowerCase()}: ${Math.min(passes, need)} of ${need}`, done: passes >= need },
    { label: `A perfect practice of the ${blueprint(id).name.toLowerCase()}`, done: itemPractised(player, id) },
    { label: `${cost} ${m.name.toLowerCase()} ${cost === 1 ? 'ingot' : 'ingots'} (you have ${have})`, done: have >= cost },
  ];
}

/** What a master forging needs. */
export function masterChecks(player: Player, id: BlueprintId, metalId: MetalId): Check[] {
  const hot = hotChecks(player, id, metalId);
  return [{ label: `A Flawless ${blueprint(id).name.toLowerCase()}`, done: masterOpen(player, id) }, ...hot.filter((c) => !c.label.startsWith('A perfect practice'))];
}

export const allDone = (checks: readonly Check[]): boolean => checks.every((c) => c.done);

// ---- The rack ----

export type RackState = 'forged' | 'ready' | 'locked' | 'mystery';

export interface RackSlot {
  blueprint: Blueprint;
  state: RackState;
  best: Item | null;
}

/** Mystery tiers shown beyond the next one: silhouettes to wonder at. */
export const MYSTERY_TIERS = 2;

/**
 * The rack for a kind, by tier: one slot per item. Tiers with anything open show in full, the next
 * one locked with what it needs, the couple after that as silhouettes, and the rest not at all.
 */
export function rack(player: Player, kind: ItemKind): { tiers: Array<{ name: string; slots: RackSlot[] }>; hidden: number } {
  const open = openBlueprints(player);
  const tiers = TIER_ORDER[kind];
  const lastOpen = Math.max(0, ...tiers.map((t, i) => (listOfKind(kind).some((b) => b.tier === t && open.has(b.id)) ? i : 0)));
  const out: Array<{ name: string; slots: RackSlot[] }> = [];
  let hidden = 0;
  tiers.forEach((t, i) => {
    const items = listOfKind(kind).filter((b) => b.tier === t);
    if (i > lastOpen + 1 + MYSTERY_TIERS) {
      hidden += items.length;
      return;
    }
    out.push({
      name: i > lastOpen + 1 ? '???' : TIERS[t].name,
      slots: items.map((b) => {
        const best = bestOf(player, b.id);
        const state: RackState = best ? 'forged' : open.has(b.id) ? 'ready' : i > lastOpen + 1 ? 'mystery' : 'locked';
        return { blueprint: b, state, best };
      }),
    });
  });
  return { tiers: out, hidden };
}

/** Forged, ready and total, for a door's caption. */
export function rackCount(player: Player, kind: ItemKind): { forged: number; ready: number; total: number } {
  const list = listOfKind(kind);
  const open = openBlueprints(player);
  const forged = list.filter((b) => bestOf(player, b.id)).length;
  return { forged, ready: list.filter((b) => open.has(b.id) && !bestOf(player, b.id)).length, total: list.length };
}

// ---- Special items at work ----

export interface Charms {
  /** Extra share of gold, scraps and finer metal: 0 to 0.5. */
  gold: number;
  scraps: number;
  prospect: number;
  /** Traversal: a missed note counts as a stumble. */
  hook: boolean;
}

/** What the special items made are doing: the best of each, stronger the finer it is. */
export function charms(player: Player): Charms {
  const bonus = (id: BlueprintId) => {
    const best = bestOf(player, id);
    return best ? Math.max(0.05, Math.min(0.5, best.power / 60)) : 0;
  };
  return { gold: bonus('ringoffortune'), scraps: bonus('magpieamulet'), prospect: bonus('prospectorscharm'), hook: !!bestOf(player, 'grapplinghook') };
}

/** Gold with the ring of fortune's share added. */
export const withFortune = (gold: number, c: Charms): number => Math.round(gold * (1 + c.gold));

