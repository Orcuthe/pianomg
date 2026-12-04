/**
 * An ogre on the battlefield: a sprite built from parts (body, head, arms, legs) moved by code,
 * with named actions: walking with its boulder held overhead, staggering when hit (armour knocked
 * off, the boulder dropped and picked up again onto a new note), knocked out, and smashing its
 * boulder into the tower.
 *
 * The boulder is a note, so it is drawn on its own layer above the stave lines, and it never bobs:
 * the body lumbers underneath while the arms keep it level. The body is drawn beneath the lines.
 * Drawn in "ogre units" (the boulder at 0, 0, the feet at GROUND below it), scaled to the stave.
 */

const NS = 'http://www.w3.org/2000/svg';
const HIP = 86;
const GROUND = 108;
/** The boulder: a notehead of stone, in battlefield units. */
const ROCK_RX = 8.6;
const ROCK_RY = 6.4;

export type Armour = 'shoulders' | 'helm';
export interface OgreLook {
  skin: string;
  /** Ogre units to battlefield units. */
  scale: number;
  crown: boolean;
  armour: Armour[];
  /** 1: faces left (walks leftwards, on the right-hand road); -1: faces right. */
  facing: 1 | -1;
}
export interface Layers {
  bodies: SVGGElement;
  rocks: SVGGElement;
  fx: SVGGElement;
}

type Mode = 'walk' | 'stagger' | 'ko' | 'smash' | 'done';

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

function svg<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.appendChild(e);
  return e;
}

/** Things in flight: armour knocked off, shards, sparks, dust, coins. Shared by every sprite. */
export class Effects {
  private items: Array<{ el: SVGGElement; x: number; y: number; vx: number; vy: number; spin: number; a: number; life: number; age: number; gravity: number; grow: number }> = [];
  constructor(private readonly layer: SVGGElement) {}

  launch(markup: string, x: number, y: number, o: { vx?: number; vy?: number; spin?: number; life: number; gravity?: number; grow?: number }): void {
    const el = svg('g', {}, this.layer);
    el.innerHTML = markup;
    this.items.push({ el, x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, spin: o.spin ?? 0, a: 0, life: o.life, age: 0, gravity: o.gravity ?? 0, grow: o.grow ?? 0 });
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i]!;
      f.age += dt;
      f.vy += f.gravity * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.a += f.spin * dt;
      f.el.setAttribute('transform', `translate(${f.x.toFixed(1)} ${f.y.toFixed(1)}) rotate(${f.a.toFixed(0)})${f.grow ? ` scale(${(1 + f.grow * f.age).toFixed(2)})` : ''}`);
      f.el.style.opacity = String(clamp01(1 - f.age / f.life));
      if (f.age >= f.life) {
        f.el.remove();
        this.items.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const f of this.items) f.el.remove();
    this.items = [];
  }
}

