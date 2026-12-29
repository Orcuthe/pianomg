import { Accidental, Beam, Dot, Formatter, GhostNote, Renderer, Stave, StaveConnector, StaveNote, Voice } from 'vexflow/bravura';
import { barBeats, type Spell, type SpellNote } from '@pianomg/keyquest-core';

const SVG = 'http://www.w3.org/2000/svg';
const INK = '#2b2233';
/** Vex durations by length in crotchet beats, longest first. */
const DURATIONS: Array<[number, string, boolean]> = [
  [4, 'w', false],
  [3, 'h', true],
  [2, 'h', false],
  [1.5, 'q', true],
  [1, 'q', false],
  [0.75, '8', true],
  [0.5, '8', false],
  [0.25, '16', false],
];
const durationOf = (length: number): [string, boolean] => {
  const d = DURATIONS.find(([l]) => l <= length + 1e-6) ?? DURATIONS[DURATIONS.length - 1]!;
  return [d[1], d[2]];
};
/** Lengths that fill a gap, longest first. */
function fill(gap: number): number[] {
  const out: number[] = [];
  let left = gap;
  while (left > 0.2) {
    const d = DURATIONS.find(([l, , dotted]) => !dotted && l <= left + 1e-6);
    if (!d) break;
    out.push(d[0]);
    left -= d[0];
  }
  return out;
}

const vexKey = (n: SpellNote) => {
  const p = n.note.pitch;
  return `${p.step.toLowerCase()}${p.alter > 0 ? '#'.repeat(p.alter) : 'b'.repeat(-p.alter)}/${p.octave}`;
};

/** Where each note's head is, in the picture's units. */
interface Head {
  x: number;
  y: number;
}

export type NoteLight = 'lit' | 'wobble' | 'wrong' | 'missed' | 'demo' | 'next' | null;

/**
 * A spell on the stave, as it would be printed: its notes in both clefs if both hands play, joined one to the
 * next by curls of light (about three-quarters of a circle; above the notes for the right hand, below for the
 * left; gentler arcs over long jumps). Each curl draws itself as its note is played. A wand-tip marks how far
 * the pupil has got, and an ember follows at the round's pace.
 */
export class SpellView {
  private svg: SVGSVGElement | null = null;
  private layer: SVGGElement | null = null;
  private heads: Head[] = [];
  /** The curl from note i to note i+1 (or null where notes sound together). */
  private curls: Array<{ dim: SVGPathElement; lit: SVGPathElement; length: number } | null> = [];
  private glows: SVGEllipseElement[] = [];
  private wand: SVGCircleElement | null = null;
  private ember: SVGCircleElement | null = null;
  private notes: SpellNote[] = [];
  private scale = 1;

  constructor(private readonly host: HTMLElement) {}

  /** The spell's notes in playing order (by time, then low to high): the order the curls join them. */
  static order(spell: Pick<Spell, 'notes'>): SpellNote[] {
    return [...spell.notes].sort((a, b) => a.beat - b.beat || a.note.pitch.midi - b.note.pitch.midi);
  }

