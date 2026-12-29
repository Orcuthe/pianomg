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
  /** Centre across, base down and width, as percentages of the whole ground picture. */
  readonly x: number;
  readonly base: number;
  readonly width: number;
  /** Shown even before the game has its place, as part of the village (it opens nothing until then). */
  readonly still?: boolean;
}

/**
 * The part of the ground picture the map shows, as percentages: most of the sky is cut away, so the
 * village fills the frame. The map's shape follows from it (set in CSS as --crop-w and --crop-h).
 */
const CROP = { left: 14, top: 28, width: 72, height: 58 };

/**
 * The village, laid out round the square and along the paths painted in the ground picture. Each
 * piece's width comes from its real height (a cottage about 6 m, the tower 16 m, a villager 1.7 m) and
 * how far back it stands, matched to the perspective of the painted lamp posts, so everything is to one
 * scale. Drawn farthest first, so nearer things stand in front. Worked out by a layout script
 * (sizes: height as a share of the ground = 0.092 x (base - 35) x metres).
 */
const PIECES: readonly Piece[] = [
  { art: 'village-observatory', opens: ['toObservatory'], x: 80, base: 47, width: 9.18 },
  { art: 'deco-cottage-3', opens: [], x: 38, base: 48, width: 5.72 },
  { art: 'village-tower', opens: ['toTower'], x: 48, base: 49.5, width: 9.42 },
  { art: 'deco-cottage-2', opens: [], x: 31, base: 50, width: 7.45 },
  { art: 'village-mine', opens: ['toMine'], x: 19, base: 50, width: 6.85 },
  { art: 'village-golemyard', opens: ['toYard', 'toCaves'], x: 62, base: 51, width: 9.25 },
  { art: 'deco-cottage-1', opens: [], x: 22, base: 53, width: 8.23 },
  { art: 'village-lab', opens: ['toLab'], x: 77, base: 54, width: 8.96 },
  { art: 'deco-orchard', opens: [], x: 14, base: 57, width: 8.51 },
  { art: 'village-wall', opens: ['toDefend'], x: 84, base: 58.5, width: 11.78 },
  { art: 'village-market', opens: ['toMarket'], x: 43, base: 59.5, width: 10.3, still: true },
  { art: 'village-tavern', opens: ['toTavern'], x: 27, base: 62, width: 15.15, still: true },
  { art: 'village-forge', opens: ['toForge'], x: 69, base: 63.5, width: 14.66 },
  { art: 'village-well', opens: [], x: 55, base: 64.5, width: 7.08 },
  { art: 'village-mill', opens: ['toMill'], x: 17, base: 66.5, width: 21.28, still: true },
  { art: 'deco-barrels', opens: [], x: 62, base: 67, width: 4.36 },
  { art: 'village-road', opens: ['toTravel'], x: 79, base: 69, width: 7.5 },
  { art: 'deco-haycart', opens: [], x: 85, base: 72, width: 9.38 },
  { art: 'village-dash', opens: ['toDash'], x: 60, base: 75, width: 11.78 },
  { art: 'deco-cottage-4', opens: [], x: 88, base: 79, width: 23.63 },
  { art: 'folk-water', opens: [], x: 52, base: 66, width: 2.79 },
  { art: 'folk-baker', opens: [], x: 40, base: 65.5, width: 2.3 },
  { art: 'folk-cat', opens: [], x: 63.5, base: 67.5, width: 3.11 },
  { art: 'folk-goat', opens: [], x: 36, base: 71, width: 3.61 },
  { art: 'folk-chickens', opens: [], x: 31, base: 70, width: 1.64 },
  { art: 'folk-children', opens: [], x: 48, base: 70, width: 3.06 },
  { art: 'folk-bench', opens: [], x: 70, base: 70, width: 3.37 },
  { art: 'folk-horsecart', opens: [], x: 75, base: 76, width: 7.49 },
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

/** On a small screen the signs stay hidden: the first tap on a building shows its sign, the second goes in. */
const small = (): boolean => matchMedia('(max-width: 560px)').matches;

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
  map.style.setProperty('--crop-w', String(CROP.width));
  map.style.setProperty('--crop-h', String(CROP.height));
  const stage = document.createElement('div');
  stage.className = 'stage';
  stage.style.width = `${(100 * 100) / CROP.width}%`;
  stage.style.left = `${(-CROP.left * 100) / CROP.width}%`;
  stage.style.top = `${(-CROP.top * 100) / CROP.height}%`;
  const ground = picture('village-ground', 'ground');
  // Without the ground there is no map: leave the list on its own.
  ground.addEventListener('error', () => {
    map.hidden = true;
  });
  stage.append(ground);

  let chosen: HTMLElement | null = null;
  let chosenSign: HTMLElement | null = null;
  const signs: HTMLElement[] = [];
  // Farthest first, so nearer things stand in front.
  for (const piece of [...PIECES].sort((a, b) => a.base - b.base)) {
    const target = piece.opens.map((id) => document.getElementById(id)).find((b) => b !== null);
    if (piece.opens.length > 0 && !target && !piece.still) continue; // A place the game doesn't have yet.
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
      // The sign hangs on a layer above every building, so a nearer building never hides it.
      const sign = Object.assign(document.createElement('span'), { className: 'sign', textContent: name });
      sign.style.left = spot.style.left;
      sign.style.top = spot.style.top;
      // Near the edges of the map, hang the sign inwards so it stays in view.
      const shown = (piece.x - CROP.left) / CROP.width;
      if (shown < 0.15 || shown > 0.85) sign.style.transform = `translate(${shown < 0.15 ? -15 : -85}%, -35%)`;
      signs.push(sign);
      spot.addEventListener('pointerenter', () => sign.classList.add('lit'));
      spot.addEventListener('pointerleave', () => sign.classList.remove('lit'));
      spot.addEventListener('click', () => {
        if (small() && chosen !== spot) {
          chosen?.classList.remove('chosen');
          chosenSign?.classList.remove('chosen');
          chosen = spot;
          chosenSign = sign;
          spot.classList.add('chosen');
          chosenSign?.classList.add('chosen');
          return;
        }
        (target as HTMLElement).click();
      });
    } else {
      spot.setAttribute('aria-hidden', 'true');
    }
    stage.append(spot);
  }
  stage.append(...signs);
  map.append(stage);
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
  tavernScreen: 'place-tavern',
  millScreen: 'place-mill',
  marketScreen: 'place-market',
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
