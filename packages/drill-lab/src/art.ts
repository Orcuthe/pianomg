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

/** One place in the village picture: the part of it to tap, and which place it opens. */
interface Area {
  /** The home screen buttons it can stand for: the first that exists is used. */
  readonly opens: readonly string[];
  /** Left, top, right and bottom, as percentages of the picture. */
  readonly box: readonly [number, number, number, number];
  /** How far down the box its sign hangs, as a percentage (the top, unless it would crowd a neighbour's). */
  readonly sign?: number;
  /** Painted in but not open yet: it opens nothing, and has no sign. */
  readonly still?: boolean;
}

/**
 * The village, painted as one picture (Sam's, 30 December 2026). Each place is a box over its
 * building; its sign hangs above the box. Key Dash starts at the START arch; the Mine Rails at the mine's mouth. Places the game
 * doesn't have yet (the Mill, the Market) are part of the picture but can't be tapped.
 */
const AREAS: readonly Area[] = [
  { opens: ['toTower'], box: [26, 3, 40, 35] },
  { opens: ['toLab'], box: [30, 36, 50, 57] },
  { opens: ['toYard', 'toCaves'], box: [55, 34, 75, 50] },
  { opens: ['toDefend'], box: [76, 14, 99, 42] },
  { opens: ['toMine'], box: [3, 50, 18, 68] },
  { opens: ['toTavern'], box: [49, 53, 69, 78] },
  { opens: ['toMill'], box: [19, 64, 30, 84], still: true },
  { opens: ['toForge'], box: [31, 69, 46, 86] },
  { opens: ['toDash'], box: [5, 71, 15, 86] },
  { opens: ['toMarket'], box: [72, 63, 99, 97], still: true },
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

/** On a small screen the signs stay hidden: the first tap on a place shows its sign, the second goes in. */
const small = (): boolean => matchMedia('(max-width: 560px)').matches;

/**
 * The village as a painted map, put in front of the list of places. Each place opens by pressing
 * that place's own button, so the map adds nothing new to keep in step: the list stays, with its
 * summaries, for anyone who prefers it.
 */
export function buildVillageMap(before: Element): void {
  const map = document.createElement('div');
  map.className = 'villagemap';
  map.setAttribute('role', 'group');
  map.setAttribute('aria-label', 'Map of the village');
  const ground = picture('village', 'ground');
  // Without the picture there is no map: leave the list on its own.
  ground.addEventListener('error', () => {
    map.hidden = true;
  });
  map.append(ground);

  let chosen: HTMLElement | null = null;
  for (const area of AREAS) {
    if (area.still) continue;
    const target = area.opens.map((id) => document.getElementById(id)).find((b) => b !== null);
    if (!target) continue; // A place the game doesn't have.
    const name = target.querySelector('strong')?.textContent ?? '';
    const [l, t, r, b] = area.box;
    const spot = document.createElement('button');
    spot.className = 'spot';
    spot.dataset['opens'] = target.id;
    spot.setAttribute('aria-label', name);
    Object.assign(spot.style, { left: `${l}%`, top: `${t}%`, width: `${r - l}%`, height: `${b - t}%` });
    const sign = Object.assign(document.createElement('span'), { className: 'sign', textContent: name });
    // Near the edges, hang the sign inwards so it stays in view.
    const mid = (l + r) / 2;
    if (mid < 15 || mid > 85) sign.style.transform = `translate(${mid < 15 ? 0 : -100}%, -50%)`;
    sign.style.left = `${mid < 15 ? 0 : mid > 85 ? 100 : 50}%`;
    if (area.sign) sign.style.top = `${area.sign}%`;
    spot.append(sign);
    spot.addEventListener('click', () => {
      // On a phone the first tap shows the sign, the second goes in.
      if (small() && chosen !== spot) {
        chosen?.classList.remove('chosen');
        chosen = spot;
        spot.classList.add('chosen');
        return;
      }
      target.click();
    });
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
