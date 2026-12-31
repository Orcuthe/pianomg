/**
 * The hero, drawn from layers: one body, and over it a face, hair, a beard, a mark, clothes, an
 * outfit, a hat, a bag and things held, each a cut-out picture from art/hero (see art/hero/build.py).
 * Skin, hair and eye colours are painted on here, pixel by pixel, so a few pictures make every hero.
 */
import { DEFAULT_LOOK, type Look } from '@pianomg/keyquest-core';
import { artUrl } from './art.js';
// Bundled in, so it's there even where the page can't fetch files (opened from the disk).
import HERO from '../art/hero/hero.json';

type Kind = 'paint' | 'skin' | 'iris' | 'hair' | 'under';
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

/** What's worn over the look: parts from the Market (or later, the Forge). */
export interface Extras {
  outfit?: string;
  head?: string;
  back?: string;
  near?: string;
  far?: string;
}

/** The order the layers go down in, back to front. */
const ORDER = ['body', 'face', 'mark', 'bottoms', 'feet', 'top', 'outfit', 'back', 'beard', 'hair', 'head', 'near', 'far'] as const;
/** Outfits that show their own bare feet (sandals): the body's feet stay. */
const OWN_FEET = new Set(['outfits4-2']);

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
    const data = g.getImageData(0, 0, c.width, c.height);
    tint(data.data, kind, rgb(colour), base);
    g.putImageData(data, 0, 0);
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

/** The parts to draw for a look and what's worn over it, by slot. */
export function partsFor(lib: Library, look: Look, extras: Extras = {}): Map<string, string> {
  const has = (id: string | null | undefined): id is string => !!id && !!lib.parts[id];
  const out = new Map<string, string>([['body', 'base']]);
  if (has(look.face)) out.set('face', look.face);
  if (has(look.mark)) out.set('mark', look.mark);
  if (has(extras.outfit)) out.set('outfit', extras.outfit);
  else {
    out.set('top', has(look.top) ? look.top : DEFAULT_LOOK.top);
    out.set('bottoms', has(look.bottoms) ? look.bottoms : DEFAULT_LOOK.bottoms);
    if (has(look.feet)) out.set('feet', look.feet);
  }
  if (has(look.beard)) out.set('beard', look.beard);
  // What's worn goes where its picture belongs (a miner's lamp, though a light, is worn on the head).
  for (const s of ['head', 'back', 'near', 'far'] as const) {
    const id = extras[s];
    if (has(id)) out.set(lib.parts[id]!.slot, id);
  }
  // Under a hat or helmet, the hair is hidden.
  // A style no longer in the library (saved before it was redrawn) falls back to the default.
  const hair = has(look.hair) ? look.hair : look.hair && has(DEFAULT_LOOK.hair) ? DEFAULT_LOOK.hair : null;
  const head = out.get('head');
  if ((!head || lib.parts[head]!.keepHair) && hair) out.set('hair', hair);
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
  const covering = lib.parts[parts.get('outfit') ?? parts.get('top') ?? '']?.tone;
  const colourOf = (k: Kind) => (k === 'skin' ? look.skin : k === 'iris' ? look.eyes : k === 'hair' ? look.hairColour : k === 'under' && covering ? hex(covering) : null);
  const baseOf = (k: Kind) => (k === 'under' ? (lib.parts.base?.grey ?? [187, 181, 175]) : lib.skin);
  const shod = parts.has('feet') || (parts.has('outfit') && !OWN_FEET.has(parts.get('outfit')!));
  const put = (i: number) => {
    const img = imgs[i];
    const { l } = layers[i]!;
    if (img) g.drawImage(paint(img, l.f, l.k, colourOf(l.k), baseOf(l.k)), l.x, l.y);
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
