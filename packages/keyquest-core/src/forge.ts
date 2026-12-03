import {
  DRILL_STYLES,
  NOTE_SETS,
  median,
  type DrillNote,
  type DrillSettings,
  type ItemResult,
  type Readiness,
  type StatsBook,
  type WeightedShape,
} from '@pianomg/drill-engine';

/**
 * The Forge. Three choices make an item:
 * - the metal: which notes (Iron is the landmarks; Silver the treble stave; Deep-bronze the bass);
 * - the blueprint: what is asked (single notes for a dagger, steps for a buckler, skips for a longsword);
 * - the heat: cold forging has no clock; hot forging is against the clock, once the metal's notes are known.
 * How well it is forged sets the item's quality, and in hot forging, its edge.
 */

export type MetalId = 'iron' | 'silver' | 'bronze' | 'obsidian' | 'starmetal';
export type BlueprintId = 'dagger' | 'buckler' | 'longsword' | 'plate' | 'greatsword';

export interface Metal {
  id: MetalId;
  name: string;
  /** What the learner reads, in plain words. */
  about: string;
  /** The notes, or null for a metal not in the game yet. */
  notes: (() => DrillNote[]) | null;
  /** How much stronger its items are than iron's. */
  strength: number;
  /** Colours for drawing: the cold metal, and glowing hot. */
  colour: string;
  glow: string;
}

export const METALS: readonly Metal[] = [
  { id: 'iron', name: 'Iron', about: 'Landmarks and their neighbours', notes: NOTE_SETS.landmarksAndNeighbours, strength: 1, colour: '#8b919b', glow: '#ff9a3c' },
  { id: 'silver', name: 'Silver', about: 'The treble stave, C4 to A5', notes: NOTE_SETS.treble, strength: 1.3, colour: '#c9ced6', glow: '#ffd27a' },
  { id: 'bronze', name: 'Deep-bronze', about: 'The bass stave, F2 to C4', notes: NOTE_SETS.bass, strength: 1.3, colour: '#a0703f', glow: '#ff8a2a' },
  { id: 'obsidian', name: 'Obsidian', about: 'Sharps and flats (coming later)', notes: null, strength: 1.6, colour: '#2b2b38', glow: '#b47cff' },
  { id: 'starmetal', name: 'Star-metal', about: 'Ledger lines (coming later)', notes: null, strength: 2, colour: '#d8e4ff', glow: '#8fd3ff' },
];

export interface Blueprint {
  id: BlueprintId;
  name: string;
  kind: 'weapon' | 'armour';
  /** What is asked, in plain words. */
  about: string;
  /** What the engine asks, or null for a blueprint not in the game yet. */
  shapes: readonly WeightedShape[] | null;
  /** How many items (single notes or runs) make one. */
  strikes: number;
  /** Attack for a weapon, defence for armour, before metal and quality. */
  power: number;
}

export const BLUEPRINTS: readonly Blueprint[] = [
  { id: 'dagger', name: 'Dagger', kind: 'weapon', about: 'Single notes', shapes: [{ shape: { kind: 'single' } }], strikes: 8, power: 3 },
  {
    id: 'buckler',
    name: 'Buckler',
    kind: 'armour',
    about: 'Steps: notes next door to each other',
    shapes: [
      { shape: { kind: 'pattern', steps: [1, 1], mirror: true }, weight: 2 },
      { shape: { kind: 'pattern', steps: [1], mirror: true } },
    ],
    strikes: 6,
    power: 4,
  },
  {
    id: 'longsword',
    name: 'Longsword',
    kind: 'weapon',
    about: 'Skips: thirds, fourths and fifths',
    shapes: [
      { shape: { kind: 'pattern', steps: [2], mirror: true }, weight: 2 },
      { shape: { kind: 'pattern', steps: [3], mirror: true } },
      { shape: { kind: 'pattern', steps: [4], mirror: true } },
      { shape: { kind: 'pattern', steps: [2, 2], mirror: true } },
    ],
    strikes: 6,
    power: 6,
  },
  { id: 'plate', name: 'Plate armour', kind: 'armour', about: 'Switching between staves (coming later)', shapes: null, strikes: 8, power: 8 },
  { id: 'greatsword', name: 'Greatsword', kind: 'weapon', about: 'Two notes together (coming later)', shapes: null, strikes: 6, power: 10 },
];

export const metal = (id: MetalId): Metal => METALS.find((m) => m.id === id)!;
export const blueprint = (id: BlueprintId): Blueprint => BLUEPRINTS.find((b) => b.id === id)!;

export interface ForgeChoice {
  metal: MetalId;
  blueprint: BlueprintId;
  /** Against the clock. */
  hot: boolean;
  /** Landmark lines turned off: a little harder, and the item says so. */
  darkQuench: boolean;
}

/** Whether hot forging is open for a metal yet, and why not if it isn't. */
export function heatAvailable(readiness: Readiness): { open: boolean; reason: string } {
  if (readiness.readyForTiming) return { open: true, reason: 'Your notes are ready for the heat.' };
  if (readiness.unseen > 0) return { open: false, reason: 'Forge cold until every note of this metal has been met a few times.' };
  if (readiness.firstTryRate < 0.9) return { open: false, reason: `Forge cold until you're right first time at least 9 times in 10 (now ${Math.round(readiness.firstTryRate * 100)}%).` };
  return { open: false, reason: 'Forge cold until your notes come a little quicker (about 2.5 seconds each).' };
}

