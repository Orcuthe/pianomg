/**
 * How the pupil's hero looks: a face, hair, a beard and a mark if wanted, skin, hair and eye
 * colours, and the everyday clothes chosen at the start. Each choice names a part of the hero's
 * picture library (the app's art/hero/hero.json); the colours are painted on by the app. The
 * Market's outfits, hats and the like are worn over these (see market.ts).
 */

export interface Look {
  /** A face part, or null for the hero's own face. */
  face: string | null;
  /** A hairstyle part, or null for none. */
  hair: string | null;
  hairColour: string;
  beard: string | null;
  mark: string | null;
  skin: string;
  eyes: string;
  top: string;
  bottoms: string;
  /** Boots or shoes, or null for bare feet. */
  feet: string | null;
  /** The clothes' colours, dyed (CLOTH_COLOURS), or null for as made. */
  topColour: string | null;
  bottomsColour: string | null;
  feetColour: string | null;
}

/** Skin colours, lightest first. */
export const SKIN_TONES: readonly string[] = ['#f7d9c4', '#efc4a4', '#d99d7b', '#c4865f', '#a66b47', '#88543a', '#6c412c', '#4e2f21'];

/** Hair colours: the natural ones, then a few from the fairy tales. */
export const HAIR_COLOURS: readonly string[] = [
  '#231c18', '#4a2f1f', '#7a4a2b', '#9a3f1e', '#c8642a', '#d6a84c', '#ecd395', '#a9a6a2', '#efece6',
  '#3b6fd1', '#3f9a55', '#8a4fc9', '#e07aa8',
];

/** Dyes for clothes: undyed linen, then the dyer's colours. */
export const CLOTH_COLOURS: readonly string[] = [
  '#e8dcc4', '#c9a27a', '#8a5a35', '#5a3a26', '#b8862b', '#8a2e2a', '#6a2238', '#5e3a5e',
  '#2f4f7f', '#1f2f4a', '#3e5f3a', '#7a8450', '#9a9aa0', '#3a3a3e',
];

export const EYE_COLOURS: readonly string[] = ['#6b4226', '#8a6a2f', '#4f8a4a', '#4a7fbf', '#8a949e', '#c08a2a', '#8a5ac0'];

export const DEFAULT_LOOK: Readonly<Look> = {
  face: null,
  hair: 'hair14-3',
  hairColour: '#7a4a2b',
  beard: null,
  mark: null,
  skin: '#d99d7b',
  eyes: '#6b4226',
  top: 'top-tunic',
  bottoms: 'bottoms-trousers',
  feet: 'feet-boots',
  topColour: null,
  bottomsColour: null,
  feetColour: null,
};

const COLOUR = /^#[0-9a-f]{6}$/i;
const PART = /^[a-z][a-z0-9-]{0,40}$/;

/**
 * A saved look, checked for shape: colours as #rrggbb, parts as plain names. Anything missing or
 * malformed falls back to the default. Whether a part exists is for the app to check, against its
 * pictures. Undefined if there's no look saved at all.
 */
export function parseLook(data: unknown): Look | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as Record<string, unknown>;
  const part = (k: keyof Look, nullable: boolean): string | null => {
    const v = d[k];
    if (v === null && nullable) return null;
    return typeof v === 'string' && PART.test(v) ? v : (DEFAULT_LOOK[k] as string | null);
  };
  const colour = (k: keyof Look): string => {
    const v = d[k];
    return typeof v === 'string' && COLOUR.test(v) ? v.toLowerCase() : (DEFAULT_LOOK[k] as string);
  };
  const dye = (k: keyof Look): string | null => {
    const v = d[k];
    return typeof v === 'string' && COLOUR.test(v) ? v.toLowerCase() : null;
  };
  return {
    face: part('face', true),
    hair: part('hair', true),
    hairColour: colour('hairColour'),
    beard: part('beard', true),
    mark: part('mark', true),
    skin: colour('skin'),
    eyes: colour('eyes'),
    top: part('top', false) as string,
    bottoms: part('bottoms', false) as string,
    feet: part('feet', true),
    topColour: dye('topColour'),
    bottomsColour: dye('bottomsColour'),
    feetColour: dye('feetColour'),
  };
}