  draw(spell: Spell): void {
    this.notes = SpellView.order(spell);
    this.host.innerHTML = '';
    const clefs = (['treble', 'bass'] as const).filter((c) => this.notes.some((n) => n.note.clef === c));
    const both = clefs.length === 2;
    const view = Math.max(300, this.host.clientWidth || 600);
    const firstExtra = 60;
    // Notes close together, as printed, so the curls between them stay small: each bar as wide as its notes need.
    const beatsInBar = barBeats(spell.time);
    const slots = Array.from({ length: spell.bars }, (_, b) => new Set(this.notes.filter((n) => n.beat >= b * beatsInBar - 1e-6 && n.beat < (b + 1) * beatsInBar - 1e-6).map((n) => n.beat.toFixed(3))).size);
    const widths = slots.map((k) => Math.max(70, 26 + k * 27));
    const naturalW = 20 + firstExtra + widths.reduce((a, b) => a + b, 0);
    this.scale = Math.max(0.6, Math.min(1.5, view / naturalW));
    // Any room to spare is shared out, but not so much that notes drift far apart.
    const spare = Math.max(0, view / this.scale - naturalW);
    const stretch = Math.min(spare, naturalW * 0.1) / spell.bars;
    const offset = (view / this.scale - naturalW - stretch * spell.bars) / 2;
    const staveGap = 120;
    const height = (both ? 70 + staveGap + 110 : 180) * this.scale;
    const renderer = new Renderer(this.host as HTMLDivElement, Renderer.Backends.SVG);
    renderer.resize(view, height);
    const ctx = renderer.getContext();
    ctx.scale(this.scale, this.scale);
    ctx.setFillStyle(INK);
    ctx.setStrokeStyle(INK);
    const beatsPerBar = barBeats(spell.time);
    const positions = new Map<SpellNote, { sn: StaveNote; index: number }>();
    let x = 10 + Math.max(0, offset);
    for (let b = 0; b < spell.bars; b++) {
      const w = widths[b]! + stretch + (b === 0 ? firstExtra : 0);
      const staves = clefs.map((clef, k) => {
        const s = new Stave(x, both ? 40 + k * staveGap : 55, w);
        if (b === 0) s.addClef(clef).addTimeSignature(`${spell.time[0]}/${spell.time[1]}`);
        if (b === spell.bars - 1) s.setEndBarType(3);
        s.setContext(ctx).draw();
        return s;
      });
      if (both) {
        if (b === 0) new StaveConnector(staves[0]!, staves[1]!).setType('brace').setContext(ctx).draw();
        new StaveConnector(staves[0]!, staves[1]!).setType(b === spell.bars - 1 ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();
        if (b === 0) new StaveConnector(staves[0]!, staves[1]!).setType('singleLeft').setContext(ctx).draw();
      }
      const voices: Voice[] = [];
      const beamsets: Beam[][] = [];
      clefs.forEach((clef) => {
        const start = b * beatsPerBar;
        const end = start + beatsPerBar;
        const mine = this.notes.filter((n) => n.note.clef === clef && n.beat >= start - 1e-6 && n.beat < end - 1e-6);
        // Notes starting together on a stave make one chord.
        const groups: SpellNote[][] = [];
        for (const n of mine) {
          const g = groups[groups.length - 1];
          if (g && Math.abs(g[0]!.beat - n.beat) < 1e-6) g.push(n);
          else groups.push([n]);
        }
        const tickables: Array<StaveNote | GhostNote> = [];
        let at = start;
        const gap = (to: number) => {
          for (const l of fill(to - at)) tickables.push(new GhostNote({ duration: durationOf(l)[0] }));
          at = to;
        };
        for (const g of groups) {
          gap(g[0]!.beat);
          const length = Math.min(...g.map((n) => n.length), end - g[0]!.beat);
          const [duration, dotted] = durationOf(length);
          const sorted = [...g].sort((a, c) => a.note.pitch.midi - c.note.pitch.midi);
          const sn = new StaveNote({ keys: sorted.map(vexKey), duration, clef, autoStem: true });
          if (dotted) Dot.buildAndAttach([sn], { all: true });
          sorted.forEach((n, i) => {
            if (n.note.pitch.alter !== 0) sn.addModifier(new Accidental(n.note.pitch.alter > 0 ? '#'.repeat(n.note.pitch.alter) : 'b'.repeat(-n.note.pitch.alter)), i);
            positions.set(n, { sn, index: i });
          });
          sn.setStyle({ fillStyle: INK, strokeStyle: INK });
          tickables.push(sn);
          at = g[0]!.beat + length;
        }
        gap(end);
        const voice = new Voice({ numBeats: spell.time[0], beatValue: spell.time[1] }).setMode(Voice.Mode.SOFT);
        voice.addTickables(tickables);
        voices.push(voice);
        beamsets.push(Beam.generateBeams(tickables.filter((t): t is StaveNote => t instanceof StaveNote)));
      });
      const formatter = new Formatter();
      voices.forEach((v) => formatter.joinVoices([v]));
      formatter.format(voices, Math.max(...staves.map((s) => s.getNoteEndX() - s.getNoteStartX())) - 16);
      voices.forEach((v, k) => v.draw(ctx, staves[k]!));
      for (const set of beamsets) for (const beam of set) beam.setContext(ctx).draw();
      x += w;
    }
    this.svg = this.host.querySelector('svg');
    this.heads = this.notes.map((n) => {
      const p = positions.get(n);
      if (!p) return { x: 0, y: 0 };
      const ys = p.sn.getYs();
      return { x: p.sn.getAbsoluteX() + 6, y: ys[p.index] ?? ys[0] ?? 0 };
    });
    this.drawLight();
  }

  /** The curls, the glows, the wand and the ember, over the music. */
  private drawLight(): void {
    const svg = this.svg;
    if (!svg) return;
    const defs = document.createElementNS(SVG, 'defs');
    defs.innerHTML =
      '<filter id="spellGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>';
    svg.append(defs);
    const layer = document.createElementNS(SVG, 'g');
    layer.setAttribute('class', 'spellLight');
    svg.append(layer);
    this.layer = layer;
    this.curls = [];
    this.glows = [];
    for (let i = 0; i < this.heads.length - 1; i++) {
      const a = this.heads[i]!;
      const b = this.heads[i + 1]!;
      const together = Math.abs(this.notes[i]!.beat - this.notes[i + 1]!.beat) < 1e-6;
      if (together) {
        this.curls.push(null);
        continue;
      }
      const d = curl(a, b, this.notes[i + 1]!.hand === 'right');
      const dim = path(d, 'curl dim');
      const lit = path(d, 'curl lit');
      layer.append(dim, lit);
      const length = typeof lit.getTotalLength === 'function' ? lit.getTotalLength() || 0 : 0;
      if (length) {
        lit.style.strokeDasharray = `${length}`;
        lit.style.strokeDashoffset = `${length}`;
      } else lit.style.opacity = '0';
      this.curls.push({ dim, lit, length });
    }
    for (const h of this.heads) {
      const e = document.createElementNS(SVG, 'ellipse');
      e.setAttribute('cx', `${h.x}`);
      e.setAttribute('cy', `${h.y}`);
      e.setAttribute('rx', '7.5');
      e.setAttribute('ry', '5.5');
      e.setAttribute('class', 'head');
      layer.append(e);
      this.glows.push(e);
    }
    this.ember = circle('ember', 5);
    this.wand = circle('wand', 9);
    layer.append(this.ember, this.wand);
    this.ember.style.opacity = '0';
    this.wand.style.opacity = '0';
  }

  /** Back to the spell unlit, ready to play. */
  reset(): void {
    for (const c of this.curls) {
      if (!c) continue;
      if (c.length) c.lit.style.strokeDashoffset = `${c.length}`;
      else c.lit.style.opacity = '0';
      c.lit.classList.remove('demo');
    }
    for (const g of this.glows) g.setAttribute('class', 'head');
    if (this.wand) this.wand.style.opacity = '0';
    if (this.ember) this.ember.style.opacity = '0';
    this.layer?.classList.remove('cast', 'fizzle');
  }

  /** Light note `i` (and draw the curl leading to it): played, or shown by the mage. */
  light(i: number, how: NoteLight): void {
    const g = this.glows[i];
    if (!g) return;
    g.setAttribute('class', how ? `head ${how}` : 'head');
    if (how === 'next' || how === 'wrong' || how === null) return;
    const c = i > 0 ? this.curls[i - 1] : null;
    if (c) {
      c.lit.classList.toggle('demo', how === 'demo');
      if (c.length) c.lit.style.strokeDashoffset = '0';
      else c.lit.style.opacity = '1';
    }
    if (how !== 'demo' && how !== 'missed') this.moveWand(i);
  }

  /** A wrong key: a red puff where the wand is (or, before it's moved, at the note being looked for). */
  puff(at: number): void {
    const w = this.wand;
    if (!w || !this.layer) return;
    const shown = w.style.opacity === '1';
    const h = this.heads[at];
    const p = circle('puff', 10);
    p.setAttribute('cx', shown ? (w.getAttribute('cx') ?? '0') : `${h?.x ?? 0}`);
    p.setAttribute('cy', shown ? (w.getAttribute('cy') ?? '0') : `${h?.y ?? 0}`);
    this.layer.append(p);
    setTimeout(() => p.remove(), 600);
  }

  /** The wand at a place on the path (a note index with a fraction, as for the ember); `frozen`: after a wrong key. */
  wandAt(at: number, frozen = false): void {
    const w = this.wand;
    if (!w) return;
    const p = this.pointAt(at);
    if (!p) return;
    w.setAttribute('cx', `${p.x}`);
    w.setAttribute('cy', `${p.y}`);
    w.style.opacity = '1';
    w.classList.toggle('frozen', frozen);
  }

  /** A burst of sparks at note `i`: a right note. */
  spark(i: number): void {
    const h = this.heads[i];
    if (!h || !this.layer) return;
    const g = document.createElementNS(SVG, 'g');
    g.setAttribute('class', 'sparks');
    g.setAttribute('transform', `translate(${h.x} ${h.y})`);
    // The burst grows from the note: the animation goes on an inner group, the place on the outer.
    const burst = document.createElementNS(SVG, 'g');
    g.append(burst);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const line = document.createElementNS(SVG, 'line');
      line.setAttribute('x1', `${Math.cos(a) * 7}`);
      line.setAttribute('y1', `${Math.sin(a) * 7}`);
      line.setAttribute('x2', `${Math.cos(a) * 14}`);
      line.setAttribute('y2', `${Math.sin(a) * 14}`);
      burst.append(line);
    }
    this.layer.append(g);
    setTimeout(() => g.remove(), 450);
  }

