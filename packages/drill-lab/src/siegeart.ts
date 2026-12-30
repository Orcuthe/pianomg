import { parseNote, staffPosition, type DrillNote, type Target } from '@pianomg/drill-engine';
import { BASS_CLEF_CURL, BASS_CLEF_DOTS, TREBLE_CLEF } from './clefs.js';
import { Effects, OGRE_DEFS, OgreSprite, type Armour, type OgreLook } from './ogre.js';
import { VultureFlock } from './vulture.js';

/**
 * The battlefield for Defend the Village: a grand stave across the screen with the village tower in
 * the middle, sky above and meadow below. Treble notes come from the right, carried by ogres walking
 * below their boulders; bass notes from the left, carried by vultures flying above theirs. Each
 * boulder (the note) travels along its own line or space, with ledger lines as on sheet music, and
 * archers shoot from the tower's slits straight along the line of the note played. The attackers are
 * sprites (`ogre.ts`, `vulture.ts`), animated here every frame; the app moves them with `place()`.
 *
 * The tower and the attackers are faded, so the stave, the clefs and the boulders stand out. The
 * tower's stone courses line up with the stave's lines; it carries both clefs, the bass clef's dots
 * a split window, with slits facing the treble road on the right and the bass road on the left.
 *
 * Layers, back to front: sky and meadow, the ogres' bodies, the stave, the tower, the boulders
 * (always above the lines, so no note is hidden), then arrows and effects.
 */

const NS = 'http://www.w3.org/2000/svg';
/** The field's height; the staves sit where they always have, with meadow below for the ogres' feet. */
export const FIELD_H = 320;
const SPACE = 12;
const TREBLE_BOTTOM = 124; // E4
const BASS_BOTTOM = 232; // G2
const WALL_HALF = 28;
/** Narrowest and widest field: shorter roads make room for a bigger stave when the screen allows. */
export const FIELD_MIN_W = 560;
/** Kept close to the portrait width, so a raider takes about as long, and moves about as fast, on any screen. */
const MAX_W = 640;
/** Where the vellum behind the stave ends, and the meadow begins. */
const VELLUM_TOP = 44;
const VELLUM_BOTTOM = 266;

/** Height on the battlefield of a note on its own stave. */
export function noteY(note: DrillNote): number {
  const pos = staffPosition(note.pitch);
  return note.clef === 'treble' ? TREBLE_BOTTOM - (pos - 30) * (SPACE / 2) : BASS_BOTTOM - (pos - 18) * (SPACE / 2);
}

/** Where a key signature's sharps and flats sit, in order, on each stave. */
const KEY_PLACES = {
  sharp: { treble: ['F5', 'C5', 'G5', 'D5', 'A4', 'E5', 'B4'], bass: ['F3', 'C3', 'G3', 'D3', 'A2', 'E3', 'B2'] },
  flat: { treble: ['B4', 'E5', 'A4', 'D5', 'G4', 'C5', 'F4'], bass: ['B2', 'E3', 'A2', 'D3', 'G2', 'C3', 'F2'] },
} as const;
/** Room each sharp or flat of a key signature takes, beside the tower. */
const KEY_STEP = 10;

/** Ledger lines a note needs, as heights. */
function ledgers(note: DrillNote): number[] {
  const pos = staffPosition(note.pitch);
  const [low, high] = note.clef === 'treble' ? [30, 38] : [18, 26];
  const out: number[] = [];
  for (let p = low - 2; p >= pos; p -= 2) out.push(p);
  for (let p = high + 2; p <= pos; p += 2) out.push(p);
  return out.map((p) => (note.clef === 'treble' ? TREBLE_BOTTOM - (p - 30) * (SPACE / 2) : BASS_BOTTOM - (p - 18) * (SPACE / 2)));
}

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

/** What the battlefield needs of an attacker: ogres and vultures both have these. */
interface Attacker {
  x: number;
  readonly boulder: [number, number];
  readonly depth: number;
  raise(): void;
  update(dt: number): void;
  remove(): void;
  stagger(newY: number, ledgers: number[]): void;
  knockOut(onDone: () => void): void;
  smash(face: number, onImpact: (x: number, y: number) => void, onDone: () => void): void;
}

