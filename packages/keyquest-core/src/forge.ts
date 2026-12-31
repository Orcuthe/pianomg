import {
  DRILL_STYLES,
  NOTE_SETS,
  drillNote,
  median,
  naturalsBetween,
  parseNote,
  type DrillNote,
  type DrillSettings,
  type ItemResult,
  type StatsBook,
  type WeightedShape,
} from '@pianomg/drill-engine';

/**
 * The Forge. Three choices make an item:
 * - the metal: which notes, from Copper (the landmarks) up a ladder of fourteen to Adamantine;
 * - the blueprint: what is asked. Weapons train speed, a note or short run at a time against the
 *   clock; armour trains steady reading, longer rows of notes to play straight through;
 * - the heat: cold forging is practice, with no clock, and makes nothing; hot forging makes the
 *   item, once the metal's notes are known.
 * Hot forging uses ingots of the metal, which raiders carry in Defend the Village: the finer the
 * metal, the rarer, and the later in the waves it turns up. Finer metals are also tougher (more
 * strikes) and more exacting (a higher standard for each quality). How well it is forged sets the
 * item's quality, and its edge. A new blueprint takes the skill (the one before it forged Fine or
 * better) and the blueprint itself, pieced together from scraps.
 */

export type MetalTier = 'Primitive' | 'Standard' | 'Refined' | 'Exotic' | 'Mythic';
export type MetalId =
  | 'copper'
  | 'softiron'
  | 'bronze'
  | 'wroughtiron'
  | 'mildsteel'
  | 'highcarbon'
  | 'damascus'
  | 'silver'
  | 'coldiron'
  | 'orichalcum'
  | 'mithril'
  | 'starmetal'
  | 'sunsteel'
  | 'adamantine';

export interface Metal {
  id: MetalId;
  name: string;
  tier: MetalTier;
  /** What the learner reads, in plain words. */
  about: string;
  /** The notes. */
  notes: () => DrillNote[];
  /** How much stronger its items are than soft iron's. */
  strength: number;
  /** No landmark lines while forging it (and its items count as dark-quenched). */
  dark?: boolean;
  /** A quicker heat: the clock runs to three quarters of the usual time. */
  quick?: boolean;
  /** Colours for drawing: the cold metal, and glowing hot. */
  colour: string;
  glow: string;
}

const between = (low: string, high: string) => [...naturalsBetween(low, 'C4', 'bass'), ...naturalsBetween('C4', high, 'treble')];
/** Black keys from C#3 to A#5, spelt as sharps or as flats; bass below middle C, treble above. */
function blackKeys(spell: 'sharp' | 'flat'): DrillNote[] {
  const names = spell === 'sharp' ? ['C#', 'D#', 'F#', 'G#', 'A#'] : ['Db', 'Eb', 'Gb', 'Ab', 'Bb'];
  const out: DrillNote[] = [];
  for (const octave of [3, 4, 5])
    for (const name of names) {
      const n = parseNote(`${name}${octave}`);
      if (n.pitch.midi >= 49 && n.pitch.midi <= 82) out.push(drillNote(n.pitch, n.pitch.midi < 60 ? 'bass' : 'treble'));
    }
  return out;
}
const accidentals = () => [...blackKeys('sharp'), ...blackKeys('flat')];
const threeLedgers = () => between('A1', 'E6');
const everything = () => [...threeLedgers(), ...accidentals()];

