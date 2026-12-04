import { Accidental, Formatter, Renderer, Stave, StaveNote, Voice } from 'vexflow/bravura';
import type { StepResult, Tune, TuneNote } from '@pianomg/keyquest-core';

const INK = '#16161d';
const GOLD = '#c08a00';
const RESULT: Record<StepResult, string> = { sure: '#1d7a46', wobble: '#d48a00', stumble: '#d0312d', splash: '#d0312d' };
const DURATION: Record<number, string> = { 1: 'q', 2: 'h', 4: 'w' };

function vexKey(n: TuneNote): string {
  const p = n.note.pitch;
  const acc = p.alter > 0 ? '#'.repeat(p.alter) : 'b'.repeat(-p.alter);
  return `${p.step.toLowerCase()}${acc}/${p.octave}`;
}

/**
 * The tune on one stave, a few bars at a time, moving on a bar at a time: the bar being played
 * first, the next ones after it to read ahead. The child's notes are gold, and turn green (sure),
 * amber (a wobble) or red (a stumble or splash) once played. A line shows where the music is.
 */
export class ScoreStrip {
  private first = -1;
  /** For each bar shown: the x of each note's start beat, and the bar's end, in page pixels within the host. */
  private anchors = new Map<number, Array<[number, number]>>();
  private readonly cursor: HTMLDivElement;
  private readonly sheet: HTMLDivElement;
  private tune: Tune | null = null;
  private results = new Map<TuneNote, StepResult>();
  maxHeight: number | null = null;

  constructor(private readonly host: HTMLElement) {
    host.style.position = 'relative';
    this.sheet = document.createElement('div');
    this.cursor = document.createElement('div');
    this.cursor.className = 'cursor';
    host.replaceChildren(this.sheet, this.cursor);
  }

  start(tune: Tune): void {
    this.tune = tune;
    this.results.clear();
    this.first = -1;
    this.show(0);
  }

  /** Bars on screen: three on a wide screen, two on a narrow one. */
  private get count(): number {
    return (this.host.clientWidth || 600) >= 760 ? 3 : 2;
  }

  mark(note: TuneNote, result: StepResult): void {
    this.results.set(note, result);
    this.draw();
  }

  /** Put the line at a bar and beat (fractional), moving the music on when a new bar starts. */
  at(bar: number, beat: number): void {
    if (bar !== this.first) this.show(bar);
    const xs = this.anchors.get(bar);
    if (!xs) {
      this.cursor.hidden = true;
      return;
    }
    let x = xs[0]![1];
    for (let i = 0; i < xs.length - 1; i++) {
      const [b0, x0] = xs[i]!;
      const [b1, x1] = xs[i + 1]!;
      if (beat >= b0 && beat <= b1) x = x0 + ((x1 - x0) * (beat - b0)) / Math.max(0.001, b1 - b0);
      else if (beat > b1) x = x1;
    }
    this.cursor.hidden = false;
    this.cursor.style.transform = `translateX(${x.toFixed(1)}px)`;
  }

  private show(bar: number) {
    this.first = bar;
    this.draw();
  }

  /** Redraw the bars from `first`, sized like the drills' stave. */
  draw(): void {
    const tune = this.tune;
    if (!tune) return;
    const bars = Math.max(...tune.notes.map((n) => n.bar)) + 1;
    const shown = Array.from({ length: this.count }, (_, i) => this.first + i).filter((b) => b < bars);
    this.sheet.innerHTML = '';
    this.anchors.clear();
    const clef = tune.notes[0]!.note.clef;
    const width = Math.max(320, this.host.clientWidth || 600);
    const roomHeight = Math.max(100, this.maxHeight ?? (globalThis.innerHeight || 800) - 420);
    const scale = Math.max(0.6, Math.min(2, width / 340, roomHeight / 130));
    const renderer = new Renderer(this.sheet, Renderer.Backends.SVG);
    renderer.resize(width, 130 * scale);
    const ctx = renderer.getContext();
    ctx.scale(scale, scale);
    const w = width / scale - 20;
    const firstExtra = 70;
    const barW = (w - firstExtra) / this.count;
    let x = 10;
    shown.forEach((b, i) => {
      const stave = new Stave(x, 10, barW + (i === 0 ? firstExtra : 0));
      if (i === 0) {
        stave.addClef(clef);
        if (b === 0) stave.addTimeSignature('4/4');
      }
      if (b === bars - 1) stave.setEndBarType(3); // END
      stave.setContext(ctx).draw();
      const notes = tune.notes.filter((n) => n.bar === b);
      const vex = notes.map((n) => {
        const sn = new StaveNote({ keys: [vexKey(n)], duration: DURATION[n.length] ?? 'q', clef, autoStem: true });
        if (n.note.pitch.alter !== 0) sn.addModifier(new Accidental(n.note.pitch.alter > 0 ? '#' : 'b'), 0);
        const result = this.results.get(n);
        const colour = result ? RESULT[result] : n.child ? GOLD : INK;
        sn.setStyle({ fillStyle: colour, strokeStyle: colour });
        return sn;
      });
      const voice = new Voice({ numBeats: 4, beatValue: 4 });
      voice.addTickables(vex);
      new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX() - 14);
      voice.draw(ctx, stave);
      // Where each beat sits, for the line: each note's head, and the bar's end.
      const xs: Array<[number, number]> = notes.map((n, k) => [n.beat, (vex[k]!.getAbsoluteX() + 6) * scale]);
      xs.push([4, (stave.getX() + stave.getWidth() - 6) * scale]);
      this.anchors.set(b, xs);
      // The child's notes get a soft gold glow behind them, so they're easy to spot.
      notes.forEach((n, k) => {
        if (!n.child || this.results.has(n)) return;
        const head = vex[k]!.getBoundingBox();
        if (!head) return;
        ctx.save();
        ctx.setFillStyle('rgba(240,180,0,0.22)');
        ctx.fillRect(head.getX() - 5, 6, head.getW() + 10, 108);
        ctx.restore();
      });
      x += barW + (i === 0 ? firstExtra : 0);
    });
  }
}
