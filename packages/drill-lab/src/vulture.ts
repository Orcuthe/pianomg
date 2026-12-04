import type { Effects, Layers } from './ogre.js';

/**
 * Vultures for the bass stave: a flock carrying a boulder (the note) in a net slung beneath them,
 * so the birds fly above their notes as the ogres walk below theirs. The number of birds is the
 * hits it takes: each right note sends an arrow along the boulder's line that snips one rope at
 * the knot, and that vulture flaps off (startled, unharmed, a feather or two lost) while the rest
 * haul the net to a new note close by. Snip the last rope and the boulder drops into the meadow.
 * At the tower they swing the boulder into the stone without letting go, then squawk.
 *
 * Same actions as `OgreSprite`, so the battlefield treats both alike. The wings beat and the birds
 * bob, but the ropes stretch so the boulder stays level on its line.
 */

const NS = 'http://www.w3.org/2000/svg';
/** Battlefield units per unit of the sample drawing (its stave spacing was 22; the field's is 12). */
const K = 12 / 22;
const BIRD = 1.15 * K;
/** The knot above the boulder, where the ropes meet. */
const KNOT = -14 * K;
const ROCK_RX = 8.6;
const FORMATION: Record<number, Array<[number, number]>> = {
  1: [[0, -58]],
  2: [
    [-24, -56],
    [24, -66],
  ],
  3: [
    [-38, -54],
    [0, -76],
    [36, -57],
  ],
};

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

function vultureMarkup(): string {
  const line = '#17110e';
  return `
    <g class="far"><path d="M0 -29 C-10 -45 -31 -50 -46 -42 L-39 -39 L-46 -35 L-37 -33 L-43 -28 L-33 -28 L-37 -23 L-25 -24 C-16 -23 -7 -25 0 -25Z" fill="#241c18" stroke="${line}" stroke-width="1.6" stroke-linejoin="round"/></g>
    <path d="M-20 -12 L-34 -7 L-30 -11 L-36 -12 L-30 -15 L-35 -18 L-21 -19Z" fill="#2c231e" stroke="${line}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M-2 -8 L-1 -1 M3 -8 L4 -1" stroke="#7d756b" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M-4 0 Q-1 -4 2 0 M0 0 Q3 -4 6 0 M4 -1 Q7 -3 8 1" fill="none" stroke="#111" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M-22 -14 C-24 -30 -10 -38 2 -35 C10 -33 14 -26 13 -18 C12 -10 4 -6 -6 -7 C-14 -8 -20 -10 -22 -14Z" fill="#3a2e27" stroke="${line}" stroke-width="1.9"/>
    <path class="neck" d="M12 -25 Q17 -25 19 -21" fill="none" stroke="#a14d4a" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M4 -31 L8 -35 L9 -30 L13 -33 L13 -28 L17 -29 L15 -24 L19 -22 L14 -20 L16 -16 L11 -18 L10 -14 L7 -19 L3 -17 L5 -22 L1 -24 L5 -26Z" fill="#6f655a" stroke="#2e2822" stroke-width="1.2" stroke-linejoin="round"/>
    <g transform="translate(19 -21) scale(1.25) translate(-19 21)">
      <ellipse cx="23" cy="-20" rx="6.4" ry="4.6" transform="rotate(14 23 -20)" fill="#b4544d" stroke="#4d1d1b" stroke-width="1.3"/>
      <g class="lower"><path d="M27 -18.2 L33.5 -16.4 L27.4 -15.6Z" fill="#5d534a" stroke="${line}" stroke-width="1" stroke-linejoin="round"/></g>
      <g class="upper"><path d="M26.5 -22.5 Q34 -23 36 -17.5 Q36.6 -14.6 34 -14.2 Q34.6 -16.6 32.6 -17.4 L27 -17.4Z" fill="#4a423b" stroke="${line}" stroke-width="1.1" stroke-linejoin="round"/><path d="M34.2 -16.4 Q36.2 -16 34.6 -14.4" fill="none" stroke="#d8cdb0" stroke-width="1.1" stroke-linecap="round"/></g>
      <circle cx="24.6" cy="-21.4" r="1.9" fill="#f2c230" stroke="#4d1d1b" stroke-width=".7"/>
      <ellipse class="pupil" cx="25" cy="-21.3" rx=".55" ry="1.3" fill="#111"/>
      <path class="brow" d="M20.5 -25.2 L27.8 -22.4" stroke="#2a1110" stroke-width="2.2" stroke-linecap="round"/>
    </g>
    <g class="near"><path d="M2 -30 C-8 -48 -32 -54 -50 -45 L-43 -41 L-50 -37 L-41 -35 L-47 -30 L-37 -30 L-42 -24 L-30 -25 L-33 -20 L-22 -22 C-14 -21 -6 -24 2 -25Z" fill="#33281f" stroke="${line}" stroke-width="1.9" stroke-linejoin="round"/></g>`;
}

