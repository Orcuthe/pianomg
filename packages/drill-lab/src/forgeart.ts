import { blueprint as blueprintOf, metal as metalOf, type BlueprintId, type Item, type MetalId, type Quality } from '@pianomg/keyquest-core';

/**
 * The Forge's pictures, drawn as SVG in code: the item taking shape on the anvil, strike by strike,
 * and small pictures of finished items for the gear screen.
 */

export type SegmentState = 'todo' | 'forging' | 'done' | 'cracked' | 'cooled';

interface Shape {
  /** One path per segment, in a 200 x 100 drawing space. */
  segments: string[];
  /** Parts that aren't forged (hilt, grip, rim). */
  fixtures: string;
}

/** A weapon lies along the anvil, point to the right; armour (a buckler) is a round shield in wedges. */
function shape(id: BlueprintId, count: number): Shape {
  if (blueprintOf(id).kind === 'armour') {
    const cx = 100;
    const cy = 50;
    const r = 40;
    const segments: string[] = [];
    for (let i = 0; i < count; i++) {
      const a0 = (i / count) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / count) * Math.PI * 2 - Math.PI / 2;
      const p = (a: number, rr: number) => `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
      segments.push(`M${p(a0, 9)} L${p(a0, r)} A${r} ${r} 0 0 1 ${p(a1, r)} L${p(a1, 9)} A9 9 0 0 0 ${p(a0, 9)} Z`);
    }
    return { segments, fixtures: `<circle cx="${cx}" cy="${cy}" r="9" fill="#3d434d"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3d434d" stroke-width="3"/>` };
  }
  const long = id === 'longsword';
  const x0 = long ? 52 : 74;
  const x1 = long ? 182 : 160;
  const half = long ? 9 : 12;
  const step = (x1 - 14 - x0) / Math.max(1, count - 1);
  const segments: string[] = [];
  for (let i = 0; i < count; i++) {
    const a = x0 + i * step;
    if (i === count - 1) segments.push(`M${a} ${50 - half} L${x1} 50 L${a} ${50 + half} Z`);
    else segments.push(`M${a} ${50 - half} H${a + step} V${50 + half} H${a} Z`);
  }
  const fixtures =
    `<rect x="${x0 - 6}" y="${50 - half - 8}" width="6" height="${2 * half + 16}" rx="2" fill="#3d434d"/>` +
    `<rect x="${x0 - 28}" y="45" width="22" height="10" rx="3" fill="#5b3a24"/>` +
    `<circle cx="${x0 - 31}" cy="50" r="6" fill="#3d434d"/>`;
  return { segments, fixtures };
}

const lerp = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
};

/**
 * The anvil and the item on it. Redraw with `draw()` as the forging goes; `strike()` swings the
 * hammer and throws sparks.
 */
export class ForgeScene {
  private states: SegmentState[] = [];
  private blueprint: BlueprintId = 'dagger';
  private metal: MetalId = 'iron';
  /** Heat of the segment being forged: 1 white-hot, 0 cold. */
  heat = 1;

  constructor(private readonly host: HTMLElement) {}

  start(blueprint: BlueprintId, metal: MetalId, strikes: number): void {
    this.blueprint = blueprint;
    this.metal = metal;
    this.states = Array.from({ length: strikes }, (_, i) => (i === 0 ? 'forging' : 'todo'));
    this.heat = 1;
    this.draw();
  }

  /** The segment for item `index` is finished, and how it went. */
  finish(index: number, state: 'done' | 'cracked' | 'cooled'): void {
    this.states[index] = state;
    if (index + 1 < this.states.length) this.states[index + 1] = 'forging';
    this.heat = 1;
    this.draw();
  }

