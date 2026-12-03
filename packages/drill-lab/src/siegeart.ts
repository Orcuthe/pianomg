import { staffPosition, type DrillNote, type Target } from '@pianomg/drill-engine';

/**
 * The battlefield for Defend the Village: a grand stave across the screen with the village wall in
 * the middle. Each ogre carries its boulder (the note) along that note's own line or space, with
 * ledger lines as on sheet music. Drawn as SVG; the app moves the ogres every frame with `place()`.
 */

const NS = 'http://www.w3.org/2000/svg';
const H = 290;
const SPACE = 12;
const TREBLE_BOTTOM = 124; // E4
const BASS_BOTTOM = 232; // G2
const WALL_HALF = 22;
/** Narrowest and widest field: shorter roads make room for a bigger stave when the screen allows. */
const MIN_W = 560;
const MAX_W = 1000;

/** Height on the battlefield of a note on its own stave. */
export function noteY(note: DrillNote): number {
  const pos = staffPosition(note.pitch);
  return note.clef === 'treble' ? TREBLE_BOTTOM - (pos - 30) * (SPACE / 2) : BASS_BOTTOM - (pos - 18) * (SPACE / 2);
}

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

const OGRE_LOOK: Record<string, { skin: string; scale: number; crown: boolean }> = {
  grunt: { skin: '#7c9a45', scale: 1.15, crown: false },
  brute: { skin: '#5f7f3a', scale: 1.4, crown: false },
  chieftain: { skin: '#4d6b2f', scale: 1.55, crown: true },
};

export class Battlefield {
  private svg!: SVGSVGElement;
  private W = MAX_W;
  private get wallX(): number {
    return this.W / 2;
  }
  /** Where the roads start (clear of the clefs) and end (at the wall). */
  private road(side: 'left' | 'right'): [number, number] {
    return side === 'left' ? [128, this.wallX - WALL_HALF - 16] : [this.W - 72, this.wallX + WALL_HALF + 16];
  }
  private ogres = new Map<number, SVGGElement>();
  private wallCracks!: SVGGElement;
  private flashes!: SVGGElement;

  constructor(private readonly host: HTMLElement) {}

  /** Draw the empty field: staves, clefs, the wall and its gate. */
  reset(landmarks: boolean): void {
    this.host.innerHTML = '';
    this.ogres.clear();
    // As wide as the space's shape needs, so the stave fills the height available.
    const aspect = (this.host.clientWidth || 1000) / (this.host.clientHeight || 290);
    this.W = Math.round(Math.max(MIN_W, Math.min(MAX_W, H * aspect)));
    const W = this.W;
    const WALL_X = this.wallX;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': 'The village wall, with ogres approaching along the stave' });
    this.svg = svg;
    el('rect', { x: 0, y: 0, width: W, height: H, rx: 14, fill: '#f6f1e3' }, svg);
    const lines = el('g', { stroke: '#2b2b33', 'stroke-width': 1.3 }, svg);
    for (const bottom of [TREBLE_BOTTOM, BASS_BOTTOM]) {
      for (let i = 0; i < 5; i++) el('line', { x1: 14, x2: W - 14, y1: bottom - i * SPACE, y2: bottom - i * SPACE }, lines);
    }
    el('line', { x1: 14, x2: 14, y1: TREBLE_BOTTOM - 4 * SPACE, y2: BASS_BOTTOM, stroke: '#2b2b33', 'stroke-width': 1.6 }, svg);
    if (landmarks) {
      const glow = el('g', { stroke: 'rgba(240,180,0,0.5)', 'stroke-width': 4 }, svg);
      el('line', { x1: 60, x2: W - 14, y1: TREBLE_BOTTOM - SPACE, y2: TREBLE_BOTTOM - SPACE }, glow); // G4
      el('line', { x1: 60, x2: W - 14, y1: BASS_BOTTOM - 3 * SPACE, y2: BASS_BOTTOM - 3 * SPACE }, glow); // F3
    }
    // Clefs from the music font (SMuFL: treble U+E050 on the G line, bass U+E062 on the F line).
    const clef = (glyph: string, y: number) => {
      const t = el('text', { x: 22, y, 'font-family': 'Bravura', 'font-size': SPACE * 4, fill: '#2b2b33' }, svg);
      t.textContent = glyph;
    };
    clef('', TREBLE_BOTTOM - SPACE);
    clef('', BASS_BOTTOM - 3 * SPACE);
    // The village wall: stone, battlements, a gate between the staves.
    const wall = el('g', {}, svg);
    el('rect', { x: WALL_X - WALL_HALF, y: 26, width: WALL_HALF * 2, height: H - 44, fill: '#9a8f7d', stroke: '#5c5446', 'stroke-width': 2 }, wall);
    for (let i = 0; i < 3; i++) el('rect', { x: WALL_X - WALL_HALF + i * 16, y: 16, width: 12, height: 12, fill: '#9a8f7d', stroke: '#5c5446', 'stroke-width': 2 }, wall);
    for (let y = 40; y < H - 24; y += 18) el('line', { x1: WALL_X - WALL_HALF, x2: WALL_X + WALL_HALF, y1: y, y2: y, stroke: '#7d7364', 'stroke-width': 1 }, wall);
    el('path', { d: `M${WALL_X - 12} ${BASS_BOTTOM - 4 * SPACE - 8} v-26 a12 12 0 0 1 24 0 v26 Z`, fill: '#5b3a24', stroke: '#3b2516', 'stroke-width': 2 }, wall);
    this.wallCracks = el('g', { stroke: '#2a241c', 'stroke-width': 2.4, fill: 'none', 'stroke-linejoin': 'round' }, svg);
    this.flashes = el('g', {}, svg);
    this.host.appendChild(svg);
  }

