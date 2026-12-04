import { blueprint as blueprintOf, metal as metalOf, type Blueprint, type BlueprintId, type Item, type MetalId, type Quality, type TierId } from '@pianomg/keyquest-core';

/**
 * The Forge's pictures, drawn as SVG in code: the item taking shape on the anvil, strike by strike,
 * and small pictures of finished items for the gear screen.
 */

export type SegmentState = 'todo' | 'forging' | 'done' | 'cracked' | 'cooled';

interface Shape {
  /** One path per segment, in a 200 x 100 drawing space. */
  segments: string[];
  /** Parts that aren't forged (hilt, grip, rim), drawn under the segments. */
  fixtures: string;
  /** Drawn over the segments (a helm's eye slit). */
  over?: string;
}

/**
 * Bands across an outline, top to bottom: `half(y)` is the outline's half-width at height y. Each
 * band follows the outline's curve. `apart` draws a pair (bracers, greaves) side by side.
 */
function bands(count: number, top: number, bottom: number, half: (y: number) => number, apart = 0): string[] {
  const out: string[] = [];
  const pt = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  for (let i = 0; i < count; i++) {
    const y0 = top + ((bottom - top) * i) / count;
    const y1 = top + ((bottom - top) * (i + 1)) / count;
    const ys = [0, 0.25, 0.5, 0.75, 1].map((t) => y0 + (y1 - y0) * t);
    const piece = (cx: number) =>
      `M${ys.map((y) => pt(cx + half(y), y)).join(' L')} L${[...ys].reverse().map((y) => pt(cx - half(y), y)).join(' L')} Z`;
    out.push(apart ? piece(100 - apart) + piece(100 + apart) : piece(100));
  }
  return out;
}

const dome = (r: number, top: number, bottom: number) => (y: number) => (y > bottom - r * 0.2 ? r : r * Math.sqrt(Math.max(0.02, 1 - ((bottom - r * 0.2 - y) / (bottom - r * 0.2 - top)) ** 2)));

/** Armour by its form: shields, helms, body armour, and pairs for arms and legs. */
function armourShape(b: Blueprint, count: number): Shape {
  const name = b.id;
  if (b.form === 'shield' && (name === 'buckler' || name === 'roundshield')) {
    const cx = 100;
    const cy = 50;
    const r = name === 'buckler' ? 36 : 44;
    const segments: string[] = [];
    for (let i = 0; i < count; i++) {
      const a0 = (i / count) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / count) * Math.PI * 2 - Math.PI / 2;
      const p = (a: number, rr: number) => `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
      segments.push(`M${p(a0, 9)} L${p(a0, r)} A${r} ${r} 0 0 1 ${p(a1, r)} L${p(a1, 9)} A9 9 0 0 0 ${p(a0, 9)} Z`);
    }
    return { segments, fixtures: `<circle cx="${cx}" cy="${cy}" r="9" fill="#3d434d"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3d434d" stroke-width="3"/>` };
  }
  if (b.form === 'shield') {
    const outline: Record<string, (y: number) => number> = {
      heatershield: (y) => (y < 45 ? 38 : 38 * Math.sqrt(Math.max(0, 1 - ((y - 45) / 52) ** 2))),
      kiteshield: (y) => (y < 30 ? 22 + y * 0.6 : 40 * Math.max(0.02, 1 - (y - 30) / 68)),
      towershield: (y) => (y < 8 ? 30 + y : 38),
    };
    return { segments: bands(count, 4, 97, outline[name] ?? outline.heatershield!), fixtures: '' };
  }
  if (b.form === 'helm') {
    const great = name === 'greathelm' || name === 'fullhelm';
    const segments = bands(count, 8, great ? 94 : 78, great ? (y) => (y < 22 ? 26 + y * 0.5 : 36) : dome(name === 'chaincoif' ? 34 : 38, 8, 78));
    const slit = great ? `<rect x="72" y="44" width="56" height="5" rx="2" fill="#16161d"/><rect x="98" y="49" width="4" height="22" fill="#16161d"/>` : '';
    // The slit is drawn over the plates, so it goes in last: returned as a fixture after the segments.
    return { segments, fixtures: '', over: slit };
  }
  if (b.form === 'limbs') {
    const segments = bands(count, 10, 92, (y) => 13 + (y - 10) * 0.05, 26);
    return { segments, fixtures: '' };
  }
  // Body armour: shoulders, a chest, and a waist.
  const segments = bands(count, 8, 94, (y) => (y < 14 ? 34 + (y - 8) * 2 : y < 30 ? 46 : 46 - (y - 30) * 0.22));
  return { segments, fixtures: `<path d="M82 8 Q100 22 118 8" fill="none" stroke="#3d434d" stroke-width="3"/>` };
}

