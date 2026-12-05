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
 * The tune on one stave, on paper, scrolling smoothly past a fixed line: the music moves, the
 * line stays a third of the way in, so the child reads what's coming. The child's notes are gold,
 * and turn green (sure), amber (a wobble) or red (a stumble or splash) once played.
 */
export class ScoreStrip {
  /** For each bar: the x of each note's start beat, and the bar's end, in sheet pixels. */
  private anchors = new Map<number, Array<[number, number]>>();
  private readonly cursor: HTMLDivElement;
  private readonly sheet: HTMLDivElement;
  private tune: Tune | null = null;
  private results = new Map<TuneNote, StepResult>();
  maxHeight: number | null = null;
  /** Where the line sits across the view. */
  private static readonly LINE = 0.3;

  constructor(private readonly host: HTMLElement) {
    host.style.position = 'relative';
    host.style.overflow = 'hidden';
    this.sheet = document.createElement('div');
    this.sheet.className = 'sheet';
    this.cursor = document.createElement('div');
    this.cursor.className = 'cursor';
    host.replaceChildren(this.sheet, this.cursor);
  }

  /** Where the child played, in sheet pixels, so they can see each key against its note. */
  private taps: Array<{ x: number; tone: string }> = [];
  /** The sheet x under the line now. */
  private nowX = 0;

  start(tune: Tune): void {
    this.tune = tune;
    this.results.clear();
    this.taps = [];
    this.draw();
    this.at(0, 0);
  }

  mark(note: TuneNote, result: StepResult): void {
    this.results.set(note, result);
    this.draw();
  }

  /**
   * A key played now: a mark at the line, left on the music as it scrolls by, so a mark before its
   * gold note shows the key came early, after it late.
   */
  tap(tone: 'right' | 'wrong'): void {
    const t = { x: this.nowX, tone };
    this.taps.push(t);
    this.sheet.append(this.tapMark(t));
  }
  private tapMark(t: { x: number; tone: string }): HTMLElement {
    const m = document.createElement('div');
    m.className = `tap ${t.tone}`;
    m.style.left = `${t.x.toFixed(1)}px`;
    return m;
  }

  /** Scroll so the music at this bar and beat (fractional) sits under the line. */
  at(bar: number, beat: number): void {
    const xs = this.anchors.get(bar);
    if (!xs) return;
    let x = xs[0]![1];
    for (let i = 0; i < xs.length - 1; i++) {
      const [b0, x0] = xs[i]!;
      const [b1, x1] = xs[i + 1]!;
      if (beat >= b0 && beat <= b1) x = x0 + ((x1 - x0) * (beat - b0)) / Math.max(0.001, b1 - b0);
      else if (beat > b1) x = x1;
    }
    this.nowX = x;
    const view = this.host.clientWidth || 600;
    const line = view * ScoreStrip.LINE;
    this.cursor.style.transform = `translateX(${line.toFixed(1)}px)`;
    this.sheet.style.transform = `translateX(${(line - x).toFixed(1)}px)`;
  }

  /** Draw the whole tune, once a note's been judged too: a long strip, three bars to a view. */
  draw(): void {
    const tune = this.tune;
    if (!tune) return;
    const bars = Math.max(...tune.notes.map((n) => n.bar)) + 1;
    this.sheet.innerHTML = '';
    this.anchors.clear();
    const clef = tune.notes[0]!.note.clef;
    const view = Math.max(320, this.host.clientWidth || 600);
    const perView = view >= 760 ? 3 : 2;
    const roomHeight = Math.max(100, this.maxHeight ?? (globalThis.innerHeight || 800) - 420);
    const scale = Math.max(0.6, Math.min(2, view / 340, roomHeight / 130));
    const barW = (view / scale - 30) / perView;
    const firstExtra = 70;
    const width = (10 + firstExtra + barW * bars + 10) * scale + view;
    const renderer = new Renderer(this.sheet, Renderer.Backends.SVG);
    renderer.resize(width, 130 * scale);
    const ctx = renderer.getContext();
    ctx.scale(scale, scale);
    let x = 10;
    for (let b = 0; b < bars; b++) {
      const stave = new Stave(x, 10, barW + (b === 0 ? firstExtra : 0));
      if (b === 0) stave.addClef(clef).addTimeSignature('4/4');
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
      // The child's notes: a soft gold band through them, so they're easy to spot.
      notes.forEach((n, k) => {
        if (!n.child || this.results.has(n)) return;
        const nx = vex[k]!.getAbsoluteX();
        ctx.save();
        ctx.setFillStyle('rgba(240,180,0,0.18)');
        ctx.fillRect(nx - 5, 16, 22, 96);
        ctx.restore();
      });
      const xs: Array<[number, number]> = notes.map((n, k) => [n.beat, (vex[k]!.getAbsoluteX() + 6) * scale]);
      xs.push([4, (stave.getX() + stave.getWidth() - 6) * scale]);
      this.anchors.set(b, xs);
      x += barW + (b === 0 ? firstExtra : 0);
    }
    for (const t of this.taps) this.sheet.append(this.tapMark(t));
  }
}
