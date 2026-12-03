import { BLUEPRINTS, METALS, type Item } from './forge.js';

/**
 * Players and their saved progress: one record per child on a shared tablet. Plain JSON, so the
 * app can keep it in local storage; `parseSave` checks anything read back and drops what it can't use.
 */

export interface Player {
  id: string;
  name: string;
  created: number;
  /** Note records, as `StatsBook.toJSON()` gives them. */
  stats: unknown[];
  inventory: Item[];
  /** The player's last choices, so screens open where they left off. */
  choices: Record<string, string | boolean>;
}

export interface Save {
  version: 1;
  players: Player[];
  current: string | null;
}

export const emptySave = (): Save => ({ version: 1, players: [], current: null });

export class PlayerNameError extends Error {}

/** Add a player. Names are trimmed, up to 20 characters, and must be different from the others. */
export function addPlayer(save: Save, name: string, now = Date.now(), stats: unknown[] = []): Player {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 20);
  if (!clean) throw new PlayerNameError('Type a name first.');
  if (save.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new PlayerNameError(`There's already a player called ${clean}.`);
  const player: Player = { id: `${now.toString(36)}-${save.players.length}`, name: clean, created: now, stats, inventory: [], choices: {} };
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

/** Read a save back, keeping what is valid. Anything unreadable gives an empty save. */
export function parseSave(data: unknown): Save {
  const d = data as Partial<Save> | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.players)) return emptySave();
  const players: Player[] = [];
  for (const p of d.players as Partial<Player>[]) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue;
    players.push({
      id: p.id,
      name: p.name.slice(0, 20),
      created: typeof p.created === 'number' ? p.created : 0,
      stats: Array.isArray(p.stats) ? p.stats : [],
      inventory: Array.isArray(p.inventory) ? p.inventory.filter(isItem) : [],
      choices: p.choices && typeof p.choices === 'object' ? (p.choices as Player['choices']) : {},
    });
  }
  const current = typeof d.current === 'string' && players.some((p) => p.id === d.current) ? d.current : null;
  return { version: 1, players, current };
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