export const METALS: readonly Metal[] = [
  { id: 'copper', name: 'Copper', tier: 'Primitive', about: 'The landmarks: bass F, middle C, treble G', notes: NOTE_SETS.landmarks, strength: 0.8, colour: '#b87333', glow: '#ff8a4a' },
  { id: 'softiron', name: 'Soft iron', tier: 'Primitive', about: 'Landmarks and their neighbours', notes: NOTE_SETS.landmarksAndNeighbours, strength: 1, colour: '#8b919b', glow: '#ff9a3c' },
  { id: 'bronze', name: 'Bronze', tier: 'Standard', about: 'The treble stave, C4 to A5', notes: NOTE_SETS.treble, strength: 1.15, colour: '#b08d57', glow: '#ffb04a' },
  { id: 'wroughtiron', name: 'Wrought iron', tier: 'Standard', about: 'The bass stave, F2 to C4', notes: NOTE_SETS.bass, strength: 1.3, colour: '#6e6a66', glow: '#ff8a2a' },
  { id: 'mildsteel', name: 'Mild steel', tier: 'Standard', about: 'Both staves around middle C, C3 to G4', notes: NOTE_SETS.middle, strength: 1.45, colour: '#9aa3ad', glow: '#ffa24a' },
  { id: 'highcarbon', name: 'High-carbon steel', tier: 'Refined', about: 'The whole grand stave, F2 to A5', notes: () => between('F2', 'A5'), strength: 1.6, colour: '#5d6670', glow: '#ff9440' },
  { id: 'damascus', name: 'Damascus steel', tier: 'Refined', about: 'One and two ledger lines, C2 to C6', notes: NOTE_SETS.grandStaff, strength: 1.8, colour: '#7c8794', glow: '#ffa860' },
  { id: 'silver', name: 'Silver', tier: 'Refined', about: 'Sharps, on both staves', notes: () => blackKeys('sharp'), strength: 2, colour: '#c9ced6', glow: '#ffd27a' },
  { id: 'coldiron', name: 'Cold iron', tier: 'Exotic', about: 'Flats, on both staves', notes: () => blackKeys('flat'), strength: 2.2, colour: '#5a6b7a', glow: '#9fd4ff' },
  { id: 'orichalcum', name: 'Orichalcum', tier: 'Exotic', about: 'Sharps and flats mixed', notes: accidentals, strength: 2.4, colour: '#d4a24c', glow: '#ffcf6a' },
  { id: 'mithril', name: 'Mithril', tier: 'Exotic', about: 'Up to three ledger lines, A1 to E6', notes: threeLedgers, strength: 2.6, colour: '#dfe9f2', glow: '#bfe6ff' },
  { id: 'starmetal', name: 'Star-metal', tier: 'Mythic', about: 'Everything, without the landmark lines', notes: everything, strength: 2.9, dark: true, colour: '#3a3f5c', glow: '#8fd3ff' },
  { id: 'sunsteel', name: 'Sunsteel', tier: 'Mythic', about: 'Everything, with a quicker heat', notes: everything, strength: 3.2, quick: true, colour: '#f2c14e', glow: '#fff0a0' },
  { id: 'adamantine', name: 'Adamantine', tier: 'Mythic', about: 'Everything: no landmark lines, quicker heat', notes: everything, strength: 3.5, dark: true, quick: true, colour: '#2f4f4f', glow: '#6fffd2' },
];

export type ItemKind = 'weapon' | 'armour' | 'special';
/** What a piece of armour looks like, for drawing. */
export type ArmourForm = 'shield' | 'helm' | 'body' | 'limbs';
/** Where an armour piece is worn: one piece in each place, any tier with any other. */
export type ArmourPlace = 'head' | 'body' | 'arms' | 'legs' | 'shield';

export interface BlueprintTier {
  kind: ItemKind;
  name: string;
  /** What is asked, in plain words. */
  about: string;
  shapes: readonly WeightedShape[];
  /** Strikes for the first blueprint of the tier; each after it takes one more. */
  strikes: number;
}

const p = (...steps: number[]): WeightedShape => ({ shape: { kind: 'pattern', steps, mirror: true } });
const w = (shape: WeightedShape, weight: number): WeightedShape => ({ ...shape, weight });