const FEATHER =
  '<g transform="scale(.6)"><path d="M0 -7 Q3.2 -2 0 7 Q-3.2 -2 0 -7Z" fill="#3a2e27" stroke="#17110e" stroke-width=".8"/><path d="M0 -6 V8" stroke="#8a7f72" stroke-width=".8"/></g>';
const SHARD = '<path d="M-3.5 -3 L3.5 -3.5 L4 2 L-1.5 4 L-4 1.5Z" fill="#4a4540" stroke="#161412" stroke-width="1"/>';

interface Bird {
  el: SVGGElement;
  rope: SVGPathElement;
  phase: number;
  ox: number;
  oy: number;
  // Once freed:
  fx?: number;
  fy?: number;
  vx?: number;
  vy?: number;
  age?: number;
}

type Mode = 'fly' | 'haul' | 'drop' | 'smash' | 'done';

export class VultureFlock {
  x = 0;
  y: number;
  private readonly g: SVGGElement;
  private readonly rock: SVGGElement;
  private readonly ledgers: SVGGElement;
  private birds: Bird[] = [];
  private loose: Bird[] = [];
  private mode: Mode = 'fly';
  private t = 0;
  private next: { y: number; ledgers: number[]; fromY: number; from: Array<[number, number]> } | null = null;
  private dropY = 0;
  private dropV = 0;
  private struck = false;
  private cawed = false;
  private jaw = 0;
  private wallFace = 0;
  private onImpact: ((x: number, y: number) => void) | null = null;
  private onDone: (() => void) | null = null;

  constructor(
    private readonly layers: Layers,
    private readonly fx: Effects,
    birds: number,
    /** 1: flies rightwards (on the left-hand road); -1: leftwards. */
    private readonly facing: 1 | -1,
    y: number,
    ledgerYs: number[],
    /** Where a dropped boulder lands, in battlefield units. */
    private readonly ground: number,
  ) {
    this.y = y;
    this.g = document.createElementNS(NS, 'g');
    layers.bodies.append(this.g);
    this.rock = document.createElementNS(NS, 'g');
    this.rock.setAttribute('class', 'boulder');
    this.rock.innerHTML = `<g transform="rotate(-22)"><ellipse class="stone" rx="${ROCK_RX}" ry="6.4" fill="url(#ogreStone)" stroke="#161412" stroke-width="1.4"/>
      <ellipse class="speck" cx="-3" cy="-1.8" rx="1.5" ry="1" fill="#7a746c"/><path d="M-5.5 -3.7 Q-2.5 -6 2 -5.5" stroke="#fff" stroke-opacity=".35" stroke-width="1.3" fill="none" stroke-linecap="round"/></g>
      <g class="net" transform="scale(${(ROCK_RX / 14).toFixed(3)})" fill="none" stroke="#8a6a44" stroke-width="1.6" stroke-linecap="round"><path d="M-15 -1 Q0 18 15 -1"/><path d="M-11 6 Q0 13 11 6" opacity=".8"/><path d="M-6 9 L-3 -1 M2 11 L3 0 M8 7 L8 -1" opacity=".8"/><path d="M-15 -1 L0 -14 L15 -1"/><circle cx="0" cy="-14" r="2.6" fill="#8a6a44" stroke="#4d3a22" stroke-width="1"/></g>`;
    this.ledgers = document.createElementNS(NS, 'g');
    this.ledgers.setAttribute('stroke', '#2b2b33');
    this.ledgers.setAttribute('stroke-width', '1.3');
    layers.rocks.append(this.rock, this.ledgers);
    this.setLedgers(ledgerYs);
    const n = Math.max(1, Math.min(3, birds));
    for (let i = 0; i < n; i++) {
      const b = this.makeBird();
      [b.ox, b.oy] = FORMATION[n]![i]!;
      this.birds.push(b);
    }
  }