function bodyMarkup(look: OgreLook): string {
  const s = look.skin;
  const line = '#2e3b24';
  const plate = (side: 1 | -1) =>
    `<path d="M${side * 34} 47 L${side * 13} 41 L${side * 10} 52 L${side * 31} 58Z" fill="url(#ogreMetal)" stroke="#3b4148" stroke-width="2" stroke-linejoin="round"/><path d="M${side * 32} 55 L${side * 11} 50" stroke="#5b636c" stroke-width="1.5"/><circle cx="${side * 23}" cy="47" r="1.6" fill="#3b4148"/>`;
  return `
  <g class="legs"><path class="leg" stroke="${line}" stroke-width="13" stroke-linecap="round" fill="none"/><path class="leg" stroke="${line}" stroke-width="13" stroke-linecap="round" fill="none"/>
    <path class="legIn" stroke="${s}" stroke-width="8.5" stroke-linecap="round" fill="none"/><path class="legIn" stroke="${s}" stroke-width="8.5" stroke-linecap="round" fill="none"/>
    <ellipse class="foot" rx="10" ry="5.5" fill="${s}" stroke="${line}" stroke-width="2.5"/><ellipse class="foot" rx="10" ry="5.5" fill="${s}" stroke="${line}" stroke-width="2.5"/></g>
  <g class="arms"><path class="arm" stroke="${line}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path class="arm" stroke="${line}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path class="armIn" stroke="${s}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path class="armIn" stroke="${s}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
  <g class="body">
    <path d="M-19 47 C-31 62 -31 84 -16 90 L16 90 C31 84 31 62 19 47 Q0 40 -19 47Z" fill="${s}" stroke="${line}" stroke-width="2.5"/>
    <ellipse cx="-2" cy="68" rx="12" ry="13" fill="#fff" opacity=".13"/>
    <path d="M-23 80 Q0 85 23 80 L21 86 Q0 90 -21 86Z" fill="#4c3a24"/>
    <path d="M-18 85 L18 85 L13 98 L4 93 L-3 99 L-10 93 L-16 97Z" fill="#7b5a36" stroke="#3d2c18" stroke-width="2"/>
    <g class="shoulders">${plate(-1)}${plate(1)}</g>
    <g class="head">
      <ellipse cx="-17" cy="31" rx="4.5" ry="6.5" fill="${s}" stroke="${line}" stroke-width="2"/><ellipse cx="15" cy="31" rx="4.5" ry="6.5" fill="${s}" stroke="${line}" stroke-width="2"/>
      <ellipse cx="-1" cy="33" rx="17" ry="15" fill="${s}" stroke="${line}" stroke-width="2.5"/>
      <path d="M-4 18 Q-1 12 3 18" fill="none" stroke="${line}" stroke-width="2"/>
      <g class="eyes-open"><circle cx="-8" cy="30" r="3.4" fill="#fff8e6" stroke="${line}" stroke-width="1"/><circle cx="4" cy="30" r="3.4" fill="#fff8e6" stroke="${line}" stroke-width="1"/><circle cx="-9" cy="30.6" r="1.7" fill="#1a1a1a"/><circle cx="3" cy="30.6" r="1.7" fill="#1a1a1a"/></g>
      <g class="eyes-squint" stroke="#1a1a1a" stroke-width="2" stroke-linecap="round" display="none"><path d="M-11 29 L-5 31 L-11 33"/><path d="M7 29 L1 31 L7 33"/></g>
      <g class="eyes-x" stroke="#1a1a1a" stroke-width="2.2" stroke-linecap="round" display="none"><path d="M-11 27.5 L-5 33 M-5 27.5 L-11 33"/><path d="M1 27.5 L7 33 M7 27.5 L1 33"/></g>
      <path d="M-13 25 L-2 27.5 L9 25" fill="none" stroke="${line}" stroke-width="3" stroke-linecap="round"/>
      <path d="M-1 31 Q-6.5 37 -4.5 39.2 Q-2 40.6 1.5 38.6" fill="none" stroke="${line}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M-11 42 Q-2 47 8 42" fill="none" stroke="${line}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M-8.5 43.5 L-7 38.8 L-5.4 44.3Z M3.4 44.3 L5 38.8 L6.5 43.5Z" fill="#fffbe9" stroke="${line}" stroke-width="1"/>
      <path class="tongue" d="M-3 44.5 Q-1 50 2 44.5" fill="#d9675f" stroke="${line}" stroke-width="1" display="none"/>
      <g class="crown"><path d="M-12 20 L-10 11 L-5 16 L-1 9 L3 16 L8 11 L10 20Z" fill="#e0b23a" stroke="#8a6a17" stroke-width="1.6" stroke-linejoin="round"/><circle cx="-1" cy="16" r="1.6" fill="#c0392b"/></g>
      <g class="helm"><path d="M-18.5 29 C-19 11 17 11 16.5 29Z" fill="url(#ogreMetal)" stroke="#3b4148" stroke-width="2.2"/><rect x="-20" y="26.5" width="38" height="5" rx="2" fill="#7d8691" stroke="#3b4148" stroke-width="1.8"/><path d="M-1 31 V39" stroke="#5b636c" stroke-width="3.5" stroke-linecap="round"/><circle cx="-12" cy="29" r="1.3" fill="#3b4148"/><circle cx="10" cy="29" r="1.3" fill="#3b4148"/><path d="M-17 18 Q-26 10 -22 2 Q-19 12 -12 15Z M15 18 Q24 10 20 2 Q17 12 10 15Z" fill="#efe6cf" stroke="#3b4148" stroke-width="1.6"/></g>
    </g>
  </g>`;
}