export const TIERS = {
  light: { kind: 'weapon', name: 'Light & concealed', about: 'Single notes', shapes: [{ shape: { kind: 'single' } }], strikes: 6 },
  sidearm: { kind: 'weapon', name: 'Sidearms & skirmish', about: 'Steps: notes next door to each other', shapes: [w(p(1), 2), p(1, 1)], strikes: 5 },
  onehand: { kind: 'weapon', name: 'Standard one-handed', about: 'Skips: thirds, fourths and fifths', shapes: [w(p(2), 2), p(3), p(4), p(2, 2)], strikes: 5 },
  heavy: { kind: 'weapon', name: 'Heavy & versatile', about: 'Runs of steps and skips', shapes: [p(1, 1, 1), p(2, 1), p(1, 2), p(2, 2, 2)], strikes: 5 },
  twohand: { kind: 'weapon', name: 'Two-handed & devastating', about: 'Big leaps: sixths, sevenths and octaves', shapes: [w(p(5), 2), p(6), p(7), p(4, 3)], strikes: 5 },
  simple: { kind: 'armour', name: 'Studded leather', about: 'Rows of three: steps', shapes: [p(1, 1), p(1, -1), p(-1, 1)], strikes: 6 },
  mail: { kind: 'armour', name: 'Mail', about: 'Rows of four: steps, the odd skip', shapes: [p(1, 1, 1), p(1, 1, -1), p(1, -1, -1), p(2, -1, 1)], strikes: 5 },
  guard: { kind: 'armour', name: 'Scale', about: 'Rows of five: steps and skips', shapes: [p(1, 1, 1, 1), p(1, 1, -1, -1), p(2, -1, 2, -1), p(1, 2, 1, -2)], strikes: 5 },
  plate: { kind: 'armour', name: 'Plate', about: 'Rows of six', shapes: [p(1, 1, 1, -1, -1), p(2, -1, 2, -1, 2), p(1, 1, 2, -1, -1), p(2, 2, -1, -1, 1)], strikes: 4 },
  tools: { kind: 'special', name: 'Tools', about: 'Both staves in turn: pairs', shapes: [{ shape: { kind: 'crossing', length: 2 } }], strikes: 8 },
  charms: { kind: 'special', name: 'Rings & amulets', about: 'Both staves in turn: threes', shapes: [{ shape: { kind: 'crossing', length: 3 } }], strikes: 7 },
  harness: { kind: 'armour', name: "Champion's", about: 'Rows of eight', shapes: [p(1, 1, 1, 1, -1, -1, -1), p(2, -1, 2, -1, 2, -1, 2), p(1, 2, 1, -2, -1, 2, 1), p(2, 2, 2, -1, -1, -1, 1)], strikes: 4 },
} as const satisfies Record<string, BlueprintTier>;
export type TierId = keyof typeof TIERS;

export interface Blueprint {
  id: BlueprintId;
  name: string;
  kind: ItemKind;
  tier: TierId;
  /** What is asked, in plain words. */
  about: string;
  shapes: readonly WeightedShape[];
  /** How many items (single notes or rows) make one. */
  strikes: number;
  /** Attack for a weapon, defence for armour, before metal and quality. */
  power: number;
  /** Axes are drawn with a head; armour by its form. */
  axe?: boolean;
  form?: ArmourForm;
  /** Armour: where it's worn. */
  place?: ArmourPlace;
}

const WEAPON_LIST: Array<[TierId, string[]]> = [
  ['light', ['Belt knife', 'Seax', 'Dagger', 'Stiletto', 'Hatchet']],
  ['sidearm', ['Dirk', 'Katar', 'Handaxe', 'Shortsword', 'Gladius']],
  ['onehand', ['Arming sword', 'Rapier', 'Scimitar', 'Cutlass', 'Bearded axe', 'Battleaxe']],
  ['heavy', ['Falchion', 'Katana', 'Bastard sword', 'Longsword', 'Broadaxe']],
  ['twohand', ['Claymore', 'Greatsword', 'Zweihänder', 'Dane axe', 'Greataxe', "Executioner's axe"]],
];
/**
 * Armour comes in sets, a tier each: studded leather, mail, scale, plate and Champion's. Every set
 * has a piece for each place (head, body, arms, legs) and a shield for the off hand, and some offer
 * a second body piece. Pieces are worn one in each place, mixed freely across sets, and forged in
 * any metal, which gives their colour and strength (Sam, 31 December 2026).
 */