/** A weapon lies along the anvil, point or head to the right; longer and broader up the ladder. */
function shape(id: BlueprintId, count: number): Shape {
  const b = blueprintOf(id);
  if (b.kind === 'armour') return armourShape(b, count);
  const tier = TIER_ORDER.indexOf(b.tier);
  if (b.axe) {
    // A haft, and a head that widens to its edge, forged in slices.
    const haft = 70 + tier * 22;
    const x0 = 184 - 38;
    const reach = 14 + tier * 4;
    const segments: string[] = [];
    for (let i = 0; i < count; i++) {
      const a = x0 + (38 * i) / count;
      const c = x0 + (38 * (i + 1)) / count;
      const h = (x: number) => 7 + (reach - 7) * ((x - x0) / 38) ** 1.4;
      segments.push(`M${a.toFixed(1)} ${(50 - h(a) - 4).toFixed(1)} L${c.toFixed(1)} ${(50 - h(c) - 4).toFixed(1)} L${c.toFixed(1)} ${(50 + h(c)).toFixed(1)} L${a.toFixed(1)} ${(50 + h(a)).toFixed(1)} Z`);
    }
    const fixtures = `<rect x="${x0 - haft + 10}" y="46" width="${haft}" height="8" rx="3" fill="#5b3a24"/>`;
    return { segments, fixtures };
  }
  const len = [62, 80, 100, 116, 128][tier] ?? 100;
  const half = [9, 11, 9, 11, 12][tier] ?? 10;
  const grip = tier === 4 ? 32 : 22;
  const x1 = 186;
  const x0 = x1 - len;
  const step = (x1 - 14 - x0) / Math.max(1, count - 1);
  const segments: string[] = [];
  for (let i = 0; i < count; i++) {
    const a = x0 + i * step;
    if (i === count - 1) segments.push(`M${a} ${50 - half} L${x1} 50 L${a} ${50 + half} Z`);
    else segments.push(`M${a} ${50 - half} H${a + step} V${50 + half} H${a} Z`);
  }
  const fixtures =
    `<rect x="${x0 - 6}" y="${50 - half - 8}" width="6" height="${2 * half + 16}" rx="2" fill="#3d434d"/>` +
    `<rect x="${x0 - 6 - grip}" y="45" width="${grip}" height="10" rx="3" fill="#5b3a24"/>` +
    `<circle cx="${x0 - 9 - grip}" cy="50" r="6" fill="#3d434d"/>`;
  return { segments, fixtures };
}

const TIER_ORDER: readonly TierId[] = ['light', 'sidearm', 'onehand', 'heavy', 'twohand'];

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
  private blueprint: BlueprintId = 'shiv';
  private metal: MetalId = 'copper';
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
    const { segments, fixtures, over = '' } = shape(this.blueprint, this.states.length);
    const hot = lerp(m.colour, m.glow, Math.max(0, Math.min(1, this.heat)));
    const armour = blueprintOf(this.blueprint).kind === 'armour';
    const parts = segments.map((d, i) => {
      const s = this.states[i];
      // Armour that missed the beat has rings missing: shown as a gap, outlined, not filled.
      const gap = armour && s === 'cooled';
      const fill = s === 'todo' || gap ? 'none' : s === 'forging' ? hot : s === 'cooled' ? lerp(m.colour, '#3a3f47', 0.35) : m.colour;
      const stroke = s === 'todo' ? '#6d727d' : gap ? m.colour : '#2a2e35';
      const dash = s === 'todo' || gap ? ' stroke-dasharray="3 3"' : '';
      const crack = s === 'cracked' ? (armour ? dentOver(d) : `<path d="${crackOver(d)}" fill="none" stroke="#1b1d22" stroke-width="1.6" stroke-linejoin="round"/>`) : '';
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
<g transform="${blueprintOf(this.blueprint).kind === 'armour' ? 'translate(116 6) scale(0.6)' : 'translate(72 4)'}">${fixtures}${parts.join('')}${over}</g>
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

/** A dent in a plate: a dark hollow with a bright rim, in the middle of the segment. */
function dentOver(d: string): string {
  const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [0, 0];
  const xs = nums.filter((_, i) => i % 2 === 0);
  const ys = nums.filter((_, i) => i % 2 === 1);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="7" ry="3.2" fill="#1b1d22" opacity=".55"/><path d="M${(x - 7).toFixed(1)} ${(y + 1).toFixed(1)} Q${x.toFixed(1)} ${(y + 5).toFixed(1)} ${(x + 7).toFixed(1)} ${(y + 1).toFixed(1)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>`;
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
  const { segments, fixtures, over = '' } = shape(item.blueprint, 6);
  // Finished: the segments join up, with only faint lines where the strikes fell.
  const seam = lerp(m.colour, '#2a2e35', 0.35);
  const body = segments.map((d) => `<path d="${d}" fill="${m.colour}" stroke="${seam}" stroke-width="0.7"/>`).join('');
  const cracks = item.quality === 'cracked' ? segments.slice(1, 4).map((d) => `<path d="${crackOver(d)}" fill="none" stroke="#1b1d22" stroke-width="1.6"/>`).join('') : '';
  const glint = item.edge ? `<path d="M150 40 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 Z" fill="#fff6c8"/>` : '';
  const pips = Array.from({ length: 5 }, (_, i) => `<circle cx="${76 + i * 12}" cy="104" r="4" fill="${i < QUALITY_PIPS[item.quality] ? '#f0c14b' : '#4a4e57'}"/>`).join('');
  return `<svg viewBox="0 0 200 112" role="img" aria-hidden="true">${fixtures}${body}${over}${cracks}${glint}${pips}</svg>`;
}