/** Where on the ogre a falling boulder strikes each piece of armour (ogre units). */
const PIECE: Record<Armour, [number, number]> = { shoulders: [-21, 46], helm: [0, 21] };

export class OgreSprite {
  /** Where the ogre stands across the field, and its boulder's height (the note's). */
  x = 0;
  y: number;
  private readonly g: SVGGElement;
  private readonly rock: SVGGElement;
  private readonly ledgers: SVGGElement;
  private readonly look: OgreLook;
  private armour: Armour[];
  private mode: Mode = 'walk';
  private t = 0;
  private phase = Math.random() * 6;
  private lastX: number | null = null;
  private walkAmount = 0;
  private fall = 0;
  private stars: SVGPathElement[] = [];
  private onDone: (() => void) | null = null;
  // A stagger in progress.
  private next: { y: number; ledgers: number[]; fromY: number } | null = null;
  private struck = false;
  // A smash in progress: the tower's face, in battlefield units.
  private wallFace = 0;
  private onImpact: ((x: number, y: number) => void) | null = null;
  private coin = false;

  constructor(
    private readonly layers: Layers,
    private readonly fx: Effects,
    look: OgreLook,
    y: number,
    ledgerYs: number[],
  ) {
    this.look = look;
    this.y = y;
    this.armour = [...look.armour];
    this.g = svg('g', { class: 'ogre' }, layers.bodies);
    this.g.innerHTML = bodyMarkup(look);
    for (const piece of ['shoulders', 'helm'] as const) this.part('.' + piece).setAttribute('display', this.armour.includes(piece) ? 'inline' : 'none');
    this.part('.crown').setAttribute('display', look.crown && !this.armour.includes('helm') ? 'inline' : 'none');
    this.rock = svg('g', { class: 'boulder' }, layers.rocks);
    this.ledgers = svg('g', { stroke: '#2b2b33', 'stroke-width': 1.3 }, layers.rocks);
    this.rock.innerHTML = `<g transform="rotate(-22)"><ellipse class="stone" rx="${ROCK_RX}" ry="${ROCK_RY}" fill="url(#ogreStone)" stroke="#161412" stroke-width="1.4"/>
      <ellipse class="speck" cx="-3" cy="-1.8" rx="1.5" ry="1" fill="#7a746c"/><ellipse class="speck" cx="3" cy="2" rx="1.2" ry=".9" fill="#6a655e"/>
      <path d="M-5.5 -3.7 Q-2.5 -6 2 -5.5" stroke="#fff" stroke-opacity=".35" stroke-width="1.3" fill="none" stroke-linecap="round"/></g>`;
    this.setLedgers(ledgerYs);
  }

  private part(sel: string): SVGElement {
    return this.g.querySelector(sel) as SVGElement;
  }
  private parts(sel: string): SVGElement[] {
    return [...this.g.querySelectorAll(sel)] as SVGElement[];
  }
  private eyes(which: 'open' | 'squint' | 'x') {
    for (const e of ['open', 'squint', 'x']) this.part('.eyes-' + e).setAttribute('display', e === which ? 'inline' : 'none');
  }
  private setLedgers(ys: number[]) {
    this.ledgers.innerHTML = ys.map((ly) => `<line x1="-13" x2="13" y1="${ly - this.y}" y2="${ly - this.y}"/>`).join('');
  }

  /** The boulder's position now, in battlefield units (where arrows aim). */
  get boulder(): [number, number] {
    return [this.x, this.y];
  }

  /** Depth: lower on the field is nearer, so drawn in front. */
  get depth(): number {
    return this.y + this.fall * 0.01;
  }

  get busy(): boolean {
    return this.mode !== 'walk';
  }

