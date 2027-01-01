/**
 * The hero, drawn from layers: one body, and over it a face, hair, a beard, a mark, clothes, an
 * outfit, a hat, a bag and things held, each a cut-out picture from art/hero (see art/hero/build.py).
 * Skin, hair and eye colours are painted on here, pixel by pixel, so a few pictures make every hero.
 */
import { DEFAULT_LOOK, type Look } from '@pianomg/keyquest-core';
import { artUrl } from './art.js';
// Bundled in, so it's there even where the page can't fetch files (opened from the disk).
import HERO from '../art/hero/hero.json';

type Kind = 'paint' | 'skin' | 'iris' | 'hair' | 'under' | 'metal' | 'cloth';
interface Layer {
  f: string;
  x: number;
  y: number;
  k: Kind;
  z?: 'behind';
}
export interface Part {
  slot: string;
  layers: Layer[];
  /** A top's or outfit's main colour: the vest showing below it is painted this colour. */
  tone?: [number, number, number];
  /** A hat that leaves the hair showing (a crown, a circlet, goggles). */
  keepHair?: boolean;
  /** A helm that closes over the chin: the beard is hidden. */
  coversChin?: boolean;
  /** A robe or gown down to the feet: no leg armour with it. */
  long?: boolean;
  /** A whole suit of armour: clothes and armour in one, so no armour over it. */
  suit?: boolean;
  /** A weapon held in both hands: nothing in the other hand. */
  twoHanded?: boolean;
  /** A hooded cloak, hood up: the same cloak with its hood down, worn when there's a hat or helm. */
  hoodDown?: string;
  /** The body's: the vest's grey, as painted. */
  grey?: [number, number, number];
}
export interface Library {
  width: number;
  height: number;
  /** The body's skin as painted: the skin colour chosen is relative to this. */
  skin: [number, number, number];
  /** Where boots begin: below it, the bare feet are hidden when something is worn on them. */
  ankle: number;
  parts: Record<string, Part>;
}

/**
 * What's worn over the look, by where it's worn: from the Market (an outfit, a hat, a cloak, a bag,
 * something held) or the Forge (armour, a helm, a weapon, a shield). One thing in each place.
 */
export interface Extras {
  /** Clothes in one: worn instead of the everyday top, bottoms and boots. */
  outfit?: string;
  /** Armour over the clothes, a piece in each place: body (with pauldrons), arms, legs. */
  chest?: string;
  arms?: string;
  legs?: string;
  cloak?: string;
  head?: string;
  back?: string;
  near?: string;
  far?: string;
  /** The colour of each forged piece's metal, by where it's drawn ('chest', 'arms', 'legs', 'far'…). */
  tints?: Partial<Record<string, string>>;
}
export type Place = Exclude<keyof Extras, 'tints'>;

/** Why something came off when something else went on. */
export type Because = 'both hands' | 'suit' | 'long';
export interface Off {
  place: Place;
  id: string;
  /** What went on. */
  by: string;
  because: Because;
}

/**
 * Wearing things together. Whatever was put on last stays; anything it can't be worn with comes off,
 * and the list of what came off (and why) is for telling the pupil. The same rules hold for every
 * piece, whoever made it:
 *  - a weapon held in both hands leaves nothing in the other hand;
 *  - a whole suit of armour is clothes and armour in one, so no armour over it;
 *  - a robe or gown to the feet takes no leg armour.
 * What's only hidden, not taken off (hair under a helm, a beard in a closed helm, the everyday clothes
 * under an outfit, a hood down under a hat), is settled when drawing: see shown.
 */
export function fitTogether(lib: Library, worn: Extras, newest?: Place): { worn: Extras; off: Off[] } {
  const out: Extras = { ...worn };
  const off: Off[] = [];
  const part = (id?: string) => (id ? lib.parts[id] : undefined);
  const clash = (a: Place, b: Place, because: Because) => {
    if (!out[a] || !out[b]) return;
    // The newest stays; with neither newest, the first named (the bigger thing) stays.
    const [keep, lose] = newest === b ? [b, a] : [a, b];
    off.push({ place: lose, id: out[lose]!, by: out[keep]!, because });
    delete out[lose];
  };
  if (part(out.near)?.twoHanded) clash('near', 'far', 'both hands');
  if (part(out.outfit)?.suit) for (const p of ['chest', 'arms', 'legs'] as const) clash('outfit', p, 'suit');
  if (part(out.outfit)?.long) clash('outfit', 'legs', 'long');
  return { worn: out, off };
}

/** The order the layers go down in, back to front. */
const ORDER = ['body', 'face', 'mark', 'bottoms', 'feet', 'top', 'outfit', 'legs', 'chest', 'arms', 'cloak', 'back', 'beard', 'hair', 'head', 'near', 'far'] as const;
/** Outfits that show their own bare feet (sandals): the body's feet stay. */
const OWN_FEET = new Set(['outfits4-2']);

/** The picture library, at hand (it's bundled in). */
export const HERO_LIBRARY = HERO as unknown as Library;