  /** A new ogre at the start of its road. */
  spawn(target: Target): void {
    const g = el('g', { class: 'ogre' }, this.svg);
    this.ogres.set(target.id, g);
    this.drawOgre(g, target);
    this.place(target, 0);
  }

  private drawOgre(g: SVGGElement, target: Target) {
    g.innerHTML = '';
    const look = OGRE_LOOK[target.tag ?? 'grunt'] ?? OGRE_LOOK.grunt!;
    const y = noteY(target.note);
    // The ogre walks behind its boulder: on the left road it faces right, on the right road left.
    const dir = target.side === 'left' ? -1 : 1;
    const body = el('g', { transform: `translate(${dir * 26 * look.scale} ${y}) scale(${look.scale})` }, g);
    el('ellipse', { cx: dir * 6, cy: 6, rx: 13, ry: 16, fill: look.skin, stroke: '#2f3d1a', 'stroke-width': 1.5 }, body);
    el('circle', { cx: dir * 4, cy: -14, r: 9, fill: look.skin, stroke: '#2f3d1a', 'stroke-width': 1.5 }, body);
    el('circle', { cx: dir * 1 - dir * 4, cy: -16, r: 1.6, fill: '#1b1d12' }, body);
    el('path', { d: `M${-dir * 4} 0 L${-dir * 18} -2`, stroke: look.skin, 'stroke-width': 6, 'stroke-linecap': 'round' }, body);
    if (look.crown) el('path', { d: `M${dir * 4 - 8} -22 l3 -7 l3 5 l2 -6 l2 6 l3 -5 l3 7 Z`, fill: '#e0b23a', stroke: '#8a6a17' }, body);
    // Hits still needed, as pips above the head.
    for (let i = 0; i < target.hitsLeft; i++) el('circle', { cx: dir * 24 + (i - (target.hitsLeft - 1) / 2) * 8, cy: y - 34 * look.scale, r: 3, fill: '#c0392b' }, g);
    // The boulder: a notehead of stone, with ledger lines where the note needs them.
    for (const ly of ledgers(target.note)) el('line', { x1: -13, x2: 13, y1: ly, y2: ly, stroke: '#2b2b33', 'stroke-width': 1.3 }, g);
    el('ellipse', { cx: 0, cy: y, rx: 8.6, ry: 6.4, transform: `rotate(-22 0 ${y})`, fill: '#6b6f76', stroke: '#2b2b33', 'stroke-width': 1.4 }, g);
    el('ellipse', { cx: -2.5, cy: y - 2, rx: 3, ry: 1.6, transform: `rotate(-22 -2.5 ${y - 2})`, fill: '#a7abb2' }, g);
  }

  /** Move an ogre along its road: `progress` 0 at the start, 1 at the wall. */
  place(target: Target, progress: number): void {
    const g = this.ogres.get(target.id);
    if (!g) return;
    const [from, to] = this.road(target.side);
    g.setAttribute('transform', `translate(${(from + (to - from) * progress).toFixed(1)} 0)`);
  }

  /** A hit that didn't stop it: the ogre staggers and hoists the boulder to its new note. */
  stagger(target: Target): void {
    const g = this.ogres.get(target.id);
    if (!g) return;
    this.drawOgre(g, target);
    g.classList.remove('hurt');
    void g.getBoundingClientRect();
    g.classList.add('hurt');
  }

  /** Stopped: the ogre topples and a coin pops out. */
  defeat(target: Target): void {
    const g = this.ogres.get(target.id);
    if (!g) return;
    this.ogres.delete(target.id);
    g.classList.add('down');
    const coin = el('circle', { cx: 0, cy: noteY(target.note) - 20, r: 6, fill: '#f0c14b', stroke: '#8a6a17', class: 'coin' }, g);
    void coin;
    setTimeout(() => g.remove(), 700);
  }

  /** It reached the wall: a crack appears where it struck. */
  breach(target: Target, count: number): void {
    const g = this.ogres.get(target.id);
    this.ogres.delete(target.id);
    g?.remove();
    const x = this.wallX + (target.side === 'left' ? -WALL_HALF : WALL_HALF);
    const y = noteY(target.note);
    const s = target.side === 'left' ? 1 : -1;
    el('path', { d: `M${x} ${y - 12} l${s * 8} 6 l${-s * 5} 6 l${s * 9} 6 l${-s * 4} 8` }, this.wallCracks);
    this.svg.classList.remove('shake');
    void this.svg.getBoundingClientRect();
    this.svg.classList.add('shake');
    void count;
  }

  /** A wrong key: a red notehead where it was played, beside the ogre it was meant for, for a moment. */
  miss(near: Target, played: DrillNote, progress: number): void {
    const [from, to] = this.road(near.side);
    const x = from + (to - from) * progress + (near.side === 'left' ? 22 : -22);
    const y = noteY(played);
    const g = el('g', { class: 'miss' }, this.flashes);
    for (const ly of ledgers(played)) el('line', { x1: x - 13, x2: x + 13, y1: ly, y2: ly, stroke: '#d0312d', 'stroke-width': 1.3 }, g);
    el('ellipse', { cx: x, cy: y, rx: 8.6, ry: 6.4, transform: `rotate(-22 ${x} ${y})`, fill: '#d0312d' }, g);
    setTimeout(() => g.remove(), 900);
  }

  clear(): void {
    for (const g of this.ogres.values()) g.remove();
    this.ogres.clear();
  }
}
