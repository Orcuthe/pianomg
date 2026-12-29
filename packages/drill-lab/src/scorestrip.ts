import { Accidental, Beam, Dot, Formatter, Renderer, Stave, StaveNote, Voice } from 'vexflow/bravura';
import type { StepResult, TapResult, Tune, TuneNote } from '@pianomg/keyquest-core';

const INK = '#16161d';
const GOLD = '#c08a00';
type Result = StepResult | TapResult;
const RESULT: Record<Result, string> = { sure: '#1d7a46', wobble: '#d48a00', stumble: '#d0312d', splash: '#d0312d', missed: '#8a94a0' };
const DURATION: Record<number, string> = { 0.5: '8', 1: 'q', 1.5: 'qd', 2: 'h', 3: 'hd', 4: 'w' };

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
  /** The dark beyond the lantern's reach (the Mine Rails): the music past it can't be read yet. */
  private readonly fog: HTMLDivElement;
  private reachBeats: number | null = null;
  private plain = false;
  private tune: Tune | null = null;
  private results = new Map<TuneNote, Result>();
  /** A rhythm to play (the Golem Yard): one line, no clef, quavers beamed. */
  private rhythm = false;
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
    this.fog = document.createElement('div');
    this.fog.className = 'fog';
    this.fog.hidden = true;
    host.replaceChildren(this.sheet, this.fog, this.cursor);
  }

  /** Where the child played, in sheet pixels, so they can see each key against its note. */
  private taps: Array<{ x: number; tone: string }> = [];
  /** The sheet x under the line now. */
  private nowX = 0;

  start(tune: Tune, options: { rhythm?: boolean; reach?: number | null } = {}): void {
    this.tune = tune;
    // Every note the pupil's (the Mine Rails): plain ink, no gold, as music is read at sight.
    this.plain = tune.notes.every((n) => n.child || n.rest);
    this.rhythm = !!options.rhythm;
    this.reachBeats = options.reach ?? null;
    this.fog.hidden = this.reachBeats === null;
    this.results.clear();
    this.taps = [];
    this.draw();
    this.at(0, 0);
  }

  mark(note: TuneNote, result: Result): void {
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

  /** The sheet x of the music at this bar and beat (fractional), or null past the end. */
  private xAt(bar: number, beat: number): number | null {
    const xs = this.anchors.get(bar);
    if (!xs) return null;
    let x = xs[0]![1];
    for (let i = 0; i < xs.length - 1; i++) {
      const [b0, x0] = xs[i]!;
      const [b1, x1] = xs[i + 1]!;
      if (beat >= b0 && beat <= b1) x = x0 + ((x1 - x0) * (beat - b0)) / Math.max(0.001, b1 - b0);
      else if (beat > b1) x = x1;
    }
    return x;
  }

  /** Scroll so the music at this bar and beat (fractional) sits under the line. */
  at(bar: number, beat: number): void {
    const x = this.xAt(bar, beat);
    if (x === null) return;
    this.nowX = x;
    const view = this.host.clientWidth || 600;
    const line = view * ScoreStrip.LINE;
    this.cursor.style.transform = `translateX(${line.toFixed(1)}px)`;
    this.sheet.style.transform = `translateX(${(line - x).toFixed(1)}px)`;
    if (this.reachBeats !== null) {
      // The lantern lights this many beats ahead of the line; past the last bar, nothing is hidden.
      const ahead = bar * 4 + beat + this.reachBeats;
      const far = this.xAt(Math.floor(ahead / 4), ahead - Math.floor(ahead / 4) * 4);
      this.fog.style.transform = `translateX(${(far === null ? view : line + far - x).toFixed(1)}px)`;
    }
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
      const rhythm = this.rhythm;
      const stave = new Stave(x, rhythm ? 50 : 10, barW + (b === 0 ? firstExtra : 0), rhythm ? { numLines: 1 } : {});
      if (b === 0 && !rhythm) stave.addClef(clef).addTimeSignature('4/4');
      if (b === bars - 1) stave.setEndBarType(3); // END
      stave.setContext(ctx).draw();
      const lineY = stave.getYForLine(0);
      // One line has no height for bar lines to show: draw them across it.
      if (rhythm) {
        ctx.save();
        ctx.setLineWidth(b === bars - 1 ? 3 : 1.4);
        ctx.beginPath();
        const end = stave.getX() + stave.getWidth();
        ctx.moveTo(end, lineY - 14);
        ctx.lineTo(end, lineY + 14);
        ctx.stroke();
        ctx.restore();
      }
      const notes = tune.notes.filter((n) => n.bar === b);
      const vex = notes.map((n) => {
        const base = DURATION[n.length] ?? 'q';
        const duration = `${base}${n.rest ? 'r' : ''}`;
        const sn = rhythm
          ? new StaveNote({ keys: ['f/5'], duration, clef: 'treble', stemDirection: 1 })
          : new StaveNote({ keys: [vexKey(n)], duration, clef, autoStem: true });
        if (n.length === 1.5 || n.length === 3) Dot.buildAndAttach([sn], { all: true });
        if (!rhythm && n.note.pitch.alter !== 0) sn.addModifier(new Accidental(n.note.pitch.alter > 0 ? '#' : 'b'), 0);
        const result = this.results.get(n);
        const colour = result ? RESULT[result] : n.child && !this.plain ? GOLD : INK;
        sn.setStyle({ fillStyle: colour, strokeStyle: colour });
        return sn;
      });
      const voice = new Voice({ numBeats: 4, beatValue: 4 });
      voice.addTickables(vex);
      // Quavers beamed in pairs on each beat.
      const beams = rhythm ? Beam.generateBeams(vex.filter((v) => !v.isRest()), { stemDirection: 1 }) : [];
      new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX() - 14);
      voice.draw(ctx, stave);
      for (const beam of beams) beam.setContext(ctx).draw();
      // The child's notes: a soft gold band through them, so they're easy to spot.
      notes.forEach((n, k) => {
        if (!n.child || this.plain || this.results.has(n)) return;
        if (rhythm) {
          const nx = vex[k]!.getAbsoluteX();
          ctx.save();
          ctx.setFillStyle('rgba(240,180,0,0.18)');
          ctx.fillRect(nx - 5, lineY - 48, 22, 60);
          ctx.restore();
          return;
        }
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