  /** A point on the path: note index `at`, with the fraction of the way along the curl to the next. */
  private pointAt(at: number): Head | null {
    if (!this.heads.length) return null;
    const i = Math.max(0, Math.min(this.heads.length - 1, Math.floor(at)));
    const f = Math.max(0, Math.min(1, at - i));
    const a = this.heads[i]!;
    const b = this.heads[Math.min(this.heads.length - 1, i + 1)]!;
    const c = this.curls[i];
    if (f > 0 && c && c.length && typeof c.dim.getPointAtLength === 'function') {
      const p = c.dim.getPointAtLength(c.length * f);
      return { x: p.x, y: p.y };
    }
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  /** Colours for a costume: the path as played, the teacher's playing, the chaser and the leader. */
  colour(colours: { lit: string; demo: string; chaser: string; leader: string }): void {
    for (const [k, v] of Object.entries(colours)) this.host.style.setProperty(`--spell-${k}`, v);
  }

  moveWand(i: number): void {
    const h = this.heads[i];
    if (!h || !this.wand) return;
    this.wand.setAttribute('cx', `${h.x}`);
    this.wand.setAttribute('cy', `${h.y}`);
    this.wand.style.opacity = '1';
  }

  /** The ember at a point between notes: `at` is a note index with a fraction (1.5: halfway from the second note to the third). */
  emberAt(at: number | null): void {
    const e = this.ember;
    if (!e) return;
    const p = at === null || at < 0 ? null : this.pointAt(at);
    if (!p) {
      e.style.opacity = '0';
      return;
    }
    e.setAttribute('cx', `${p.x}`);
    e.setAttribute('cy', `${p.y}`);
    e.style.opacity = '1';
  }

  /** The whole spell flashes: cast. */
  cast(): void {
    this.layer?.classList.add('cast');
  }

  /** The spell fizzles out. */
  fizzle(): void {
    this.layer?.classList.add('fizzle');
    if (this.ember) this.ember.style.opacity = '0';
  }

  /** For tests: where note `i`'s head is, in page pixels relative to the view. */
  headAt(i: number): Head | undefined {
    const h = this.heads[i];
    return h ? { x: h.x * this.scale, y: h.y * this.scale } : undefined;
  }
}

/**
 * A curl from `a` to `b`: about three-quarters of a circle, bulging above for the right hand and below for the
 * left. Over a long jump (a hand change, say) a full curl would be huge, so it becomes a gentle arc.
 */
export function curl(a: Head, b: Head, above: boolean): string {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d < 0.5) return `M ${a.x} ${a.y}`;
  const long = d > 72;
  const r = long ? d * 0.7 : d / Math.SQRT2;
  // Of the two ways round, the one whose middle lies on the wanted side.
  const options = [0, 1].map((sweep) => {
    const mid = arcMiddle(a, b, r, long ? 0 : 1, sweep);
    return { sweep, y: mid.y };
  });
  const pick = options.sort((p, q) => (above ? p.y - q.y : q.y - p.y))[0]!;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${long ? 0 : 1} ${pick.sweep} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

/** The middle point of an SVG arc from `a` to `b` of radius `r`, by the SVG spec's centre conversion. */
export function arcMiddle(a: Head, b: Head, r: number, large: number, sweep: number): Head {
  const x1 = (a.x - b.x) / 2;
  const y1 = (a.y - b.y) / 2;
  const sq = x1 * x1 + y1 * y1;
  const coef = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, (r * r - sq) / sq));
  const cxp = coef * y1;
  const cyp = -coef * x1;
  const cx = cxp + (a.x + b.x) / 2;
  const cy = cyp + (a.y + b.y) / 2;
  const t1 = Math.atan2((y1 - cyp) / r, (x1 - cxp) / r);
  let dt = Math.atan2((-y1 - cyp) / r, (-x1 - cxp) / r) - t1;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  return { x: cx + r * Math.cos(t1 + dt / 2), y: cy + r * Math.sin(t1 + dt / 2) };
}

function path(d: string, cls: string): SVGPathElement {
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', d);
  p.setAttribute('class', cls);
  p.setAttribute('fill', 'none');
  return p;
}

function circle(cls: string, r: number): SVGCircleElement {
  const c = document.createElementNS(SVG, 'circle');
  c.setAttribute('r', `${r}`);
  c.setAttribute('class', cls);
  return c;
}