const ARMOUR_LIST: Array<[TierId, Array<[string, ArmourPlace]>]> = [
  ['simple', [['Skull cap', 'head'], ['Bracers', 'arms'], ['Buckler', 'shield'], ['Studded leggings', 'legs'], ['Studded jerkin', 'body']]],
  ['mail', [['Chain coif', 'head'], ['Mail mittens', 'arms'], ['Round shield', 'shield'], ['Mail chausses', 'legs'], ['Chain shirt', 'body'], ['Hauberk', 'body']]],
  ['guard', [['Spangenhelm', 'head'], ['Vambraces', 'arms'], ['Heater shield', 'shield'], ['Scale greaves', 'legs'], ['Scale coat', 'body']]],
  ['plate', [['Full helm', 'head'], ['Gauntlets', 'arms'], ['Kite shield', 'shield'], ['Greaves', 'legs'], ['Breastplate', 'body'], ['Cuirass', 'body']]],
  ['harness', [['Great helm', 'head'], ["Champion's gauntlets", 'arms'], ['Tower shield', 'shield'], ["Champion's greaves", 'legs'], ['Full plate', 'body'], ['Gothic plate', 'body']]],
];
/** How each place is drawn at the Forge. */
const FORM: Record<ArmourPlace, ArmourForm> = { head: 'helm', body: 'body', arms: 'limbs', legs: 'limbs', shield: 'shield' };

const slug = (name: string) => name.toLowerCase().replace(/ä/g, 'a').replace(/[^a-z]/g, '');

function ladder(kind: ItemKind, list: Array<[TierId, Array<{ name: string; place?: ArmourPlace }>]>): Blueprint[] {
  const total = list.reduce((n, [, items]) => n + items.length, 0);
  const out: Blueprint[] = [];
  for (const [tier, items] of list) {
    const t: BlueprintTier = TIERS[tier];
    items.forEach(({ name, place }, i) => {
      out.push({
        id: slug(name) as BlueprintId,
        name,
        kind,
        tier,
        about: t.about,
        shapes: t.shapes,
        strikes: t.strikes + i,
        power: Math.round(3 + (9 * out.length) / (total - 1)),
        ...(kind === 'weapon' && /axe|hatchet/i.test(name) ? { axe: true } : {}),
        ...(place ? { form: FORM[place], place } : {}),
      });
    });
  }
  return out;
}

export const WEAPONS: readonly Blueprint[] = ladder('weapon', WEAPON_LIST.map(([t, names]) => [t, names.map((name) => ({ name }))]));
export const ARMOURS: readonly Blueprint[] = ladder('armour', ARMOUR_LIST.map(([t, items]) => [t, items.map(([name, place]) => ({ name, place }))]));
/**
 * Special items: a tool that helps in another place, and rings and amulets whose charms bring
 * richer rewards (never help with the reading). Forged by reading both staves in turn, so they need
 * a metal with notes on both; rings and amulets need a precious metal.
 */
const SPECIAL_LIST: Array<[TierId, string[]]> = [
  ['tools', ['Grappling hook']],
  ['charms', ['Ring of fortune', 'Magpie amulet', "Prospector's charm"]],
];
export const SPECIALS: readonly Blueprint[] = ladder('special', SPECIAL_LIST.map(([t, names]) => [t, names.map((name) => ({ name }))]));
export const BLUEPRINTS: readonly Blueprint[] = [...WEAPONS, ...ARMOURS, ...SPECIALS];
export const listOfKind = (kind: ItemKind): readonly Blueprint[] => (kind === 'weapon' ? WEAPONS : kind === 'armour' ? ARMOURS : SPECIALS);

/** What each special item does, in plain words. */
export const SPECIAL_EFFECTS: Record<string, string> = {
  grapplinghook: 'On the Mine Rails: a missed note is only a jolt, as the hook holds the cart, so it costs less.',
  ringoffortune: 'More gold from everything.',
  magpieamulet: 'Raiders and journeys give up more blueprint scraps.',
  prospectorscharm: 'Raiders and journeys turn up finer metal more often.',
};

/** Metals precious enough for rings and amulets. */
export const PRECIOUS: readonly MetalId[] = ['silver', 'orichalcum', 'mithril', 'starmetal', 'sunsteel', 'adamantine'];

/** Whether a blueprint can be made in a metal, and if not, why not. */
export function metalSuits(id: BlueprintId, metalId: MetalId): { ok: boolean; why: string } {
  const b = blueprint(id);
  if (b.kind !== 'special') return { ok: true, why: '' };
  const clefs = new Set(metal(metalId).notes().map((n) => n.clef));
  if (clefs.size < 2) return { ok: false, why: `${metal(metalId).name} has notes on one stave only: special items need both.` };
  if (b.tier === 'charms' && !PRECIOUS.includes(metalId)) return { ok: false, why: 'Rings and amulets need a precious metal: silver or finer.' };
  return { ok: true, why: '' };
}
/** A blueprint's id: its name in lower case letters only, such as "dagger" or "executionersaxe". */
export type BlueprintId = string;