  draw(): void {
    const m = metalOf(this.metal);
    const { segments, fixtures } = shape(this.blueprint, this.states.length);
    const hot = lerp(m.colour, m.glow, Math.max(0, Math.min(1, this.heat)));
    const parts = segments.map((d, i) => {
      const s = this.states[i];
      const fill = s === 'todo' ? 'none' : s === 'forging' ? hot : s === 'cooled' ? lerp(m.colour, '#3a3f47', 0.35) : m.colour;
      const stroke = s === 'todo' ? '#6d727d' : '#2a2e35';
      const dash = s === 'todo' ? ' stroke-dasharray="3 3"' : '';
      const crack = s === 'cracked' ? `<path d="${crackOver(d)}" fill="none" stroke="#1b1d22" stroke-width="1.6" stroke-linejoin="round"/>` : '';
      const mark = s === 'forging' ? ' class="forging"' : '';
      return `<path d="${d}"${mark} fill="${fill}" stroke="${stroke}" stroke-width="1.2"${dash}/>${crack}`;
    });
    this.host.innerHTML = `<svg viewBox="0 0 320 110" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${blueprintOf(this.blueprint).name} on the anvil">
<rect x="0" y="0" width="320" height="110" rx="12" fill="#1f1714"/>
<ellipse class="hearth" cx="34" cy="96" rx="26" ry="8" fill="#ff7a1a" opacity="${(0.35 + 0.4 * this.heat).toFixed(2)}"/>
<path d="M14 98 Q20 70 34 62 Q48 70 54 98 Z" fill="#ff9a3c" opacity="${(0.5 + 0.4 * this.heat).toFixed(2)}"/>
<path d="M24 98 Q28 80 34 74 Q40 80 44 98 Z" fill="#ffd27a"/>
<path d="M78 74 H266 Q262 84 246 86 H222 V96 H236 V104 H122 V96 H136 V86 H110 Q86 84 78 74 Z" fill="#4a4e57"/>
<rect x="78" y="68" width="188" height="8" rx="2" fill="#6d727d"/>
<g transform="${blueprintOf(this.blueprint).kind === 'armour' ? 'translate(118 2) scale(0.56)' : 'translate(72 4)'}">${fixtures}${parts.join('')}</g>
<g class="hammer"><rect x="268" y="18" width="8" height="52" rx="3" fill="#5b3a24" transform="rotate(-35 272 66)"/><rect x="252" y="10" width="34" height="18" rx="3" fill="#3d434d" transform="rotate(-35 272 66)"/></g>
<g class="sparks"></g>
</svg>`;
  }

  /** Cool or reheat the segment being forged (1 white-hot, 0 cold), without redrawing the scene. */
  setHeat(heat: number): void {
    this.heat = Math.max(0, Math.min(1, heat));
    const m = metalOf(this.metal);
    this.host.querySelector('.forging')?.setAttribute('fill', lerp(m.colour, m.glow, this.heat));
    this.host.querySelector('.hearth')?.setAttribute('opacity', (0.35 + 0.4 * this.heat).toFixed(2));
  }

  /** Swing the hammer and throw a few sparks. */
  strike(): void {
    const svg = this.host.querySelector('svg');
    const hammer = svg?.querySelector<SVGGElement>('.hammer');
    const sparks = svg?.querySelector<SVGGElement>('.sparks');
    if (!hammer || !sparks) return;
    hammer.classList.remove('swing');
    void hammer.getBoundingClientRect();
    hammer.classList.add('swing');
    const m = metalOf(this.metal);
    for (let i = 0; i < 7; i++) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      const angle = -Math.PI * (0.15 + 0.7 * Math.random());
      const dist = 18 + 26 * Math.random();
      c.setAttribute('cx', '200');
      c.setAttribute('cy', '44');
      c.setAttribute('r', (1 + Math.random() * 1.6).toFixed(1));
      c.setAttribute('fill', i % 2 ? '#ffd27a' : m.glow);
      c.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      c.style.setProperty('--dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
      c.classList.add('spark');
      sparks.appendChild(c);
      setTimeout(() => c.remove(), 600);
    }
  }
}

/** A zigzag crack across a segment, from the path's first point. */
function crackOver(d: string): string {
  const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [0, 0];
  const x = nums[0]!;
  const y = nums[1]!;
  return `M${x + 3} ${y + 1} l4 5 l-3 4 l5 5`;
}

const QUALITY_PIPS: Record<Quality, number> = { cracked: 1, crude: 2, tempered: 3, fine: 4, flawless: 5 };

/** A small picture of a finished item, with its quality as pips underneath. */
export function itemPicture(item: Pick<Item, 'blueprint' | 'metal' | 'quality' | 'edge'>): string {
  const m = metalOf(item.metal);
  const { segments, fixtures } = shape(item.blueprint, 6);
  // Finished: the segments join up, with only faint lines where the strikes fell.
  const seam = lerp(m.colour, '#2a2e35', 0.35);
  const body = segments.map((d) => `<path d="${d}" fill="${m.colour}" stroke="${seam}" stroke-width="0.7"/>`).join('');
  const cracks = item.quality === 'cracked' ? segments.slice(1, 4).map((d) => `<path d="${crackOver(d)}" fill="none" stroke="#1b1d22" stroke-width="1.6"/>`).join('') : '';
  const glint = item.edge ? `<path d="M150 40 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" fill="#fff6c8"/>` : '';
  const pips = Array.from({ length: 5 }, (_, i) => `<circle cx="${76 + i * 12}" cy="104" r="4" fill="${i < QUALITY_PIPS[item.quality] ? '#f0c14b' : '#4a4e57'}"/>`).join('');
  return `<svg viewBox="0 0 200 112" role="img" aria-hidden="true">${fixtures}${body}${cracks}${glint}${pips}</svg>`;
}
