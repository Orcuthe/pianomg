import { parseWardrobe, type Wardrobe } from './market.js';
import { parseLook, type Look } from './hero.js';
import { parseGifts } from './gifts.js';
import { parseArmour } from './armour.js';
import { BLUEPRINTS, METALS, blueprint, ingotCost, isBlueprint, isMetal, itemName, nextToPiece, scrapCost, type ArmourPlace, type BlueprintId, type ForgeChoice, type ForgingRecord, type Item, type MetalId } from './forge.js';
import { better } from './smithing.js';
import { parseJourneys, type JourneyProgress } from './journey.js';
import { parseRhythmProgress, type RhythmProgress } from './rhythm.js';
import { parseSpellbook, type SpellRecord } from './spells.js';
import { parseMines } from './mine.js';
import { SHELF_PRICES, SHELF_START, parsePotions, type Potion } from './alchemy.js';
import { ROADS, type RoadsId, type SiegeChoice, type SiegeRewards } from './siege.js';
import { parseDashBests, type DashBest } from './dash.js';

/**
 * Players and their saved progress: one record per child on a shared tablet. Plain JSON, so the
 * app can keep it in local storage; `parseSave` checks anything read back and drops what it can't use.
 */

export interface Player {
  id: string;
  name: string;
  /** Inside PianOMG: the pupil this player is (their id there). */
  pupil?: string;
  created: number;
  /** Note records, as `StatsBook.toJSON()` gives them. */
  stats: unknown[];
  inventory: Item[];
  /** The player's last choices, so screens open where they left off. */
  choices: Record<string, string | boolean>;
  gold: number;
  /** Blueprint scraps collected and not yet used. */
  scraps: number;
  /** Blueprints pieced together from scraps. */
  opened: BlueprintId[];
  /** The highest wave held on each road. */
  waves: Partial<Record<RoadsId, number>>;
  /** Best Key Dash time and stars on each level. */
  /** Best dashes, by level, and by level in a key (see `dashBestId`). */
  dash: Partial<Record<string, DashBest>>;
  /** Ingots in hand, by metal: raiders carry them, and hot forging uses them. */
  metals: Partial<Record<MetalId, number>>;
  /** Metals come across so far, in the order found: these can be practised. */
  found: MetalId[];
  /** Potions on the shelf, and how many bottles the shelf holds. */
  potions: Potion[];
  shelf: number;
  /** The Tavern's tunes (journeys): each one's stage and tempo, by route and hand. */
  journeys: Record<string, JourneyProgress>;
  /** The Golem Yard (saved as `caves`, from when it was the Crystal Caves): the rhythm stage and tempo reached. */
  caves?: RhythmProgress;
  /** Stones the golem has laid in the village wall. */
  wall?: number;
  /** The Mage's Tower: spells begun and learnt, each with how far it has got. */
  spells?: SpellRecord[];
  /** The Mine Rails: each seam's stage and tempo, by seam and hand. */
  mines?: Record<string, JourneyProgress>;
  /** Ore and gems brought up from the mine: what the Forge needs for unique weapons. */
  ore?: number;
  gems?: number;
  /** Orders done in a key at the Forge: enough of them brings the next keys. */
  keyOrders?: number;
  /** Patrons met at the Forge (by key): their mark has been explained. */
  patrons?: number[];
  /** Patrons' gifts (gifts.ts): work done in each key, and what's worn. */
  gifts?: { work: Record<string, number>; worn: Partial<Record<'head' | 'chest' | 'arms' | 'legs' | 'cloak', string>> };
  /** The Forge's armour worn (armour.ts), by place: the blueprint, so the best of it on the rack. */
  armour?: Partial<Record<ArmourPlace, BlueprintId>>;
  /** The hero's clothes and accessories, from the Market. */
  wardrobe?: Wardrobe;
  /** How the hero looks: chosen at the hero's mirror. */
  look?: Look;
  /** Every hot forging, kept when pieces are sold or smelted. */
  history: ForgingRecord[];
  /** Passing practices at the Forge: by metal, and the items practised perfectly. */
  practice: { metals: Partial<Record<MetalId, number>>; items: BlueprintId[] };
}

const shelfOf = (n: unknown): number => (typeof n === 'number' && n >= SHELF_START ? Math.min(SHELF_START + SHELF_PRICES.length, Math.floor(n)) : SHELF_START);