/** The drill settings for one forging. */
export function forgeDrill(choice: ForgeChoice, stats: StatsBook): DrillSettings {
  const m = metal(choice.metal);
  const b = blueprint(choice.blueprint);
  if (!m.notes || !b.shapes) throw new Error(`${m.name} ${b.name} can't be forged yet.`);
  const style = choice.hot ? DRILL_STYLES.speed : DRILL_STYLES.accuracy;
  return {
    ...style,
    pool: m.notes(),
    shapes: b.shapes,
    selection: 'adaptive',
    stats,
    end: { items: b.strikes },
  };
}

export type Quality = 'cracked' | 'crude' | 'tempered' | 'fine' | 'flawless';
export type Edge = 'balanced' | 'razor-honed' | 'masterwork';

export const QUALITY_NAMES: Record<Quality, string> = { cracked: 'Cracked', crude: 'Crude', tempered: 'Tempered', fine: 'Fine', flawless: 'Flawless' };
export const EDGE_NAMES: Record<Edge, string> = { balanced: 'Balanced', 'razor-honed': 'Razor-honed', masterwork: 'Masterwork' };
const QUALITY_POWER: Record<Quality, number> = { cracked: 0.5, crude: 0.7, tempered: 1, fine: 1.2, flawless: 1.4 };
const EDGE_POWER: Record<Edge, number> = { balanced: 1.1, 'razor-honed': 1.2, masterwork: 1.3 };

/** How a forging went, note by note. */
export interface ForgingScore {
  /** Notes struck. */
  notes: number;
  /** Notes with no wrong key, as a share of those that didn't cool. Sets the quality. */
  accuracy: number;
  /** Notes where a wrong key cracked the steel. */
  cracks: number;
  /** Notes where the metal cooled (hot forging's clock ran out). They cost the edge, not the quality. */
  cooled: number;
  /** Middle time to the right key, in seconds. */
  typicalReaction: number | null;
}

/**
 * Score a forging from the drill's results. A wrong key cracks the steel and counts against quality.
 * A cooled note only needed reheating: it doesn't count against quality, only against the edge.
 */
export function scoreForging(results: readonly ItemResult[]): ForgingScore {
  let notes = 0;
  let cracks = 0;
  let cooled = 0;
  const reactions: number[] = [];
  for (const r of results) {
    r.notes.forEach((n, i) => {
      notes++;
      const wrong = r.wrong.some((w) => w.noteIndex === i);
      if (wrong) cracks++;
      else if (n.timedOut) cooled++;
      if (n.correct && n.reaction !== null) reactions.push(n.reaction);
    });
  }
  const judged = notes - cooled;
  return { notes, accuracy: judged === 0 ? 0 : (judged - cracks) / judged, cracks, cooled, typicalReaction: median(reactions) };
}

export function qualityFor(accuracy: number): Quality {
  if (accuracy >= 1) return 'flawless';
  if (accuracy >= 0.95) return 'fine';
  if (accuracy >= 0.8) return 'tempered';
  if (accuracy >= 0.6) return 'crude';
  return 'cracked';
}

/**
 * The edge, for hot forging only: from how quickly the notes came, once accuracy is at least 85%
 * and the metal rarely cooled (at most one note in five).
 */
export function edgeFor(score: ForgingScore, hot: boolean): Edge | null {
  if (!hot || score.accuracy < 0.85 || score.typicalReaction === null || score.cooled > score.notes * 0.2) return null;
  if (score.typicalReaction <= 1) return 'masterwork';
  if (score.typicalReaction <= 1.4) return 'razor-honed';
  if (score.typicalReaction <= 2) return 'balanced';
  return null;
}

/** Something made at the Forge. Plain data, kept in the player's inventory. */
export interface Item {
  id: string;
  blueprint: BlueprintId;
  metal: MetalId;
  quality: Quality;
  edge: Edge | null;
  darkQuench: boolean;
  hot: boolean;
  name: string;
  /** Attack for a weapon, defence for armour. */
  power: number;
  /** When it was made, in milliseconds since 1970. */
  made: number;
  accuracy: number;
  typicalReaction: number | null;
}

export function itemName(i: Pick<Item, 'blueprint' | 'metal' | 'quality' | 'edge' | 'darkQuench'>): string {
  return [
    i.darkQuench ? 'Dark-quenched' : null,
    i.edge ? EDGE_NAMES[i.edge] : null,
    QUALITY_NAMES[i.quality],
    metal(i.metal).name,
    blueprint(i.blueprint).name.toLowerCase(),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Make the item a forging earned. */
export function forgeItem(choice: ForgeChoice, results: readonly ItemResult[], made = Date.now()): Item {
  const score = scoreForging(results);
  const quality = qualityFor(score.accuracy);
  const edge = edgeFor(score, choice.hot);
  const b = blueprint(choice.blueprint);
  const power = Math.max(
    1,
    Math.round(b.power * metal(choice.metal).strength * QUALITY_POWER[quality] * (edge ? EDGE_POWER[edge] : 1) * (choice.darkQuench ? 1.1 : 1)),
  );
  const base = { blueprint: choice.blueprint, metal: choice.metal, quality, edge, darkQuench: choice.darkQuench };
  return {
    id: `${made.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    ...base,
    hot: choice.hot,
    name: itemName(base),
    power,
    made,
    accuracy: score.accuracy,
    typicalReaction: score.typicalReaction,
  };
}