/** How each kind of ogre looks: grunts small and green, brutes bigger, chieftains crowned. */
const KINDS: Record<string, { skin: string; scale: number; crown: boolean }> = {
  grunt: { skin: '#8fae66', scale: 0.52, crown: false },
  brute: { skin: '#9d9a5c', scale: 0.58, crown: false },
  chieftain: { skin: '#7f9f78', scale: 0.63, crown: true },
};

/** Armour shows the hits an ogre can take: a helmet for one more, shoulder plates for another. */
function armourFor(hits: number): Armour[] {
  return hits >= 3 ? ['shoulders', 'helm'] : hits === 2 ? ['helm'] : [];
}

interface Arrow {
  el: SVGGElement;
  from: number;
  to: () => number;
  y: () => number;
  age: number;
  dur: number;
  wisp: number;
  tint: string;
  land: (() => void) | null;
}

export class Battlefield {
  private svg!: SVGSVGElement;
  private glow: SVGElement | null = null;
  private clarityLines: SVGElement | null = null;
  /** When each attacker was last placed, for smooth knock-backs. */
  private readonly placed = new Map<number, number>();
  private layers!: { bodies: SVGGElement; rocks: SVGGElement; fx: SVGGElement };
  private tower!: SVGGElement;
  private cracks!: SVGGElement;
  private flashes!: SVGGElement;
  private fx!: Effects;
  private W = MAX_W;
  private sprites = new Map<number, Attacker>();
  /** Sprites still animating after their target is gone (knocked out, or smashing the tower). */
  private leaving = new Set<Attacker>();
  private arrows: Arrow[] = [];
  /** Arrows in flight towards each target, so its hit plays out when the arrow lands. */
  private incoming = new Map<number, Arrow>();
  private order = '';
  private last = 0;