/** What every new smith starts with: enough copper for a first few pieces. */
export const STARTING_METAL: Partial<Record<MetalId, number>> = { copper: 4 };

export interface Save {
  /** 2 from the fourteen metals; version 1 saves are brought up to date as they're read. */
  version: 2;
  players: Player[];
  current: string | null;
}

export const emptySave = (): Save => ({ version: 2, players: [], current: null });

export class PlayerNameError extends Error {}

/** Add a player. Names are trimmed, up to 20 characters, and must be different from the others. */
export function addPlayer(save: Save, name: string, now = Date.now(), stats: unknown[] = []): Player {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 20);
  if (!clean) throw new PlayerNameError('Type a name first.');
  if (save.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new PlayerNameError(`There's already a player called ${clean}.`);
  const player: Player = { id: `${now.toString(36)}-${save.players.length}`, name: clean, created: now, stats, inventory: [], choices: {}, gold: 0, scraps: 0, opened: [], waves: {}, dash: {}, metals: { ...STARTING_METAL }, found: ['copper'], potions: [], shelf: SHELF_START, journeys: {}, practice: { metals: {}, items: [] }, history: [] };
  save.players.push(player);
  save.current = player.id;
  return player;
}

export function currentPlayer(save: Save): Player | null {
  return save.players.find((p) => p.id === save.current) ?? null;
}

export function removePlayer(save: Save, id: string): void {
  save.players = save.players.filter((p) => p.id !== id);
  if (save.current === id) save.current = null;
}

const QUALITIES = new Set(['cracked', 'crude', 'tempered', 'fine', 'flawless']);
const EDGES = new Set(['balanced', 'razor-honed', 'masterwork']);

function isItem(x: unknown): x is Item {
  const i = x as Item;
  return (
    !!i &&
    typeof i === 'object' &&
    typeof i.id === 'string' &&
    typeof i.name === 'string' &&
    typeof i.power === 'number' &&
    BLUEPRINTS.some((b) => b.id === i.blueprint) &&
    METALS.some((m) => m.id === i.metal) &&
    QUALITIES.has(i.quality) &&
    (i.edge === null || EDGES.has(i.edge))
  );
}

/** Keep only known keys with whole, non-negative counts. */
function countsFor<K extends string>(data: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  if (!data || typeof data !== 'object') return out;
  for (const k of keys) {
    const v = (data as Record<string, unknown>)[k];
    if (typeof v === 'number' && v > 0) out[k] = Math.floor(v);
  }
  return out;
}

/**
 * Blueprints renamed: the shiv and the utility knife are now the belt knife and the seax; armour
 * left out of the sets (31 December 2026) becomes the nearest piece in the same tier.
 */
const RENAMED: Record<string, BlueprintId> = { shiv: 'beltknife', utilityknife: 'seax', nasalhelm: 'skullcap', gorget: 'studdedjerkin', pauldrons: 'breastplate', halfplate: 'fullplate' };
const renamedArmour = (raw: unknown): unknown => (raw && typeof raw === 'object' ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, renamed(v)])) : raw);
const renamed = (id: unknown): unknown => (typeof id === 'string' && id in RENAMED ? RENAMED[id] : id);

function parsePractice(data: unknown): Player['practice'] {
  const d = (data && typeof data === 'object' ? data : {}) as { metals?: unknown; items?: unknown };
  return {
    metals: d.metals && typeof d.metals === 'object' ? countsFor(d.metals, METALS.map((m) => m.id)) : {},
    items: Array.isArray(d.items) ? d.items.map(renamed).filter(isBlueprint) : [],
  };
}

function parseHistory(data: unknown): ForgingRecord[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((r) => (r && typeof r === 'object' ? { ...(r as ForgingRecord), blueprint: renamed((r as ForgingRecord).blueprint) as BlueprintId } : null))
    .filter((r): r is ForgingRecord => !!r && isBlueprint(r.blueprint) && isMetal(r.metal) && typeof r.quality === 'string')
    .map((r) => ({ blueprint: r.blueprint, metal: r.metal, quality: r.quality, ...(r.master ? { master: true } : {}) }));
}

/**
 * Saves from before the rack held one of each: everything made goes in the record, the best of
 * each item stays on the rack, and the rest are smelted down for their metal.
 */