export const metal = (id: MetalId): Metal => METALS.find((m) => m.id === id)!;
export const blueprint = (id: BlueprintId): Blueprint => BLUEPRINTS.find((b) => b.id === id)!;
export const isMetal = (id: unknown): id is MetalId => METALS.some((m) => m.id === id);
export const isBlueprint = (id: unknown): id is BlueprintId => BLUEPRINTS.some((b) => b.id === id);

export interface ForgeChoice {
  metal: MetalId;
  blueprint: BlueprintId;
  /** Hot forging, against the clock: this makes the item. Cold forging is practice. */
  hot: boolean;
  /** Landmark lines turned off: a little harder, and the item says so. */
  darkQuench: boolean;
  /** A potion of clarity was drunk: the lines were lit after all, so the item isn't dark-quenched. */
  lit?: boolean;
  /**
   * A master forging: no landmark lines, a quicker heat, two more strikes, and no potions. Open
   * once the item has been forged Flawless. The item is Master-forged, a little stronger.
   */
  master?: boolean;
  /** An order in a key (sharps positive, flats negative): the notes are read in the key. Hot forging only. */
  key?: number;
}

/** The drill settings for one forging. */
export function forgeDrill(choice: ForgeChoice, stats: StatsBook): DrillSettings {
  const m = metal(choice.metal);
  const b = blueprint(choice.blueprint);
  const style = choice.hot ? DRILL_STYLES.speed : DRILL_STYLES.accuracy;
  // Armour is played to a steady beat: a row read ahead and played straight through.
  const beat = choice.hot && b.kind === 'armour';
  let timing: DrillSettings['timing'] = beat ? ARMOUR_BEAT : style.timing;
  if (choice.hot && timing.mode === 'adaptive') {
    const quick = (m.quick ? 0.75 : 1) * (choice.master ? 0.75 : 1);
    timing = { ...timing, start: timing.start * quick, min: timing.min * quick, max: timing.max * quick };
  }
  return {
    ...style,
    timing,
    pool: m.notes(),
    ...(choice.key && choice.hot && !choice.master ? { key: choice.key } : {}),
    shapes: b.shapes,
    selection: 'adaptive',
    stats,
    end: { items: choice.hot ? strikesFor(choice) : PRACTICE_STRIKES },
    ...(beat ? { beat: true } : {}),
  };
}

/** The beat for hot-forging armour: seconds a note, starting steady and following the learner. */
export const ARMOUR_BEAT = { mode: 'adaptive', start: 2.4, min: 0.9, max: 3, factor: 1.2 } as const;

/** Whether the landmark lines show while forging: not for a dark quench, or the darkest metals. */
export const forgeLandmarks = (choice: ForgeChoice): boolean => !choice.master && !choice.darkQuench && !metal(choice.metal).dark;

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
export function scoreForging(results: readonly ItemResult[], forgiven = 0): ForgingScore {
  let notes = 0;
  let cracks = 0;
  let cooled = 0;
  const reactions: number[] = [];
  for (const r of results) {
    r.notes.forEach((n, i) => {
      notes++;
      let wrong = r.wrong.some((w) => w.noteIndex === i);
      // A steady-hand elixir: the first few wrong notes leave no crack.
      if (wrong && forgiven > 0) {
        forgiven--;
        wrong = false;
      }
      if (wrong) cracks++;
      // Missed its beat, or never reached because time ran out: cooled, not cracked.
      else if (n.timedOut || !n.correct) cooled++;
      if (n.correct && n.reaction !== null) reactions.push(n.reaction);
    });
  }
  const judged = notes - cooled;
  return { notes, accuracy: judged === 0 ? 0 : (judged - cracks) / judged, cracks, cooled, typicalReaction: median(reactions) };
}