/** The picture library's list of parts. */
export function loadLibrary(): Promise<Library | null> {
  return Promise.resolve(HERO as unknown as Library);
}

/** The parts in a slot, in order, for choosing between. */
export const partsIn = (lib: Library, slot: string): string[] =>
  Object.keys(lib.parts)
    .filter((id) => lib.parts[id]!.slot === slot)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

const images = new Map<string, Promise<HTMLImageElement | null>>();
function image(file: string): Promise<HTMLImageElement | null> {
  let p = images.get(file);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = artUrl(`hero/parts/${file}`, '');
    });
    images.set(file, p);
  }
  return p;
}

const hex = (c: readonly number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** A layer with its colour painted on, kept for next time. */
const painted = new Map<string, HTMLCanvasElement>();
function paint(img: HTMLImageElement, file: string, kind: Kind, colour: string | null, base: readonly number[]): HTMLCanvasElement {
  const key = `${file}|${kind}|${colour ?? ''}`;
  const done = painted.get(key);
  if (done) return done;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  if (kind !== 'paint' && colour) {
    // (A page opened from files, as the automated tests are, can't read its pictures back: the
    // layer is drawn as it is rather than not at all.)
    try {
      const data = g.getImageData(0, 0, c.width, c.height);
      tint(data.data, kind, rgb(colour), base);
      g.putImageData(data, 0, 0);
    } catch {
      /* drawn uncoloured */
    }
  }
  painted.set(key, c);
  return c;
}

/** Colour the pixels of one layer (exported for tests). */
export function tint(px: Uint8ClampedArray, kind: Kind, to: readonly [number, number, number], base: readonly number[]): void {
  const [tr, tg, tb] = to;
  const lo = [tr * 0.25, tg * 0.25, tb * 0.25];
  const hi = [tr + (255 - tr) * 0.4, tg + (255 - tg) * 0.4, tb + (255 - tb) * 0.4];
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
    if (kind === 'skin' || kind === 'under') {
      px[i] = (r * tr) / base[0]!;
      px[i + 1] = (g * tg) / base[1]!;
      px[i + 2] = (b * tb) / base[2]!;
    } else if (kind === 'iris') {
      const l = ((r + g + b) / 765) * 1.8;
      px[i] = l * tr;
      px[i + 1] = l * tg;
      px[i + 2] = l * tb;
    } else if (kind === 'cloth') {
      // Dyed cloth: pixels of the cloth's own colour (base, its tone) take the dye, keeping their
      // light and shade; outlines, stitching, rope and buttons (other colours, or dark) stay.
      const lum = (r + g + b) / 3;
      const bl = (base[0]! + base[1]! + base[2]!) / 3;
      if (lum < bl * 0.3) continue;
      const d = Math.hypot(r / lum - base[0]! / bl, g / lum - base[1]! / bl, b / lum - base[2]! / bl);
      if (d > 0.28) continue;
      const k = lum / bl;
      for (let j = 0; j < 3; j++) {
        const t = to[j]!;
        px[i + j] = k <= 1 ? t * k : t + (255 - t) * Math.min(1, (k - 1) * 1.2);
      }
    } else if (kind === 'metal') {
      // The plain grey steel, in the metal's colour: its shading kept, highlights towards white.
      // Coloured parts (leather, straps) keep their colours.
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      if ((mx - mn) / (mx + 1e-6) > 0.16) continue;
      const l = (r + g + b) / 765;
      for (let j = 0; j < 3; j++) {
        const t = to[j]!;
        px[i + j] = l < 0.62 ? (t * l) / 0.62 : t + (255 - t) * ((l - 0.62) / 0.38) * 0.75;
      }
    } else if (kind === 'hair') {
      // The brown of the hair, and its pale shine; beads, ribbons and leaves keep their colours.
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = (mx - mn) / (mx + 1e-6);
      const hue = mx === mn ? 30 : mx === r ? (60 * (g - b)) / (mx - mn) : mx === g ? 60 * ((b - r) / (mx - mn) + 2) : 60 * ((r - g) / (mx - mn) + 4);
      const brown = r >= g && g >= b * 0.85 && sat > 0.12 && hue < 48;
      const shine = sat <= 0.12 && mx > 120;
      if (!brown && !shine) continue;
      const v = Math.min(1, Math.max(0, ((r + g + b) / 765 - 0.1) / 0.6));
      for (let j = 0; j < 3; j++) {
        const t = to[j]!;
        px[i + j] = v < 0.5 ? lo[j]! + (t - lo[j]!) * v * 2 : t + (hi[j]! - t) * (v - 0.5) * 2;
      }
    }
  }
}

/**
 * The parts to draw for a look and what's worn over it, by where each is drawn. Things clash first
 * (fitTogether); then what's covered is hidden:
 *  - an outfit covers the everyday top, bottoms and boots;
 *  - a hat or helm covers the hair (unless it sits on top of it: a crown, a circlet, goggles), and
 *    pushes a cloak's hood down;
 *  - a hood up covers the hair;
 *  - a closed helm covers the beard.
 */