  /** Bring this ogre to the front of its layers (the field draws in depth order). */
  raise(): void {
    this.layers.bodies.append(this.g);
    this.layers.rocks.append(this.rock, this.ledgers);
  }

  /** A hit it survives: armour flies off, the boulder drops, and it's heaved up onto the new note. */
  stagger(newY: number, newLedgers: number[]): void {
    if (this.mode !== 'walk') return;
    this.mode = 'stagger';
    this.t = 0;
    this.struck = false;
    this.next = { y: newY, ledgers: newLedgers, fromY: this.y };
  }

  /** The last hit: the boulder falls on its head, and it's out. */
  knockOut(onDone: () => void): void {
    this.mode = 'ko';
    this.t = 0;
    this.struck = false;
    this.onDone = onDone;
  }

  /** It reached the tower: it drives its boulder into the stone (`face`, the tower's face). */
  smash(face: number, onImpact: (x: number, y: number) => void, onDone: () => void): void {
    this.mode = 'smash';
    this.t = 0;
    this.struck = false;
    this.wallFace = face;
    this.onImpact = onImpact;
    this.onDone = onDone;
  }

  remove(): void {
    this.g.remove();
    this.rock.remove();
    this.ledgers.remove();
    for (const s of this.stars) s.remove();
    this.mode = 'done';
  }

  /** World position of a point given in ogre units. */
  private world(ux: number, uy: number): [number, number] {
    const S = this.look.scale;
    return [this.x + ux * S * this.look.facing, this.y + uy * S];
  }