  private makeBird(): Bird {
    const el = document.createElementNS(NS, 'g');
    el.innerHTML = vultureMarkup();
    const rope = document.createElementNS(NS, 'path');
    rope.setAttribute('fill', 'none');
    rope.setAttribute('stroke', '#8a6a44');
    rope.setAttribute('stroke-width', '1.1');
    this.g.append(rope, el);
    return { el, rope, phase: Math.random() * 6, ox: 0, oy: 0 };
  }

  private setLedgers(ys: number[]) {
    this.ledgers.innerHTML = ys.map((ly) => `<line x1="-13" x2="13" y1="${ly - this.y}" y2="${ly - this.y}"/>`).join('');
  }

  get boulder(): [number, number] {
    return [this.x, this.y];
  }
  get depth(): number {
    return this.y;
  }
  get busy(): boolean {
    return this.mode !== 'fly';
  }
  raise(): void {
    this.layers.bodies.append(this.g);
    this.layers.rocks.append(this.rock, this.ledgers);
  }
  remove(): void {
    this.g.remove();
    this.rock.remove();
    this.ledgers.remove();
    this.mode = 'done';
  }

  /** Where a carrying bird's body is, for feathers and squawks (offsets in sample units). */
  private birdAt(b: Bird): [number, number] {
    return [this.x + this.facing * (b.ox - 4) * K, this.y + KNOT + b.oy * K - 22 * BIRD];
  }

  private feathers(b: Bird, n: number) {
    const [x, y] = this.birdAt(b);
    for (let i = 0; i < n; i++)
      this.fx.launch(FEATHER, x + (Math.random() - 0.5) * 11, y + (Math.random() - 0.5) * 6, {
        vx: (Math.random() - 0.5) * 40,
        vy: -16 - Math.random() * 16,
        spin: (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 90),
        gravity: 30,
        life: 1.7,
      });
  }

  /** One rope snipped: that vulture flaps off, the others lose a feather or two and haul to the new note. */
  stagger(newY: number, newLedgers: number[]): void {
    if (this.mode !== 'fly') return;
    this.snipOne();
    if (!this.birds.length) return;
    this.next = { y: newY, ledgers: newLedgers, fromY: this.y, from: this.birds.map((b) => [b.ox, b.oy]) };
    this.ledgers.innerHTML = '';
    this.mode = 'haul';
    this.t = 0;
  }

  /** The last rope snipped: the boulder drops into the meadow and shatters. */
  knockOut(onDone: () => void): void {
    this.onDone = onDone;
    while (this.birds.length > 1) this.snipOne();
    this.snipOne();
    this.ledgers.innerHTML = '';
    this.rock.classList.add('down');
    this.mode = 'drop';
    this.t = 0;
  }

  /** At the tower: swing the boulder into the stone (`face`), then squawk and fly off. */
  smash(face: number, onImpact: (x: number, y: number) => void, onDone: () => void): void {
    this.mode = 'smash';
    this.t = 0;
    this.wallFace = face;
    this.onImpact = onImpact;
    this.onDone = onDone;
  }

  private snipOne() {
    for (const b of this.birds) this.feathers(b, 1 + (Math.random() < 0.5 ? 1 : 0));
    const bird = this.birds.pop();
    if (!bird) return;
    this.free(bird, -this.facing * (40 + Math.random() * 16), -60);
    // Startled: brows up, pupils pinched.
    bird.el.querySelector('.brow')?.setAttribute('transform', 'rotate(-28 24 -24) translate(0 -1.5)');
    bird.el.querySelector('.pupil')?.setAttribute('ry', '.7');
    const kx = this.x;
    const ky = this.y + KNOT;
    for (let i = 0; i < 5; i++)
      this.fx.launch('<path d="M0 0 L3.5 0" stroke="#ffd84a" stroke-width="1.6" stroke-linecap="round"/>', kx, ky, { vx: Math.cos(i * 1.3) * 80, vy: Math.sin(i * 1.3) * 80 - 20, life: 0.28 });
  }