/** The metal tiers, from the commonest and most forgiving to the rarest and most exacting. */
export const METAL_TIERS: readonly MetalTier[] = ['Primitive', 'Standard', 'Refined', 'Exotic', 'Mythic'];
export const metalTier = (id: MetalId): number => METAL_TIERS.indexOf(metal(id).tier);

/**
 * Quality from first-try accuracy. Finer metals are more exacting: Fine takes 94% in copper or
 * soft iron, rising to 98% in the mythic metals; Flawless always takes every note.
 */
export function qualityFor(accuracy: number, metalId: MetalId = 'softiron'): Quality {
  const give = [1.2, 1, 0.8, 0.6, 0.4][metalTier(metalId)] ?? 1;
  if (accuracy >= 1) return 'flawless';
  if (accuracy >= 1 - 0.05 * give - 1e-9) return 'fine';
  if (accuracy >= 1 - 0.2 * give - 1e-9) return 'tempered';
  if (accuracy >= 1 - 0.4 * give - 1e-9) return 'crude';
  return 'cracked';
}

/** Strikes to forge a blueprint in a metal: finer metals take longer to work, one more a tier. */
export const strikesFor = (choice: Pick<ForgeChoice, 'blueprint' | 'metal' | 'master'>): number => blueprint(choice.blueprint).strikes + metalTier(choice.metal) + (choice.master ? 2 : 0);

/** Strikes in a practice, whatever the item: short enough that a perfect one is fair. */
export const PRACTICE_STRIKES = 6;

/** Ingots a blueprint takes: more for the bigger weapons and the heavier armour. */
export function ingotCost(id: BlueprintId): number {
  const b = blueprint(id);
  const costs = b.kind === 'weapon' ? [1, 1, 2, 3, 4] : b.kind === 'armour' ? [1, 2, 3, 4, 6] : [1, 2];
  return costs[TIER_ORDER[b.kind].indexOf(b.tier)] ?? 1;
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

/** A line in the forging record: what was made, in what, and how well. */
export interface ForgingRecord {
  blueprint: BlueprintId;
  metal: MetalId;
  quality: Quality;
  master?: boolean;
}

/** Everything made: the record, and anything in hand that isn't in it (made before it was kept). */
export const madeEver = (p: { inventory: readonly Pick<Item, 'blueprint' | 'metal' | 'quality'>[]; history?: readonly ForgingRecord[] }): ReadonlyArray<Pick<ForgingRecord, 'blueprint' | 'metal' | 'quality' | 'master'>> => [...(p.history ?? []), ...p.inventory];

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
  /** Made in a master forging. */
  master?: boolean;
}

