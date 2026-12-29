/**
 * The painted art: the village map on the home screen, a picture at the top of each place, and the
 * teachers' faces. The pictures live in art/ beside the game's page (see art/CREDITS.md). Each piece only
 * appears if the game has the place it leads to, and if a picture fails to load the game carries on
 * exactly as before, with its own drawn scenes.
 */

const ART = 'art/';

/** The address of a picture in the art folder. */
export function artUrl(name: string): string {
  return `${ART}${name}.webp`;
}

/** One building on the village map: where it stands, and which place it opens. */
interface Piece {
  readonly art: string;
  /** The home screen buttons it can stand for: the first that exists is used. */
  readonly opens: readonly string[];
  /** Centre across, base down and width, as percentages of the map. */
  readonly x: number;
  readonly base: number;
  readonly width: number;
}

/** Laid out on the village ground, farthest first, so nearer buildings stand in front. */
const PIECES: readonly Piece[] = [
  { art: 'village-mine', opens: ['toMine'], x: 9, base: 63, width: 13 },
  { art: 'village-golemyard', opens: ['toYard', 'toCaves'], x: 47, base: 57, width: 14 },
  { art: 'village-tower', opens: ['toTower'], x: 28, base: 58, width: 7.5 },
  { art: 'village-lab', opens: ['toLab'], x: 70, base: 59, width: 11 },
  { art: 'village-observatory', opens: ['toObservatory'], x: 87, base: 40, width: 9 },
  { art: 'village-wall', opens: ['toDefend'], x: 89, base: 64, width: 13 },
  { art: 'village-well', opens: [], x: 50, base: 72, width: 7 },
  { art: 'village-dash', opens: ['toDash'], x: 66, base: 84, width: 14 },
  { art: 'village-forge', opens: ['toForge'], x: 25, base: 90, width: 19 },
  { art: 'village-road', opens: ['toTravel'], x: 90, base: 92, width: 11 },
];

/** A picture, hidden for good if it can't be loaded. */
function picture(name: string, className: string): HTMLImageElement {
  const img = document.createElement('img');
  img.className = className;
  img.src = artUrl(name);
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  img.addEventListener('error', () => {
    img.hidden = true;
  });
  return img;
}

/**
 * The village as a painted map, put in front of the list of places. Each building opens its place by
 * pressing that place's own button, so the map adds nothing new to keep in step: the list stays, with its
 * summaries, for anyone who prefers it.
 */
export function buildVillageMap(before: Element): void {
  const map = document.createElement('div');
  map.className = 'villagemap';
  map.setAttribute('role', 'group');
  map.setAttribute('aria-label', 'Map of the village');
  map.style.backgroundImage = `url(${artUrl('village-ground')})`;
  // Without the ground there is no map: leave the list on its own.
  const probe = new Image();
  probe.addEventListener('error', () => {
    map.hidden = true;
  });
  probe.src = artUrl('village-ground');

  for (const piece of PIECES) {
    const target = piece.opens.map((id) => document.getElementById(id)).find((b) => b !== null);
    if (piece.opens.length > 0 && !target) continue; // A place the game doesn't have yet.
    const name = target?.querySelector('strong')?.textContent ?? '';
    const spot = document.createElement(target ? 'button' : 'div');
    spot.className = target ? 'spot' : 'spot still';
    spot.style.left = `${piece.x}%`;
    spot.style.top = `${piece.base}%`;
    spot.style.width = `${piece.width}%`;
    spot.append(picture(piece.art, 'piece'));
    if (target) {
      spot.dataset['opens'] = target.id;
      spot.setAttribute('aria-label', name);
      spot.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: name }));
      spot.addEventListener('click', () => (target as HTMLElement).click());
    } else {
      spot.setAttribute('aria-hidden', 'true');
    }
    map.append(spot);
  }
  before.before(map);
}

/** The picture at the top of each place's own screen. */
const BANNERS: Readonly<Record<string, string>> = {
  forgeScreen: 'place-forge',
  labScreen: 'place-lab',
  cavesScreen: 'place-golemyard',
  yardScreen: 'place-golemyard',
  towerScreen: 'place-tower-study',
  mineScreen: 'place-minerails',
  observatoryScreen: 'place-observatory',
  roostScreen: 'place-roost',
  travelScreen: 'setting-forest',
};

/** Puts each place's picture under its heading row. */
export function addBanners(): void {
  for (const [screen, art] of Object.entries(BANNERS)) {
    const section = document.getElementById(screen);
    const heading = section?.firstElementChild;
    if (!heading || section.querySelector('.placebanner')) continue;
    const banner = document.createElement('div');
    banner.className = 'placebanner';
    banner.setAttribute('aria-hidden', 'true');
    banner.append(picture(art, 'backdrop'));
    heading.after(banner);
  }
}

/** A teacher's painted face, or nothing if it can't be loaded (the caller keeps a drawn one to fall back on). */
export function face(who: string, fallback: () => string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'face';
  const img = document.createElement('img');
  img.src = artUrl(`face-${who}`);
  img.alt = '';
  img.addEventListener('error', () => {
    box.innerHTML = fallback();
  });
  box.append(img);
  return box;
}