  private free(b: Bird, vx: number, vy: number) {
    const [x, y] = this.birdAt(b);
    b.fx = x;
    b.fy = y + 22 * BIRD;
    b.vx = vx;
    b.vy = vy;
    b.age = 0;
    this.loose.push(b);
  }

  update(dt: number): void {
    if (this.mode === 'done') return;
    this.t += dt;
    const t = this.t;
    let rel: [number, number] = [0, 0];
    let lift = 0;
    let flap = 1;
    if (this.mode === 'haul') {
      const n = this.next!;
      const sway = Math.sin(t * 11) * 4 * (1 - span(t, 0, 0.7));
      const dip = 5 * Math.sin(span(t, 0, 0.5) * Math.PI);
      this.y = lerp(n.fromY, n.y, ease(span(t, 0.55, 1.45)));
      rel = [sway, dip];
      flap = 1.9;
      const target = FORMATION[this.birds.length]!;
      const u = ease(span(t, 0.2, 1.2));
      this.birds.forEach((b, i) => {
        b.ox = lerp(n.from[i]![0], target[i]![0], u);
        b.oy = lerp(n.from[i]![1], target[i]![1], u);
      });
      if (t > 1.45) {
        this.y = n.y;
        this.setLedgers(n.ledgers);
        this.next = null;
        this.fx.launch(`<circle r="${ROCK_RX + 5}" fill="none" stroke="#c99a1e" stroke-width="2.2"/>`, this.x, this.y, { life: 0.35 });
        this.mode = 'fly';
        this.t = 0;
      }
    } else if (this.mode === 'drop') {
      this.dropV += 700 * dt;
      this.dropY += this.dropV * dt;
      rel = [0, this.dropY];
      if (this.y + this.dropY > this.ground && this.rock.style.display !== 'none') {
        this.rock.style.display = 'none';
        for (let i = 0; i < 5; i++) this.fx.launch(SHARD, this.x, this.ground, { vx: (i - 2) * 40, vy: -90 - (i % 2) * 35, spin: 500, gravity: 450, life: 0.6 });
        for (let i = 0; i < 4; i++)
          this.fx.launch('<circle r="4" fill="#d8d1c2" opacity=".8"/>', this.x + (i - 1.5) * 6, this.ground, { vx: (i - 1.5) * 12, vy: -8, gravity: -12, grow: 2.2, life: 0.7 });
      }
      if (this.rock.style.display === 'none' && !this.loose.length) return this.finish();
    } else if (this.mode === 'smash') {
      // Swing the boulder back, then into the stone, without letting go.
      const face = this.wallFace - this.facing * (ROCK_RX + 1) - this.x;
      if (t < 0.55) {
        const u = ease(span(t, 0, 0.55));
        rel = [-this.facing * 11 * u, -3 * u];
        lift = -3 * u;
        flap = 1.6;
      } else if (t < 0.8) {
        const e = span(t, 0.55, 0.8) ** 2;
        rel = [lerp(-this.facing * 11, face, e), lerp(-3, -2, e) + 4 * Math.sin(e * Math.PI)];
        flap = 2.2;
      } else {
        if (!this.struck) {
          this.struck = true;
          this.rock.style.display = 'none';
          this.ledgers.innerHTML = '';
          const ix = this.x + face;
          const iy = this.y - 2;
          for (let i = 0; i < 6; i++) this.fx.launch(SHARD, ix, iy, { vx: -this.facing * (25 + i * 22), vy: -80 - (i % 3) * 45, spin: 600, gravity: 500, life: 0.6 });
          for (let i = 0; i < 5; i++)
            this.fx.launch('<circle r="4.5" fill="#d8d1c2" opacity=".8"/>', ix, iy + (i - 2) * 4, { vx: -this.facing * (12 + i * 9), vy: -12 - i * 5, gravity: -20, grow: 2.4, life: 0.7 });
          this.onImpact?.(ix, iy);
        }
        // Victory: they hover and squawk, beaks snapping open and shut twice, then flap off.
        lift = -6 * ease(span(t, 0.8, 1.1));
        flap = 1.4;
        this.jaw = t > 0.95 && t < 1.85 ? 30 * Math.abs(Math.sin((t - 0.95) * Math.PI * 2.2)) : 0;
        if (t > 0.95 && !this.cawed) {
          this.cawed = true;
          for (const b of this.birds) {
            const [bx, by] = this.birdAt(b);
            for (const d of [-1, 0, 1])
              this.fx.launch(`<path d="M0 0 l${this.facing * 4} ${d * 2.4}" stroke="#2a211c" stroke-width="1.3" stroke-linecap="round"/>`, bx + this.facing * 38 * BIRD, by - 1, {
                vx: this.facing * 24,
                vy: d * 14 - 6,
                life: 0.45,
              });
          }
        }
        if (t > 1.9 && this.birds.length) {
          for (const b of this.birds) this.free(b, -this.facing * 15 + Math.random() * 20, -80 - Math.random() * 25);
          this.birds = [];
          this.jaw = 0;
        }
        if (t > 1.9 && !this.loose.length) return this.finish();
      }
    }
    this.draw(dt, rel, lift, flap);
  }