export function itemName(i: Pick<Item, 'blueprint' | 'metal' | 'quality' | 'edge' | 'darkQuench' | 'master'>): string {
  return [
    i.master ? 'Master-forged' : null,
    i.darkQuench && !i.master ? 'Dark-quenched' : null,
    i.edge ? EDGE_NAMES[i.edge] : null,
    QUALITY_NAMES[i.quality],
    metal(i.metal).name,
    blueprint(i.blueprint).name.toLowerCase(),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Make the item a forging earned. */
export function forgeItem(choice: ForgeChoice, results: readonly ItemResult[], made = Date.now(), forgiven = 0): Item {
  const score = scoreForging(results, forgiven);
  const quality = qualityFor(score.accuracy, choice.metal);
  const edge = edgeFor(score, choice.hot);
  const b = blueprint(choice.blueprint);
  const power = Math.max(
    1,
    Math.round(b.power * metal(choice.metal).strength * QUALITY_POWER[quality] * (edge ? EDGE_POWER[edge] : 1) * (!choice.lit && (choice.master || choice.darkQuench || metal(choice.metal).dark) ? 1.1 : 1) * (choice.master ? 1.15 : 1)),
  );
  const base = {
    blueprint: choice.blueprint,
    metal: choice.metal,
    quality,
    edge,
    darkQuench: !choice.lit && (!!choice.master || choice.darkQuench || !!metal(choice.metal).dark),
    ...(choice.master ? { master: true } : {}),
  };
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

// ---- What's open ----

/** Fine or better: the standard that gives the skill for the next blueprint. */
export const opensNext = (q: Quality): boolean => q === 'fine' || q === 'flawless';

interface Progress {
  inventory: readonly Pick<Item, 'blueprint' | 'metal' | 'quality'>[];
  /** Everything ever hot-forged, kept when pieces are sold or smelted: skill isn't lost with the piece. */
  history?: readonly ForgingRecord[];
  /** Blueprints pieced together from scraps found in Defend the Village. */
  opened?: readonly BlueprintId[];
}

/** Metals a player has come across: any they hold or have held ingots of, or made something in. */
export function metalsFound(p: Progress & { found?: readonly MetalId[] }): Set<MetalId> {
  return new Set<MetalId>([...(p.found ?? []), ...madeEver(p).map((i) => i.metal)]);
}

const listOf = (b: Blueprint) => listOfKind(b.kind);
export const TIER_ORDER: Record<ItemKind, readonly TierId[]> = {
  weapon: ['light', 'sidearm', 'onehand', 'heavy', 'twohand'],
  armour: ['simple', 'mail', 'guard', 'plate', 'harness'],
  special: ['tools', 'charms'],
};

/** Scraps that piece a blueprint together: more for the heavier tiers. */
export function scrapCost(id: BlueprintId): number {
  const b = blueprint(id);
  return [2, 2, 3, 4, 5][TIER_ORDER[b.kind].indexOf(b.tier)] ?? 5;
}

/** Blueprints in hand: the first of each kind, any pieced together from scraps, and any already forged. */
export function heldBlueprints(p: Progress): Set<BlueprintId> {
  return new Set<BlueprintId>([WEAPONS[0]!.id, ARMOURS[0]!.id, SPECIALS[0]!.id, ...(p.opened ?? []), ...madeEver(p).map((i) => i.blueprint)]);
}

/** Whether the skill is there for a blueprint: the one before it forged Fine or better. */
export function skilledFor(p: Progress, id: BlueprintId): boolean {
  const list = listOf(blueprint(id));
  const i = list.findIndex((b) => b.id === id);
  return i <= 0 || madeEver(p).some((x) => x.blueprint === list[i - 1]!.id && opensNext(x.quality));
}

/**
 * Blueprints open to forge. It takes both the skill (the one before forged Fine or better) and the
 * blueprint itself (pieced together from scraps). Anything already forged stays open.
 */
export function openBlueprints(p: Progress): Set<BlueprintId> {
  const held = heldBlueprints(p);
  const owned = new Set(madeEver(p).map((i) => i.blueprint));
  return new Set(BLUEPRINTS.filter((b) => owned.has(b.id) || (held.has(b.id) && skilledFor(p, b.id))).map((b) => b.id));
}

/** The first blueprint of a kind not open yet, or null when every one is. */
export function nextLocked(p: Progress, kind: ItemKind): Blueprint | null {
  const open = openBlueprints(p);
  return listOfKind(kind).find((b) => !open.has(b.id)) ?? null;
}

/** The next blueprint of a kind still to piece together from scraps, or null when all are in hand. */
export function nextToPiece(p: Progress, kind: ItemKind): Blueprint | null {
  const held = heldBlueprints(p);
  return listOfKind(kind).find((b) => !held.has(b.id)) ?? null;
}

/** How to open a locked metal or blueprint, in plain words. */
export function howToOpen(what: { blueprint: BlueprintId }, p?: Progress & { scraps?: number }): string {
  const b = blueprint(what.blueprint);
  const list = listOf(b);
  const i = list.findIndex((x) => x.id === b.id);
  if (i <= 0) return '';
  const skill = `a Fine ${list[i - 1]!.name.toLowerCase()}`;
  const scraps = `the blueprint (${scrapCost(b.id)} scraps from Defend the Village)`;
  if (!p) return `Needs ${skill}, and ${scraps}.`;
  const skilled = skilledFor(p, b.id);
  const held = heldBlueprints(p).has(b.id);
  if (skilled && !held) return `Skill: done. Still needs ${scraps}${p.scraps !== undefined ? `: you have ${p.scraps}` : ''}.`;
  if (held && !skilled) return `Blueprint: in hand. Still needs ${skill}, hot-forged.`;
  return `Needs ${skill}, hot-forged, and ${scraps}.`;
}