export function partsFor(lib: Library, look: Look, extras: Extras = {}): Map<string, string> {
  const has = (id: string | null | undefined): id is string => !!id && !!lib.parts[id];
  const worn = fitTogether(lib, extras).worn;
  const out = new Map<string, string>([['body', 'base']]);
  if (has(look.face)) out.set('face', look.face);
  if (has(look.mark)) out.set('mark', look.mark);
  if (has(worn.outfit)) out.set('outfit', worn.outfit);
  else {
    out.set('top', has(look.top) ? look.top : DEFAULT_LOOK.top);
    out.set('bottoms', has(look.bottoms) ? look.bottoms : DEFAULT_LOOK.bottoms);
    if (has(look.feet)) out.set('feet', look.feet);
  }
  if (has(look.beard)) out.set('beard', look.beard);
  // What's worn goes where its picture belongs (a miner's lamp, though a light, is worn on the head).
  for (const s of ['chest', 'arms', 'legs', 'cloak', 'head', 'back', 'near', 'far'] as const) {
    const id = worn[s];
    if (has(id)) out.set(lib.parts[id]!.slot, id);
  }
  const head = out.get('head');
  const cloak = out.get('cloak');
  if (head && cloak && has(lib.parts[cloak]!.hoodDown)) out.set('cloak', lib.parts[cloak]!.hoodDown!);
  const hoodUp = !head && !!cloak && has(lib.parts[cloak]!.hoodDown);
  // A style no longer in the library (saved before it was redrawn) falls back to the default.
  const hair = has(look.hair) ? look.hair : look.hair && has(DEFAULT_LOOK.hair) ? DEFAULT_LOOK.hair : null;
  if (hair && !hoodUp && (!head || lib.parts[head]!.keepHair)) out.set('hair', hair);
  if (head && lib.parts[head]!.coversChin) out.delete('beard');
  return out;
}

/** Draw the hero onto a canvas, at the library's size. */
export async function drawDoll(canvas: HTMLCanvasElement, look: Look, extras: Extras = {}): Promise<boolean> {
  const lib = await loadLibrary();
  if (!lib) return false;
  const parts = partsFor(lib, look, extras);
  const slots = ORDER.filter((s) => parts.has(s));
  const layers = slots.flatMap((slot) => lib.parts[parts.get(slot)!]!.layers.map((l) => ({ slot, l })));
  const imgs = await Promise.all(layers.map(({ l }) => image(l.f)));
  canvas.width = lib.width;
  canvas.height = lib.height;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, lib.width, lib.height);
  // What shows between a top and the trousers is the top's colour: its dye, if it has one.
  const covering = parts.has('outfit')
    ? lib.parts[parts.get('outfit')!]?.tone
    : look.topColour
      ? rgb(look.topColour)
      : lib.parts[parts.get('top') ?? '']?.tone;
  const dye = (slot: string) => (slot === 'top' ? look.topColour : slot === 'bottoms' ? look.bottomsColour : slot === 'feet' ? look.feetColour : null);
  const colourOf = (k: Kind, slot = '') =>
    k === 'skin'
      ? look.skin
      : k === 'iris'
        ? look.eyes
        : k === 'hair'
          ? look.hairColour
          : k === 'under' && covering
            ? hex(covering)
            : k === 'metal'
              ? (extras.tints?.[slot] ?? null)
              : k === 'cloth'
                ? (dye(slot) ?? null)
                : null;
  const baseOf = (k: Kind, slot = '') =>
    k === 'under' ? (lib.parts.base?.grey ?? [187, 181, 175]) : k === 'cloth' ? (lib.parts[parts.get(slot) ?? '']?.tone ?? [128, 128, 128]) : lib.skin;
  const shod = parts.has('feet') || parts.has('legs') || (parts.has('outfit') && !OWN_FEET.has(parts.get('outfit')!));
  const put = (i: number) => {
    const img = imgs[i];
    const { l, slot } = layers[i]!;
    if (img) g.drawImage(paint(img, l.f, l.k, colourOf(l.k, slot), baseOf(l.k, slot)), l.x, l.y);
  };
  // What hangs behind the body first (a pack, the back of long hair), then the rest in order.
  layers.forEach(({ l }, i) => l.z === 'behind' && put(i));
  // The body on its own canvas, so its bare feet can be hidden inside boots.
  const body = document.createElement('canvas');
  body.width = lib.width;
  body.height = lib.height;
  const bg = body.getContext('2d')!;
  layers.forEach(({ slot, l }, i) => {
    if (slot !== 'body' || l.z || (l.k === 'under' && !covering)) return;
    const img = imgs[i];
    if (img) bg.drawImage(paint(img, l.f, l.k, colourOf(l.k), baseOf(l.k)), l.x, l.y);
  });
  if (shod) bg.clearRect(0, lib.ankle + 12, lib.width, lib.height);
  g.drawImage(body, 0, 0);
  layers.forEach(({ slot, l }, i) => slot !== 'body' && !l.z && put(i));
  return true;
}