  constructor(private readonly host: HTMLElement) {
    const frame = (now: number) => {
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
      this.last = now;
      if (this.svg?.isConnected) this.animate(dt);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** The tower stands at the left edge, its carved clefs the stave's clefs; every raider comes in from the right. */
  private get wallX(): number {
    return 18 + WALL_HALF;
  }

  /** Where the roads start (clear of the clefs) and end (at the tower, close enough to strike it). */
  /**
   * Room a vulture flock needs on its road, as a share of the road: a three-bird flock is about 100 units
   * across, so on a narrow screen only one fits at a time.
   */
  flockGap(): number {
    const [from, to] = this.road('right');
    return Math.min(0.95, 110 / Math.max(1, Math.abs(to - from)));
  }

  /** Both lanes run from the right edge to the tower: vultures on the treble, ogres on the bass. */
  private road(side: 'left' | 'right'): [number, number] {
    void side;
    return [this.W - 40, this.wallX + WALL_HALF + 30 + Math.abs(this.key) * KEY_STEP];
  }

  /** The key, if the raiders' notes are in one: sharps positive, flats negative. */
  private key = 0;

  /** Draw the empty field: sky, meadow, staves, clefs and the tower. */
  reset(landmarks: boolean, key = 0): void {
    this.key = key;
    this.host.innerHTML = '';
    this.clear();
    const aspect = (this.host.clientWidth || 1000) / (this.host.clientHeight || FIELD_H);
    this.W = Math.round(Math.max(FIELD_MIN_W, Math.min(MAX_W, FIELD_H * aspect)));
    const W = this.W;
    const H = FIELD_H;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': 'The village tower, with ogres approaching along the stave' });
    this.svg = svg;
    const defs = el('defs', {}, svg);
    defs.innerHTML = `${OGRE_DEFS}
      <linearGradient id="fieldSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc4d6"/><stop offset="1" stop-color="#d8ebf1"/></linearGradient>
      <clipPath id="fieldClip"><rect width="${W}" height="${H}" rx="14"/></clipPath>
      <symbol id="fieldCloud" overflow="visible">
        <g fill="#c9d8e2" transform="translate(0 3)"><circle r="11"/><circle cx="14" cy="-7" r="15"/><circle cx="30" cy="-3" r="13"/><circle cx="42" cy="3" r="8"/><circle cx="-10" cy="4" r="7"/><rect x="-15" y="1" width="63" height="10" rx="5"/></g>
        <g fill="#fbfdff"><circle r="11"/><circle cx="14" cy="-7" r="15"/><circle cx="30" cy="-3" r="13"/><circle cx="42" cy="3" r="8"/><circle cx="-10" cy="4" r="7"/><rect x="-15" y="1" width="63" height="9" rx="4.5"/></g>
      </symbol>`;
    const scene = el('g', { 'clip-path': 'url(#fieldClip)' }, svg);
    el('rect', { width: W, height: H, fill: 'url(#fieldSky)' }, scene);
    for (const [x, y, k] of [
      [0.2, 24, 0.7],
      [0.68, 20, 0.9],
      [0.88, 30, 0.5],
      [0.42, 32, 0.45],
    ] as const)
      el('use', { href: '#fieldCloud', transform: `translate(${(W * x).toFixed(0)} ${y}) scale(${k})` }, scene);
    el('rect', { x: 0, y: VELLUM_BOTTOM - 6, width: W, height: H - VELLUM_BOTTOM + 6, fill: '#a6cf7c' }, scene);
    el('path', { d: `M0 ${H - 36} Q${W * 0.25} ${H - 52} ${W * 0.52} ${H - 40} T${W} ${H - 46} V${H} H0Z`, fill: '#82b25c' }, scene);
    el('path', { d: `M0 ${H - 14} Q${W * 0.3} ${H - 28} ${W * 0.6} ${H - 18} T${W} ${H - 20} V${H} H0Z`, fill: '#6b9a49' }, scene);
    el('rect', { x: 0, y: VELLUM_TOP, width: W, height: VELLUM_BOTTOM - VELLUM_TOP, fill: '#f6efdc', opacity: 0.9 }, scene);

    // Faded, so the stave, the clefs and the boulders stand out.
    const bodies = el('g', { class: 'bodies', opacity: 0.62 }, scene);
    const lines = el('g', { stroke: '#2b2b33', 'stroke-width': 1.3 }, scene);
    for (const bottom of [TREBLE_BOTTOM, BASS_BOTTOM]) {
      for (let i = 0; i < 5; i++) el('line', { x1: 14, x2: W - 14, y1: bottom - i * SPACE, y2: bottom - i * SPACE }, lines);
    }
    el('line', { x1: 14, x2: 14, y1: TREBLE_BOTTOM - 4 * SPACE, y2: BASS_BOTTOM, stroke: '#2b2b33', 'stroke-width': 1.6 }, scene);
    {
      const glow = el('g', { stroke: 'rgba(240,180,0,0.5)', 'stroke-width': 4, class: 'glow' }, scene);
      glow.style.display = landmarks ? '' : 'none';
      this.glow = glow;
      // A potion of clarity lights the Cs too: C5 and C3 in their spaces, and middle C.
      const cs = el('g', { stroke: 'rgba(240,180,0,0.32)', class: 'clarity' }, scene);
      cs.style.display = 'none';
      el('line', { x1: this.wallX + WALL_HALF, x2: W - 14, y1: TREBLE_BOTTOM - 2.5 * SPACE, y2: TREBLE_BOTTOM - 2.5 * SPACE, 'stroke-width': 8 }, cs);
      el('line', { x1: this.wallX + WALL_HALF, x2: W - 14, y1: BASS_BOTTOM - 1.5 * SPACE, y2: BASS_BOTTOM - 1.5 * SPACE, 'stroke-width': 8 }, cs);
      el('line', { x1: this.wallX + WALL_HALF, x2: W - 14, y1: TREBLE_BOTTOM + SPACE, y2: TREBLE_BOTTOM + SPACE, 'stroke-width': 4 }, cs);
      el('line', { x1: this.wallX + WALL_HALF, x2: W - 14, y1: BASS_BOTTOM - 5 * SPACE, y2: BASS_BOTTOM - 5 * SPACE, 'stroke-width': 4 }, cs);
      this.clarityLines = cs;
      el('line', { x1: this.wallX + WALL_HALF, x2: W - 14, y1: TREBLE_BOTTOM - SPACE, y2: TREBLE_BOTTOM - SPACE }, glow); // G4
      el('line', { x1: this.wallX + WALL_HALF, x2: W - 14, y1: BASS_BOTTOM - 3 * SPACE, y2: BASS_BOTTOM - 3 * SPACE }, glow); // F3
    }
    // No clefs at the stave's start: the ones carved in the tower are the stave's clefs.
    // A key signature, if any, just past the tower on both staves, as at the start of sheet music.
    if (key) {
      const sig = el('g', { class: 'keysig', fill: '#2b2b33', 'font-family': 'Bravura', 'font-size': 4 * SPACE }, scene);
      const places = KEY_PLACES[key > 0 ? 'sharp' : 'flat'];
      for (const clef of ['treble', 'bass'] as const)
        places[clef].slice(0, Math.abs(key)).forEach((name, i) => {
          const t = el('text', { x: this.wallX + WALL_HALF + 6 + i * KEY_STEP, y: noteY({ ...parseNote(name), clef }) }, sig);
          t.textContent = key > 0 ? '\uE262' : '\uE260';
        });
    }

    this.tower = this.drawTower(scene);
    this.cracks = el('g', { stroke: '#2a241c', 'stroke-width': 2, fill: 'none', 'stroke-linejoin': 'round' }, this.tower);
    this.flashes = el('g', {}, scene);
    const rocks = el('g', { class: 'rocks' }, scene);
    const fx = el('g', { class: 'fx' }, scene);
    this.layers = { bodies, rocks, fx };
    this.fx = new Effects(fx);
    this.host.appendChild(svg);
  }

  /**
   * The village tower: stone courses that line up with the stave's lines, battlements and a flag,
   * both clefs carved in it, the bass clef's dots a split window, slits facing the treble road on
   * the right and the bass road on the left, and a door. Faded, behind the stave and the boulders.
   */
  private drawTower(parent: SVGGElement): SVGGElement {
    const x0 = this.wallX - WALL_HALF;
    const x1 = this.wallX + WALL_HALF;
    const top = 16;
    const bottom = FIELD_H - 10;
    const g = el('g', { class: 'tower' }, parent);
    // Faded by being pale and quiet rather than see-through, so it still reads as solid stone.
    const body = el('g', {}, g);
    let s = `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${bottom - top}" fill="#bdb7ab" stroke="#958f83" stroke-width="2"/>`;
    // Courses a stave space high, so the joints fall on the stave's lines (which are 12 apart, from 76).
    for (let r = 0, y = top + 1; y < bottom - 2; r++, y += SPACE) {
      const h = Math.min(SPACE - 1.5, bottom - 2 - y);
      for (let x = x0 + 1.5 - (r % 2 ? 8 : 0); x < x1 - 1.5; x += 16) {
        const a = Math.max(x0 + 1.5, x);
        const b = Math.min(x1 - 1.5, x + 15);
        if (b - a > 3) s += `<rect x="${a.toFixed(1)}" y="${y.toFixed(1)}" width="${(b - a).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${(r * 3 + Math.round(x)) % 5 < 2 ? '#d6d1c6' : '#dfdad0'}"/>`;
      }
    }
    for (let c = 0; c < 4; c++) s += `<rect x="${x0 + c * ((x1 - x0 - 10) / 3)}" y="${top - 12}" width="10" height="13" fill="#dfdad0" stroke="#958f83" stroke-width="2"/>`;
    s += `<path d="M${this.wallX} ${top - 12} V${top - 30}" stroke="#958f83" stroke-width="2"/><path d="M${this.wallX} ${top - 29} L${this.wallX + 16} ${top - 24} L${this.wallX} ${top - 19}Z" fill="#e2c36e" stroke="#a8955e" stroke-width="1.5"/>`;
    // A slit window, centred in a course (a stave space).
    const slit = (x: number, y: number, w = 4, h = 8) =>
      `<rect x="${(x - w / 2 - 2).toFixed(1)}" y="${(y - h / 2 - 1.5).toFixed(1)}" width="${w + 4}" height="${h + 3}" rx="2" fill="#ebe7de"/><rect x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w}" height="${h}" rx="1.5" fill="#4a453d"/>`;
    // Slits on the right face, where the raiders come from: the treble's and the bass's.
    for (let i = 0; i < 4; i++) s += slit(x1 - 6, TREBLE_BOTTOM - SPACE / 2 - i * SPACE);
    for (let i = 0; i < 4; i++) s += slit(x1 - 6, BASS_BOTTOM - SPACE / 2 - i * SPACE);
    // The door, at the foot of the tower.
    const d0 = this.wallX - 11;
    const d1 = this.wallX + 11;
    s += `<path d="M${d0 - 2} ${bottom} V${bottom - 22} Q${this.wallX} ${bottom - 40} ${d1 + 2} ${bottom - 22} V${bottom}Z" fill="#ebe7de"/><path d="M${d0} ${bottom} V${bottom - 21} Q${this.wallX} ${bottom - 36} ${d1} ${bottom - 21} V${bottom}Z" fill="#b39a7c" stroke="#8a7458" stroke-width="1.6"/>`;
    s += `<path d="M${d0} ${bottom - 18} H${d1} M${d0} ${bottom - 7} H${d1}" stroke="#8d8f93" stroke-width="2"/>`;
    body.innerHTML = s;
    // The clefs, carved: a light lower edge where the groove catches the light, the groove darker.
    const k = SPACE / 250;
    const carve = (path: string, x: number, y: number) =>
      `<path d="${path}" transform="translate(${(x + 0.8).toFixed(1)} ${(y + 1).toFixed(1)}) scale(${k} ${-k})" fill="#efe9dc" opacity=".8"/><path d="${path}" transform="translate(${x.toFixed(1)} ${y}) scale(${k} ${-k})" fill="#4a453d"/>`;
    const carving = el('g', {}, g);
    const bassX = this.wallX - 17;
    let c = carve(TREBLE_CLEF, this.wallX - (671 * k) / 2 - 2, TREBLE_BOTTOM - SPACE) + carve(BASS_CLEF_CURL, bassX, BASS_BOTTOM - 3 * SPACE);
    // The bass clef's dots: one window, split by the F line's joint.
    const dotX = bassX + BASS_CLEF_DOTS.x * k;
    const dot = BASS_CLEF_DOTS.size * k;
    for (const y of [BASS_BOTTOM - 3.5 * SPACE, BASS_BOTTOM - 2.5 * SPACE]) c += slit(dotX, y, dot, SPACE - 4);
    carving.innerHTML = c;
    return g;
  }

  /** A new ogre at the start of its road. */
  spawn(target: Target): void {
    let sprite: Attacker;
    if (target.side === 'right') {
      // Treble: a flock of vultures, one bird for each hit it takes, flying in from the right.
      sprite = new VultureFlock(this.layers, this.fx, target.hitsLeft, -1, noteY(target.note), ledgers(target.note), FIELD_H - 22);
    } else {
      // Bass: an ogre, lumbering in from the right.
      const kind = KINDS[target.tag ?? 'grunt'] ?? KINDS.grunt!;
      const look: OgreLook = { ...kind, armour: armourFor(target.hitsLeft), facing: 1 };
      sprite = new OgreSprite(this.layers, this.fx, look, noteY(target.note), ledgers(target.note));
    }
    this.sprites.set(target.id, sprite);
    // Straight to the start of its road: no slide from wherever a new sprite begins.
    this.placed.delete(target.id);
    const [from] = this.road(target.side);
    sprite.x = from;
    this.place(target, 0);
  }

  /** Move an ogre along its road: `progress` 0 at the start, 1 at the tower. */
  place(target: Target, progress: number): void {
    const sprite = this.sprites.get(target.id);
    if (!sprite) return;
    const [from, to] = this.road(target.side);
    const x = from + (to - from) * progress;
    // Knocked back, or shunted by a flock knocked into it: slide there rather than jump.
    const t = performance.now() / 1000;
    const dt = Math.min(0.1, t - (this.placed.get(target.id) ?? t));
    this.placed.set(target.id, t);
    sprite.x = Math.abs(x - sprite.x) < 2.5 || !dt ? x : sprite.x + (x - sprite.x) * Math.min(1, dt * 7);
  }

  /** A hit that didn't stop it: when the arrow lands, it drops its boulder and lifts it to its new note. */
  stagger(target: Target): void {
    const sprite = this.sprites.get(target.id);
    if (!sprite) return;
    const y = noteY(target.note);
    const ls = ledgers(target.note);
    this.whenHit(target, () => sprite.stagger(y, ls));
  }

  /** Stopped: when the arrow lands, the boulder falls on its head and it's knocked out. */
  defeat(target: Target): void {
    const sprite = this.sprites.get(target.id);
    if (!sprite) return;
    this.sprites.delete(target.id);
    this.leaving.add(sprite);
    this.whenHit(target, () => sprite.knockOut(() => this.leaving.delete(sprite)));
  }

  private whenHit(target: Target, act: () => void) {
    const arrow = this.incoming.get(target.id);
    if (arrow) arrow.land = act;
    else act();
  }

  /**
   * An arrow from the tower, straight along the line or space of the note played. Aimed at an
   * ogre's boulder it stops there; otherwise it flies off the edge, on both sides, so the child sees
   * which row they played. It wobbles a little as it flies, never leaving the line, trailing wisps.
   */
  shoot(note: DrillNote, at: { target: Target; progress: number } | null): void {
    const y = noteY(note);
    // Every arrow flies right, from the tower's right face; a miss flies off the edge.
    const sides: Array<'left' | 'right'> = at ? [at.target.side] : ['right'];
    for (const side of sides) {
      void side;
      const dir = 1;
      const from = this.wallX + dir * (WALL_HALF + 3);
      const sprite = at ? this.sprites.get(at.target.id) : null;
      const to = sprite ? () => sprite.boulder[0] - dir * 10 : () => this.W - 6;
      const dist = Math.abs(to() - from);
      const g = el('g', { transform: `translate(${from} ${y}) scale(${dir} 1)` }, this.layers.fx);
      g.innerHTML = `<path d="M-10 0 L6 0" stroke="#5a3c20" stroke-width="1.8"/><path d="M8 0 L2.5 -2.8 L2.5 2.8Z" fill="#3b4148"/><path d="M-10 0 L-13 -2.6 M-10 0 L-13 2.6 M-7 0 L-10 -2.6 M-7 0 L-10 2.6" stroke="#f1ead8" stroke-width="1.3" stroke-linecap="round"/>`;
      const arrow: Arrow = { el: g, from, to, y: sprite ? () => sprite.boulder[1] : () => y, age: 0, dur: Math.max(0.18, Math.min(0.42, dist / 1100)), wisp: 0, tint: at ? '#8fb3c9' : '#d79a93', land: null };
      this.arrows.push(arrow);
      if (at) this.incoming.set(at.target.id, arrow);
    }
  }

  /** It reached the tower: it drives its boulder into the stone, and a crack stays where it struck. */
  breach(target: Target, count: number): void {
    void count;
    const sprite = this.sprites.get(target.id);
    if (!sprite) return;
    this.sprites.delete(target.id);
    this.leaving.add(sprite);
    const face = this.wallX + WALL_HALF;
    sprite.smash(
      face,
      (x, y) => {
        const s = -1;
        el('path', { d: `M${x} ${y} l${s * 6} -4 l${s * 4} 2 l${s * 5} -7 M${x + s * 6} ${y - 4} l${s * 2} 7 l${s * 6} 4 M${x} ${y} l${s * 4} 6 l${-s * 1} 5` }, this.cracks);
        this.tower.classList.remove('shake');
        void this.tower.getBoundingClientRect();
        this.tower.classList.add('shake');
      },
      () => this.leaving.delete(sprite),
    );
  }

  /** A potion of clarity: every landmark lit, the Cs too; off puts it back as it was. */
  setClarity(on: boolean, landmarks: boolean): void {
    if (this.glow) this.glow.style.display = on || landmarks ? '' : 'none';
    if (this.clarityLines) this.clarityLines.style.display = on ? '' : 'none';
  }

  /** Mend the tower: the last crack goes, with a flash of green. */
  mend(): void {
    this.cracks.lastElementChild?.remove();
    this.tower.classList.remove('mended');
    void this.tower.getBoundingClientRect();
    this.tower.classList.add('mended');
  }

  /** A wrong key: the note that was played, in red, on the tower where the archers loosed, for a moment. */
  miss(played: DrillNote): void {
    const x = this.wallX;
    const y = noteY(played);
    const g = el('g', { class: 'miss' }, this.flashes);
    for (const ly of ledgers(played)) el('line', { x1: x - 13, x2: x + 13, y1: ly, y2: ly, stroke: '#d0312d', 'stroke-width': 1.3 }, g);
    el('ellipse', { cx: x, cy: y, rx: 8.6, ry: 6.4, transform: `rotate(-22 ${x} ${y})`, fill: '#d0312d' }, g);
    setTimeout(() => g.remove(), 900);
  }

  clear(): void {
    for (const s of this.sprites.values()) s.remove();
    for (const s of this.leaving) s.remove();
    this.sprites.clear();
    this.leaving.clear();
    for (const a of this.arrows) a.el.remove();
    this.arrows = [];
    this.incoming.clear();
    this.placed.clear();
    this.fx?.clear();
    this.order = '';
  }

  private animate(dt: number) {
    for (const s of this.sprites.values()) s.update(dt);
    for (const s of [...this.leaving]) s.update(dt);
    this.moveArrows(dt);
    this.fx.update(dt);
    // Nearer is lower: ogres standing lower on the field are drawn in front, re-sorted as they move.
    const all = [...this.sprites.values(), ...this.leaving].sort((a, b) => a.depth - b.depth);
    const key = all.map((s) => s.depth.toFixed(0)).join();
    if (key !== this.order) {
      this.order = key;
      for (const s of all) s.raise();
    }
  }

  private moveArrows(dt: number) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i]!;
      a.age += dt;
      const u = Math.min(1, a.age / a.dur);
      const x = a.from + (a.to() - a.from) * u;
      const y = a.y() + Math.sin(a.age * 38) * 1.1 * (1 - u * 0.6);
      const dir = a.to() < a.from ? -1 : 1;
      a.el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${dir} 1) rotate(${(Math.sin(a.age * 38 + 1.2) * 7).toFixed(1)})`);
      a.wisp += dt;
      if (a.wisp > 0.03) {
        a.wisp = 0;
        const up = Math.random() < 0.5 ? -1 : 1;
        this.fx.launch(`<path d="M0 0 q${-4 * dir} ${-2.5 * up} ${-8 * dir} 0 t${-8 * dir} 0" fill="none" stroke="${a.tint}" stroke-width="1.5" stroke-linecap="round"/>`, x - dir * 12, y + up * 2.5, {
          vx: -dir * 15,
          vy: up * 8,
          life: 0.4,
          grow: 0.5,
        });
      }
      if (u >= 1) {
        a.el.remove();
        this.arrows.splice(i, 1);
        for (const [id, b] of this.incoming) if (b === a) this.incoming.delete(id);
        a.land?.();
      }
    }
  }
}