function oneOfEach(player: Player, hadHistory: boolean) {
  if (!hadHistory) player.history = player.inventory.map((i) => ({ blueprint: i.blueprint, metal: i.metal, quality: i.quality, ...(i.master ? { master: true } : {}) }));
  const best = new Map<BlueprintId, Item>();
  for (const i of player.inventory) {
    const held = best.get(i.blueprint);
    if (!held || better(i, held)) best.set(i.blueprint, i);
  }
  for (const i of player.inventory) {
    if (best.get(i.blueprint) === i) continue;
    player.metals[i.metal] = (player.metals[i.metal] ?? 0) + Math.ceil(ingotCost(i.blueprint) / 2);
  }
  player.inventory = player.inventory.filter((i) => best.get(i.blueprint) === i);
}

/** Version 1's three metals, as the fourteen name them: iron and the two staves. */
const OLD_METALS: Record<string, MetalId> = { iron: 'softiron', silver: 'bronze', bronze: 'wroughtiron' };

/** Bring a version 1 item up to date: the new names for its metal, and its name to match. */
function migrateItem(x: unknown): unknown {
  const i = x as Partial<Item> | null;
  if (!i || typeof i !== 'object' || typeof i.metal !== 'string' || !(i.metal in OLD_METALS)) return x;
  const moved = { ...i, metal: OLD_METALS[i.metal]! } as Item;
  return isItem(moved) ? { ...moved, name: itemName(moved) } : x;
}

function renameItem(i: Item): Item {
  const moved = { ...i, blueprint: RENAMED[i.blueprint]! };
  return { ...moved, name: itemName(moved) };
}

/** Read a save back, keeping what is valid. Anything unreadable gives an empty save. */
export function parseSave(data: unknown): Save {
  const d = data as (Partial<Omit<Save, 'version'>> & { version?: number }) | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.players)) return emptySave();
  const old = d.version !== 2;
  const players: Player[] = [];
  for (const p of d.players as Array<Partial<Omit<Player, 'scraps'>> & { scraps?: unknown }>) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    // Version 1 kept scraps by blueprint; now they are one pile.
    const scraps =
      typeof p.scraps === 'number' ? p.scraps : p.scraps && typeof p.scraps === 'object' ? Object.values(p.scraps).reduce<number>((n, v) => n + (typeof v === 'number' && v > 0 ? v : 0), 0) : 0;
    players.push({
      id: p.id,
      name: p.name.slice(0, 20),
      created: typeof p.created === 'number' ? p.created : 0,
      stats: Array.isArray(p.stats) ? p.stats : [],
      inventory: Array.isArray(p.inventory)
        ? (old ? p.inventory.map(migrateItem) : p.inventory)
            .map((x) => (x && typeof x === 'object' && (x as Item).blueprint in RENAMED ? renameItem(x as Item) : x))
            .filter(isItem)
        : [],
      choices: p.choices && typeof p.choices === 'object' ? (p.choices as Player['choices']) : {},
      gold: typeof p.gold === 'number' && p.gold >= 0 ? Math.floor(p.gold) : 0,
      scraps: Math.max(0, Math.floor(scraps)),
      opened: Array.isArray(p.opened) ? p.opened.map(renamed).filter(isBlueprint) : [],
      waves: countsFor(p.waves, ROADS.map((r) => r.id)),
      dash: parseDashBests(p.dash),
      // Saves from before metal was carried start with a smith's first stock.
      metals: p.metals && typeof p.metals === 'object' ? countsFor(p.metals, METALS.map((m) => m.id)) : { ...STARTING_METAL },
      found: Array.isArray(p.found) ? p.found.filter(isMetal) : ['copper'],
      shelf: shelfOf(p.shelf),
      potions: parsePotions(p.potions, shelfOf(p.shelf)),
      journeys: parseJourneys(p.journeys),
      ...(parseRhythmProgress(p.caves) ? { caves: parseRhythmProgress(p.caves)! } : {}),
      ...(typeof p.wall === 'number' && p.wall > 0 ? { wall: Math.floor(p.wall) } : {}),
      ...(Array.isArray(p.spells) && parseSpellbook(p.spells).length ? { spells: parseSpellbook(p.spells) } : {}),
      ...(Object.keys(parseMines(p.mines)).length ? { mines: parseMines(p.mines) } : {}),
      ...(typeof p.ore === 'number' && p.ore > 0 ? { ore: Math.floor(p.ore) } : {}),
      ...(typeof p.gems === 'number' && p.gems > 0 ? { gems: Math.floor(p.gems) } : {}),
      ...(typeof p.keyOrders === 'number' && p.keyOrders > 0 ? { keyOrders: Math.floor(p.keyOrders) } : {}),
      ...(parseGifts(p.gifts) ? { gifts: parseGifts(p.gifts)! } : {}),
      ...(parseArmour(renamedArmour(p.armour)) ? { armour: parseArmour(renamedArmour(p.armour))! } : {}),
      ...(parseWardrobe(p.wardrobe) ? { wardrobe: parseWardrobe(p.wardrobe) } : {}),
      ...(parseLook(p.look) ? { look: parseLook(p.look)! } : {}),
      ...(Array.isArray(p.patrons) ? { patrons: p.patrons.filter((k: unknown) => typeof k === 'number' && [1, -1, 2, -2, 3, -3].includes(k)) } : {}),
      practice: parsePractice(p.practice),
      history: parseHistory(p.history),
      ...(typeof p.pupil === 'string' ? { pupil: p.pupil } : {}),
    });
    oneOfEach(players[players.length - 1]!, Array.isArray(p.history));
  }
  const current = typeof d.current === 'string' && players.some((p) => p.id === d.current) ? d.current : null;
  return { version: 2, players, current };
}