  update(dt: number): void {
    if (this.mode === 'done') return;
    this.t += dt;
    const t = this.t;
    const S = this.look.scale;
    let bob = 0;
    let lean = 0;
    let swing = 0;
    let hands: [number, number][] = [
      [-14, 2],
      [14, 2],
    ];
    let rel: [number, number] = [0, 0];
    let rockDown = false;

    // Walking: the legs and sway follow how far it actually moved.
    const moved = this.lastX === null ? 0 : Math.abs(this.x - this.lastX);
    this.lastX = this.x;
    this.walkAmount = lerp(this.walkAmount, moved > 0.01 ? 1 : 0, clamp01(dt * 6));
    this.phase += dt * ((2 * Math.PI) / 1.3) * this.walkAmount;
    const w = this.walkAmount;

    if (this.mode === 'walk') {
      bob = 3 * Math.abs(Math.sin(this.phase)) * w;
      lean = 2.5 * Math.sin(this.phase) * w;
      swing = 17 * Math.sin(this.phase) * w;
    } else if (this.mode === 'stagger') {
      const n = this.next!;
      const piece = this.armour[0];
      const [px, py] = piece ? PIECE[piece] : [0, 21];
      const land: [number, number] = [-9, GROUND - 2];
      if (t < 0.28) {
        const u = span(t, 0, 0.28);
        rel = [lerp(0, px, u), lerp(0, py - 11, u * u)];
        hands = [
          [-16, lerp(2, 20, u)],
          [16, lerp(2, 20, u)],
        ];
      } else if (t < 0.62) {
        if (!this.struck) {
          this.struck = true;
          if (piece) this.knockOff(piece);
          const [sx, sy] = this.world(px, py);
          for (let i = 0; i < 6; i++)
            this.fx.launch('<path d="M0 0 L5 0" stroke="#ffd84a" stroke-width="2" stroke-linecap="round"/>', sx, sy - 4, { vx: Math.cos(i) * 110, vy: Math.sin(i * 2) * 110 - 40, life: 0.3 });
          this.eyes('squint');
          this.ledgers.innerHTML = '';
        }
        const u = span(t, 0.28, 0.55);
        rel = [lerp(px, land[0], u), lerp(py - 11, land[1], u * u) - (t > 0.55 ? Math.sin(span(t, 0.55, 0.62) * Math.PI) * 6 : 0)];
        lean = -8 * Math.sin(span(t, 0.28, 0.62) * Math.PI);
        hands = [
          [-24, 26],
          [8, 22],
        ];
        rockDown = true;
      } else if (t < 0.95) {
        const u = ease(span(t, 0.62, 0.95));
        rel = land;
        bob = 13 * u;
        lean = -3 * (1 - u);
        hands = [
          [lerp(-24, land[0] - 14, u), lerp(26, land[1], u)],
          [lerp(8, land[0] + 14, u), lerp(22, land[1], u)],
        ];
        if (u > 0.5) this.eyes('open');
        rockDown = true;
      } else if (t < 1.45) {
        const u = ease(span(t, 0.95, 1.45));
        this.y = lerp(n.fromY, n.y, u);
        rel = [lerp(land[0], 0, u), lerp(land[1], 0, u)];
        bob = 13 * (1 - u);
        hands = [
          [rel[0] - 14, rel[1] + 2],
          [rel[0] + 14, rel[1] + 2],
        ];
        rockDown = u < 0.85;
      } else {
        this.y = n.y;
        this.setLedgers(n.ledgers);
        this.next = null;
        this.fx.launch(`<circle r="${ROCK_RX + 5}" fill="none" stroke="#c99a1e" stroke-width="2.2"/>`, this.x, this.y, { life: 0.35 });
        this.mode = 'walk';
        this.t = 0;
      }
    } else if (this.mode === 'ko') {
      if (t < 0.26) {
        const u = span(t, 0, 0.26);
        rel = [0, lerp(0, 9, u * u)];
        hands = [
          [-20, lerp(2, 14, u)],
          [20, lerp(2, 14, u)],
        ];
      } else {
        if (!this.struck) {
          this.struck = true;
          this.rock.style.display = 'none';
          this.ledgers.innerHTML = '';
          const [hx, hy] = this.world(0, 9);
          for (let i = 0; i < 4; i++)
            this.fx.launch('<path d="M-3.5 -3 L3.5 -3.5 L4 2 L-1.5 4 L-4 1.5Z" fill="#4a4540" stroke="#161412" stroke-width="1"/>', hx, hy, { vx: (i - 1.5) * 70, vy: -100 - (i % 2) * 50, spin: 500, gravity: 500, life: 0.5 });
          this.fx.launch('<g fill="none" stroke="#ffd84a" stroke-width="2" stroke-linecap="round"><path d="M-13 0 L-7 0 M7 0 L13 0 M0 -12 L0 -6 M-9 -8 L-5 -5 M9 -8 L5 -5"/></g>', hx, hy + 3, { life: 0.25 });
          this.eyes('x');
          this.part('.tongue').setAttribute('display', 'inline');
        }
        // Arms go limp, a dazed sway, then over backwards like a felled tree, with a bounce.
        lean = t < 0.85 ? 6 * Math.sin((t - 0.26) * 10) * (1 - span(t, 0.26, 0.85)) : 0;
        const drop = span(t, 0.85, 1.25);
        this.fall = t < 1.25 ? 84 * drop * drop : 84 - 7 * Math.sin(span(t, 1.25, 1.45) * Math.PI);
        const limp = Math.sin(t * 7) * 3 * (1 - drop);
        hands = [
          [-25 + limp, 93],
          [25 + limp, 93],
        ];
        const a = (this.fall * Math.PI) / 180;
        this.showStars(t, this.world(Math.sin(a) * (GROUND - 18), GROUND - Math.cos(a) * (GROUND - 18)));
        if (t > 1.3 && !this.coin) {
          this.coin = true;
          const [cx, cy] = this.world(20, GROUND - 10);
          this.fx.launch('<circle r="5.5" fill="#f0c14b" stroke="#8a6a17" stroke-width="1.4"/><path d="M-1.5 -2.5 V2.5" stroke="#8a6a17" stroke-width="1.3"/>', cx, cy, { vy: -70, life: 0.8 });
        }
        if (t > 1.95) this.g.style.opacity = Math.floor(t / 0.08) % 2 ? '0.15' : '0.9';
        if (t > 2.5) {
          this.remove();
          this.onDone?.();
          return;
        }
      }
    } else if (this.mode === 'smash') {
      // Rear back, then drive the boulder into the tower without letting go of it.
      const face = (this.wallFace - this.x) / (S * this.look.facing) + ROCK_RX / S;
      const grip = (): [number, number][] => [
        [rel[0] - 13, rel[1] + 3],
        [rel[0] + 13, rel[1] + 3],
      ];
      if (t < 0.55) {
        const u = ease(span(t, 0, 0.55));
        lean = 12 * u;
        bob = -2 * u;
        rel = [lerp(0, 7, u), lerp(0, -8, u)];
        hands = grip();
      } else if (t < 0.76) {
        const u = span(t, 0.55, 0.76);
        const e = u * u;
        lean = lerp(12, -16, e);
        bob = lerp(-2, 3, e);
        rel = [lerp(7, face, e), lerp(-8, 4, e)];
        hands = grip();
      } else {
        if (!this.struck) {
          this.struck = true;
          this.rock.style.display = 'none';
          this.ledgers.innerHTML = '';
          const [ix, iy] = this.world(face, 4);
          const back = this.look.facing;
          for (let i = 0; i < 6; i++)
            this.fx.launch('<path d="M-3.5 -3 L3.5 -3.5 L4 2 L-1.5 4 L-4 1.5Z" fill="#4a4540" stroke="#161412" stroke-width="1"/>', ix, iy, { vx: back * (25 + i * 22), vy: -80 - (i % 3) * 45, spin: 600, gravity: 500, life: 0.6 });
          for (let i = 0; i < 5; i++) this.fx.launch('<circle r="4.5" fill="#d8d1c2" opacity=".8"/>', ix, iy + (i - 2) * 4, { vx: back * (12 + i * 9), vy: -12 - i * 5, gravity: -20, grow: 2.4, life: 0.7 });
          this.onImpact?.(ix, iy);
        }
        if (t < 0.95) {
          lean = -16;
          bob = 3;
          hands = [
            [face - 13, 7],
            [face + 13, 7],
          ];
        } else {
          lean = -16 * (1 - ease(span(t, 0.95, 1.15)));
          bob = -7 * Math.abs(Math.sin(span(t, 1.05, 1.6) * Math.PI * 2));
          hands = [
            [-19, -6],
            [19, -6],
          ];
        }
        if (t > 1.6) this.g.style.opacity = String(1 - span(t, 1.6, 2.2));
        if (t > 2.2) {
          this.remove();
          this.onDone?.();
          return;
        }
      }
    }
    this.draw(bob, lean, swing, hands, rel, rockDown);
  }