  private finish() {
    this.remove();
    this.onDone?.();
  }

  private draw(dt: number, rel: [number, number], lift: number, flap: number) {
    const f = this.facing;
    const bx = this.x + rel[0];
    const by = this.y + rel[1];
    this.rock.setAttribute('transform', `translate(${bx.toFixed(1)} ${by.toFixed(1)})`);
    this.ledgers.setAttribute('transform', `translate(${bx.toFixed(1)} ${this.y.toFixed(1)})`);
    for (const b of this.birds) {
      b.phase += dt * 2 * Math.PI * 2.1 * flap;
      const bob = -2 * Math.sin(b.phase + 0.8);
      const wx = this.x + f * b.ox * K;
      const wy = this.y + KNOT + b.oy * K + bob + lift;
      this.place(b, wx, wy, 32 * Math.sin(b.phase), 0, this.jaw);
      // After the smash the net is gone: the cut ropes just dangle.
      b.rope.setAttribute(
        'd',
        this.struck ? `M${wx.toFixed(1)} ${wy.toFixed(1)} q${(2 * Math.sin(b.phase)).toFixed(1)} 5 -1 10` : `M${wx.toFixed(1)} ${wy.toFixed(1)} L${bx.toFixed(1)} ${(by + KNOT).toFixed(1)}`,
      );
    }
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const b = this.loose[i]!;
      b.age! += dt;
      b.phase += dt * 2 * Math.PI * 4;
      b.vy! += 25 * dt;
      b.fx! += b.vx! * dt;
      b.fy! += b.vy! * dt;
      this.place(b, b.fx!, b.fy!, 36 * Math.sin(b.phase), -10 * f, 0);
      b.rope.setAttribute('d', `M${b.fx!.toFixed(1)} ${b.fy!.toFixed(1)} q${(2.5 * Math.sin(b.age! * 9)).toFixed(1)} 5 0 10`);
      const fade = clamp01(1 - (b.age! - 0.9) / 0.6);
      b.el.style.opacity = String(fade);
      b.rope.style.opacity = String(fade);
      if (fade <= 0) {
        b.el.remove();
        b.rope.remove();
        this.loose.splice(i, 1);
      }
    }
  }

  private place(b: Bird, x: number, y: number, wing: number, tilt: number, jaw: number) {
    b.el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt}) scale(${(BIRD * this.facing).toFixed(3)} ${BIRD.toFixed(3)})`);
    b.el.querySelector('.near')?.setAttribute('transform', `rotate(${wing.toFixed(1)} 2 -28)`);
    b.el.querySelector('.far')?.setAttribute('transform', `rotate(${(wing * 0.8).toFixed(1)} 0 -27)`);
    b.el.querySelector('.lower')?.setAttribute('transform', `rotate(${jaw.toFixed(1)} 27 -17)`);
    b.el.querySelector('.upper')?.setAttribute('transform', `rotate(${(-jaw * 0.35).toFixed(1)} 27 -20)`);
  }
}