/** Items sorted for display: newest first. */
export function inventoryNewestFirst(player: Player): Item[] {
  return [...player.inventory].sort((a, b) => b.made - a.made);
}

/** The player's best weapon and best armour, by power. */
export function bestGear(player: Player): { weapon: Item | null; armour: Item | null } {
  const best = (kind: 'weapon' | 'armour') =>
    player.inventory
      .filter((i) => BLUEPRINTS.find((b) => b.id === i.blueprint)?.kind === kind)
      .reduce<Item | null>((top, i) => (!top || i.power > top.power ? i : top), null);
  return { weapon: best('weapon'), armour: best('armour') };
}

/** The wave to defend next on a road: one after the highest held. */
export function nextWave(player: Player, roads: RoadsId): number {
  return (player.waves[roads] ?? 0) + 1;
}

/** Add a defence's rewards to the player: gold, scraps, and the wave if it was held. */
export function recordDefence(player: Player, choice: SiegeChoice, rewards: SiegeRewards): void {
  player.gold += rewards.gold;
  player.scraps += rewards.scraps;
  for (const [id, n] of Object.entries(rewards.metals) as [MetalId, number][]) addMetal(player, id, n);
  if (rewards.held && choice.wave > (player.waves[choice.roads] ?? 0)) player.waves[choice.roads] = choice.wave;
}

/** Piece a blueprint together from scraps. Returns false if it isn't next or there aren't enough. */
export function pieceTogether(player: Player, id: BlueprintId): boolean {
  const b = blueprint(id);
  if (nextToPiece(player, b.kind)?.id !== id || player.scraps < scrapCost(id)) return false;
  player.scraps -= scrapCost(id);
  player.opened.push(id);
  return true;
}

/** Gold for a practice (cold forging): one for every three notes struck true first time, at least one. */
export function practiceGold(notesTrue: number): number {
  return Math.max(1, Math.floor(notesTrue / 3));
}

/** Add ingots to a player's stock; a new metal is found, and can be practised. */
export function addMetal(player: Player, id: MetalId, n: number): void {
  if (n <= 0) return;
  player.metals[id] = (player.metals[id] ?? 0) + n;
  if (!player.found.includes(id)) player.found.push(id);
}

/** Whether the player has the ingots to hot-forge this, and if not, why not. */
export function ingotsFor(player: Player, choice: Pick<ForgeChoice, 'blueprint' | 'metal'>): { enough: boolean; need: number; have: number } {
  const need = ingotCost(choice.blueprint);
  const have = player.metals[choice.metal] ?? 0;
  return { enough: have >= need, need, have };
}

/** Take the ingots for a finished hot forging. */
export function spendIngots(player: Player, choice: Pick<ForgeChoice, 'blueprint' | 'metal'>): void {
  const need = ingotCost(choice.blueprint);
  player.metals[choice.metal] = Math.max(0, (player.metals[choice.metal] ?? 0) - need);
}