  private knockOff(piece: Armour) {
    this.armour.shift();
    const el = this.part('.' + piece);
    el.setAttribute('display', 'none');
    if (piece === 'helm' && this.look.crown) this.part('.crown').setAttribute('display', 'inline');
    const [px, py] = PIECE[piece];
    const [wx, wy] = this.world(px, py);
    const S = this.look.scale;
    const clone = el.cloneNode(true) as SVGElement;
    clone.setAttribute('display', 'inline');
    const holder = document.createElementNS(NS, 'g');
    holder.append(clone);
    this.fx.launch(`<g transform="scale(${S * this.look.facing} ${S}) translate(${-px} ${-py})">${holder.innerHTML}</g>`, wx, wy, {
      vx: this.look.facing * 90,
      vy: -160,
      spin: 600,
      gravity: 450,
      life: 1.1,
    });
  }

  private showStars(t: number, [hx, hy]: [number, number]) {
    if (!this.stars.length)
      this.stars = [0, 1, 2].map(() =>
        svg('path', { d: 'M0 -4 L1.2 -1.3 L4 -1.2 L1.9 .7 L2.5 3.7 L0 2 L-2.5 3.7 L-1.9 .7 L-4 -1.2 L-1.2 -1.3Z', fill: '#ffd84a', stroke: '#7a5a00', 'stroke-width': 0.9 }, this.layers.fx),
      );
    const S = this.look.scale;
    this.stars.forEach((s, i) => {
      const a = t * 6 + (i * 2 * Math.PI) / 3;
      s.setAttribute('transform', `translate(${(hx + Math.cos(a) * 21 * S).toFixed(1)} ${(hy - 4 * S + Math.sin(a) * 6 * S).toFixed(1)}) rotate(${(t * 200).toFixed(0)})`);
      s.style.opacity = Math.sin(a) > 0 ? '1' : '.6';
    });
  }

  private draw(bob: number, lean: number, swing: number, hands: [number, number][], rel: [number, number], rockDown: boolean) {
    const S = this.look.scale;
    const f = this.look.facing;
    this.g.setAttribute('transform', `translate(${this.x.toFixed(1)} ${this.y.toFixed(1)}) scale(${(S * f).toFixed(3)} ${S.toFixed(3)})${this.fall ? ` rotate(${this.fall.toFixed(1)} 0 ${GROUND + 4})` : ''}`);
    this.part('.body').setAttribute('transform', `translate(0 ${bob.toFixed(2)}) rotate(${lean.toFixed(2)} 0 ${HIP})`);
    const r = (lean * Math.PI) / 180;
    const shoulder = (sx: number): [number, number] => {
      const y0 = 49 - HIP;
      return [sx * Math.cos(r) - y0 * Math.sin(r), HIP + sx * Math.sin(r) + y0 * Math.cos(r) + bob];
    };
    const arms = this.parts('.arm');
    const armsIn = this.parts('.armIn');
    [-21, 21].forEach((sx, i) => {
      const [x0, y0] = shoulder(sx);
      const d = armPath(x0, y0, hands[i]![0], hands[i]![1], sx < 0 ? -1 : 1);
      arms[i]!.setAttribute('d', d);
      armsIn[i]!.setAttribute('d', d);
    });
    const legs = this.parts('.leg');
    const legsIn = this.parts('.legIn');
    const feet = this.parts('.foot');
    [-10, 10].forEach((hx, i) => {
      const a = ((i ? -swing : swing) * Math.PI) / 180;
      const hy = HIP + bob * 0.6;
      const fx = hx + Math.sin(a) * (GROUND - HIP);
      const fy = hy + Math.cos(a) * (GROUND - HIP);
      const d = `M${hx} ${hy.toFixed(1)} L${fx.toFixed(1)} ${fy.toFixed(1)}`;
      legs[i]!.setAttribute('d', d);
      legsIn[i]!.setAttribute('d', d);
      feet[i]!.setAttribute('cx', (fx - 4).toFixed(1));
      feet[i]!.setAttribute('cy', (fy + 2).toFixed(1));
    });
    const [bx, by] = this.world(rel[0], rel[1]);
    this.rock.setAttribute('transform', `translate(${bx.toFixed(1)} ${by.toFixed(1)})`);
    this.rock.classList.toggle('down', rockDown);
    this.ledgers.setAttribute('transform', `translate(${bx.toFixed(1)} ${this.y.toFixed(1)})`);
  }
}

/** An arm from shoulder to hand, bending outward at the elbow. */
function armPath(sx: number, sy: number, hx: number, hy: number, side: number): string {
  const dx = hx - sx;
  const dy = hy - sy;
  const d = Math.hypot(dx, dy) || 1;
  const half = 23;
  const bend = Math.sqrt(Math.max(0, half * half - (d / 2) ** 2));
  let nx = -dy / d;
  let ny = dx / d;
  if (nx * side < 0) {
    nx = -nx;
    ny = -ny;
  }
  return `M${sx.toFixed(1)} ${sy.toFixed(1)} L${(sx + dx / 2 + nx * bend).toFixed(1)} ${(sy + dy / 2 + ny * bend).toFixed(1)} L${hx.toFixed(1)} ${hy.toFixed(1)}`;
}

/** SVG definitions the ogres need, once per battlefield. */
export const OGRE_DEFS = `
  <linearGradient id="ogreMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4dae1"/><stop offset=".55" stop-color="#98a1ab"/><stop offset="1" stop-color="#6c7580"/></linearGradient>
  <radialGradient id="ogreStone" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#5d5852"/><stop offset="1" stop-color="#2d2a26"/></radialGradient>`;
