import { extractMxl, loadScore, type Hand, type Score } from '@pianomg/score-model';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { buildCursorMap, stepIndexAt, type CursorStep } from './cursor-map.js';
import { placeOnStaff, type ClefLike, type SpelledPitch } from './played-mark.js';

export interface ScoreViewColors {
  rightHand: string;
  leftHand: string;
  /** Notes when colour by hand is off, and all other symbols. */
  ink: string;
  /** The moving cursor. */
  cursor: string;
  /** Shading behind looped bars. */
  loop: string;
  /** Note names written under the notes. */
  noteName: string;
  /** A note the learner played that wasn't due, drawn beside the one that was. */
  wrong: string;
  /** Suggested finger numbers, written slanted so they read differently from the score's own. */
  suggested: string;
}

export interface ScoreViewOptions {
  /** Colour notes by hand: right hand and left hand in different colours. Default true. */
  colorByHand?: boolean;
  /** Show finger numbers written in the score. Default true. */
  fingering?: boolean;
  /**
   * Finger numbers to add to notes the score has none for, by note id (the ids of `view.score.notes`), such as the
   * `marked` suggestions from `@pianomg/fingering`. Placed where the score's own numbers go (above the upper staff,
   * below the lower one), drawn slanted in the `suggested` colour. Shown only with `fingering`. Default null.
   */
  suggestedFingering?: ReadonlyMap<string, number> | null;
  /** Write each note's letter name under it, for early readers. Default false. */
  noteNames?: boolean;
  /** Draw the title and composer above the music. Default false, since apps usually show them elsewhere. */
  title?: boolean;
  /** Size of the music; 1 is normal. Default 1. */
  zoom?: number;
  /** Keep the cursor in view by scrolling `scrollContainer` (default: the container itself). Default true. */
  followCursor?: boolean;
  /** The element that scrolls, if it isn't the container. */
  scrollContainer?: HTMLElement;
  colors?: Partial<ScoreViewColors>;
}

export const DEFAULT_SCORE_COLORS: ScoreViewColors = {
  rightHand: '#e0431b',
  leftHand: '#3b48d1',
  ink: '#16161d',
  cursor: 'rgba(242, 84, 45, 0.28)',
  loop: 'rgba(255, 214, 10, 0.22)',
  noteName: '#5d5d6b',
  wrong: '#c2187a',
  suggested: '#6b6b7b',
};

/** A played note to show beside the cursor. */
export interface PlayedMark {
  /** The note played, spelled as it should be read. */
  pitch: SpelledPitch;
  /** MIDI number of the note that was due; the mark goes on its staff. Default: the nearest note under the cursor. */
  near?: number;
}

/** Thrown when a file can't be shown as sheet music, such as a MIDI file. */
export class ScoreViewError extends Error {
  override name = 'ScoreViewError';
}

/** The part of a `PracticePlayer` the view needs, so this package doesn't depend on it. */
export interface PositionSource {
  readonly position: number;
  readonly settings?: { loop: { start: number; end: number } | null };
}

type Listener = (measureIndex: number) => void;

const SVG_NS = 'http://www.w3.org/2000/svg';
const UNIT = 10; // OpenSheetMusicDisplay draws 10 pixels per unit at zoom 1.
const NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/**
 * Real sheet music with a cursor that follows playback, drawn by OpenSheetMusicDisplay.
 * Positions are in quarter-note beats, the same as `@pianomg/score-model` and `@pianomg/practice-player`.
 */
export class ScoreView {
  /** The timeline read from the same file, for playback and other views. */
  readonly score: Score;
  readonly container: HTMLElement;
  readonly osmd: OpenSheetMusicDisplay;
  private options: Required<Omit<ScoreViewOptions, 'colors' | 'scrollContainer'>> & {
    colors: ScoreViewColors;
    scrollContainer: HTMLElement | undefined;
  };
  private map: Array<CursorStep & { step: number }> = [];
  private iterators: unknown[] = [];
  private current = -1;
  private loopBars: [number, number] | null = null;
  /** Draw only these bars (0-based, inclusive), as for a loop; null draws them all. */
  private onlyBars: [number, number] | null = null;
  private overlay: SVGGElement | undefined;
  private loopLayer: SVGGElement | undefined;
  private markLayer: SVGGElement | undefined;
  /** Finger numbers this view added to the sheet, to take away before the next drawing. */
  private added: Array<{ list: TechnicalInstructionLike[]; item: TechnicalInstructionLike }> = [];
  private played: PlayedMark | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly onClick = (event: MouseEvent) => this.handleClick(event);
  private resizeObserver: ResizeObserver | undefined;
  private lastWidth = 0;

  private constructor(container: HTMLElement, score: Score, osmd: OpenSheetMusicDisplay, options: ScoreViewOptions) {
    this.container = container;
    this.score = score;
    this.osmd = osmd;
    this.options = {
      colorByHand: options.colorByHand ?? true,
      fingering: options.fingering ?? true,
      suggestedFingering: options.suggestedFingering ?? null,
      noteNames: options.noteNames ?? false,
      title: options.title ?? false,
      zoom: options.zoom ?? 1,
      followCursor: options.followCursor ?? true,
      scrollContainer: options.scrollContainer,
      colors: { ...DEFAULT_SCORE_COLORS, ...options.colors },
    };
  }

  /**
   * Read a .musicxml, .xml or .mxl file and draw it into `container`.
   * MIDI files have no notation to show, so they are refused with a `ScoreViewError`.
   */
  static async create(
    container: HTMLElement,
    input: Uint8Array | ArrayBuffer | string,
    options: ScoreViewOptions = {},
  ): Promise<ScoreView> {
    const xml = toMusicXml(input);
    const score = loadScore(xml);
    const osmd = new OpenSheetMusicDisplay(container, {
      autoResize: false,
      backend: 'svg',
      drawingParameters: 'compacttight',
      drawTitle: options.title ?? false,
      drawSubtitle: false,
      drawComposer: options.title ?? false,
      drawLyricist: false,
      drawCredits: false,
      drawPartNames: false,
      drawPartAbbreviations: false,
      drawMetronomeMarks: true,
      drawMeasureNumbers: true,
      useXMLMeasureNumbers: true,
      followCursor: false,
      coloringEnabled: true,
      colorStemsLikeNoteheads: true,
      pageBackgroundColor: 'transparent',
    });
    await osmd.load(xml);
    const view = new ScoreView(container, score, osmd, options);
    view.draw();
    container.addEventListener('click', view.onClick);
    if (typeof ResizeObserver !== 'undefined') {
      view.lastWidth = container.clientWidth;
      view.resizeObserver = new ResizeObserver(() => {
        const width = container.clientWidth;
        if (Math.abs(width - view.lastWidth) < 8) return;
        view.lastWidth = width;
        view.draw();
      });
      view.resizeObserver.observe(container);
    }
    return view;
  }

  /** Change how the music looks. Redraws the sheet. */
  setOptions(options: ScoreViewOptions): void {
    const colors = { ...this.options.colors, ...options.colors };
    for (const [key, value] of Object.entries(options)) {
      if (value !== undefined && key !== 'colors') (this.options as Record<string, unknown>)[key] = value;
    }
    this.options.colors = colors;
    this.draw();
  }

  get currentOptions(): Readonly<ScoreViewOptions> {
    return { ...this.options, colors: { ...this.options.colors } };
  }

  /** Move the cursor to the note playing at `beat`. Cheap to call every frame: it only moves when the note changes. */
  moveTo(beat: number): void {
    if (this.map.length === 0) return;
    const index = stepIndexAt(this.map, beat);
    if (index === this.current) return;
    const bar = this.map[index]?.measureIndex;
    if (this.onlyBars && bar !== undefined && (bar < this.onlyBars[0] || bar > this.onlyBars[1])) return;
    this.current = index;
    if (this.played) this.markPlayed(null);
    const cursor = this.osmd.cursor;
    const iterator = this.iterators[index] as { clone(): unknown } | undefined;
    if (!cursor || !iterator) return;
    (cursor as unknown as { iterator: unknown }).iterator = iterator.clone();
    cursor.update();
    if (this.options.followCursor) this.scrollToCursor();
  }

  /**
   * Show a note the learner played, in the `wrong` colour (pink), just after the note under the cursor and on its staff,
   * with any ledger lines and sharp or flat it needs, so they can see where it is written.
   * Pass null to clear. The mark also clears when the cursor moves on.
   */
  markPlayed(mark: PlayedMark | null): void {
    this.played = mark;
    this.drawPlayed();
  }

  /** The bar the cursor is in, 0-based. */
  get measureIndex(): number {
    return this.map[Math.max(0, this.current)]?.measureIndex ?? 0;
  }

  /** Shade bars `from` to `to` (0-based, inclusive), as for an A–B loop. Pass null to clear. */
  setLoopBars(range: [number, number] | null): void {
    const same =
      range === this.loopBars ||
      (range && this.loopBars && range[0] === this.loopBars[0] && range[1] === this.loopBars[1]);
    if (same) return;
    this.loopBars = range ? [Math.min(...range), Math.max(...range)] : null;
    this.drawLoop();
  }

  /** Set the shaded bars from a loop in beats, such as `player.loop`. */
  setLoop(loop: { start: number; end: number } | null): void {
    if (!loop) return this.setLoopBars(null);
    const measures = this.score.measures;
    const first = measures.findIndex((m) => m.start + m.duration > loop.start + 1e-6);
    let last = first;
    while (last + 1 < measures.length && measures[last + 1]!.start < loop.end - 1e-6) last++;
    this.setLoopBars(first < 0 ? null : [first, last]);
  }

  /**
   * Draw only bars `from` to `to` (0-based, inclusive), such as a loop being practised, so nothing beyond it
   * suggests the music carries on. Pass null to draw the whole piece again. Redraws the sheet when it changes.
   */
  showOnlyBars(range: [number, number] | null): void {
    const next: [number, number] | null = range ? [Math.min(...range), Math.max(...range)] : null;
    const same = next === this.onlyBars || (next && this.onlyBars && next[0] === this.onlyBars[0] && next[1] === this.onlyBars[1]);
    if (same) return;
    this.onlyBars = next;
    this.draw();
  }

  /** The bars drawn: all of them, or those given to `showOnlyBars`. */
  get drawnBars(): [number, number] | null {
    return this.onlyBars ? [...this.onlyBars] : null;
  }

  /** Listen for taps on a bar. The listener gets the 0-based bar index. Returns an unsubscribe function. */
  onBarClick(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Move the cursor and loop shading every animation frame from a player. Returns a function that stops it. */
  follow(source: PositionSource): () => void {
    let handle = 0;
    let running = true;
    const frame = () => {
      if (!running) return;
      this.moveTo(source.position);
      if (source.settings) this.setLoop(source.settings.loop);
      handle = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      running = false;
      cancelAnimationFrame(handle);
    };
  }

  dispose(): void {
    this.container.removeEventListener('click', this.onClick);
    this.resizeObserver?.disconnect();
    this.listeners.clear();
    this.osmd.clear();
  }

  // ---- drawing -------------------------------------------------------------

  private draw(): void {
    const o = this.options;
    const rules = this.osmd.EngravingRules as unknown as Record<string, unknown>;
    rules.RenderFingerings = o.fingering;
    rules.RenderTitle = o.title;
    rules.RenderComposer = o.title;
    rules.MinMeasureToDrawIndex = this.onlyBars ? this.onlyBars[0] : 0;
    rules.MaxMeasureToDrawIndex = this.onlyBars ? this.onlyBars[1] : Number.MAX_VALUE;
    this.osmd.setOptions({ defaultColorMusic: o.colors.ink, defaultColorLabel: o.colors.ink, defaultColorTitle: o.colors.ink });
    this.colourNotes();
    this.addSuggestedFingers();
    this.osmd.Zoom = o.zoom;
    this.osmd.render();
    this.buildCursor();
    this.overlay = undefined;
    this.loopLayer = undefined;
    this.markLayer = undefined;
    this.drawLoop();
    this.styleSuggestedFingers();
    this.drawNoteNames();
    this.drawPlayed();
  }

  /**
   * Put suggested finger numbers into the sheet as ordinary fingerings, so OpenSheetMusicDisplay places them
   * where the score's own go and makes room for them. A marker font lets `styleSuggestedFingers` find them after drawing.
   */
  private addSuggestedFingers(): void {
    for (const { list, item } of this.added) {
      const at = list.indexOf(item);
      if (at >= 0) list.splice(at, 1);
    }
    this.added = [];
    const suggested = this.options.fingering ? this.options.suggestedFingering : null;
    if (!suggested || suggested.size === 0) return;
    // Drawn staves count every staff of every part from the top.
    const firstStaff = new Map<string, number>();
    let staves = 0;
    for (const part of this.score.parts) {
      firstStaff.set(part.id, staves);
      staves += Math.max(1, part.staves);
    }
    const wanted = new Map<string, number>();
    for (const n of this.score.notes) {
      const finger = suggested.get(n.id);
      if (finger === undefined || n.fingering.length) continue;
      wanted.set(`${(firstStaff.get(n.partId) ?? 0) + n.staff - 1}|${n.start.toFixed(3)}|${n.pitch.midi}`, finger);
    }
    if (wanted.size === 0) return;
    const measures = this.score.measures;
    forEachSourceNote(this.osmd, (note, staffIndex, measureIndex, entry) => {
      const measure = measures[measureIndex];
      if (!measure || note.isRest() || !entry.Timestamp || entry.IsGrace || !entry.TechnicalInstructions) return;
      const beat = measure.start + entry.Timestamp.RealValue * 4;
      const finger = wanted.get(`${staffIndex}|${beat.toFixed(3)}|${(note.halfTone ?? 0) + 12}`);
      if (finger === undefined) return;
      const item: TechnicalInstructionLike = { type: 0, value: String(finger), placement: 4, sourceNote: note, fontFamily: SUGGESTED_FONT };
      entry.TechnicalInstructions.push(item);
      this.added.push({ list: entry.TechnicalInstructions, item });
    });
  }

  /** Suggested finger numbers are drawn slanted, in their own colour. */
  private styleSuggestedFingers(): void {
    if (this.added.length === 0) return;
    for (const text of this.container.querySelectorAll<SVGTextElement>('text')) {
      if (!(text.getAttribute('font-family') ?? '').includes(SUGGESTED_MARK)) continue;
      text.setAttribute('fill', this.options.colors.suggested);
      text.setAttribute('font-style', 'italic');
      text.classList.add('pianomg-suggested-finger');
    }
  }

  private colourNotes(): void {
    const { colorByHand, colors } = this.options;
    forEachSourceNote(this.osmd, (note, staffIndex) => {
      const colour = colorByHand ? (staffIndex === 0 ? colors.rightHand : colors.leftHand) : colors.ink;
      if (note.isRest()) return;
      note.NoteheadColor = colour;
      if (note.ParentVoiceEntry) note.ParentVoiceEntry.StemColor = colour;
    });
  }

  private buildCursor(): void {
    const osmd = this.osmd;
    osmd.enableOrDisableCursors(true);
    const cursor = osmd.cursor;
    if (!cursor) return;
    cursor.CursorOptions = { ...cursor.CursorOptions, color: this.options.colors.cursor, alpha: 1 };
    cursor.reset();
    const steps: CursorStep[] = [];
    const iterators: unknown[] = [];
    const measures = this.score.measures;
    let guard = 0;
    while (!cursor.Iterator.EndReached && guard++ < 100000) {
      const it = cursor.Iterator;
      const source = it.CurrentMeasure;
      const measureIndex = Math.min(it.CurrentMeasureIndex, measures.length - 1);
      const within = (it.CurrentSourceTimestamp.RealValue - source.AbsoluteTimestamp.RealValue) * 4;
      const start = measures[measureIndex]?.start ?? source.AbsoluteTimestamp.RealValue * 4;
      steps.push({ beat: start + within, measureIndex });
      iterators.push(it.clone());
      cursor.next();
    }
    const map = buildCursorMap(steps);
    this.map = map;
    this.iterators = map.map((m) => iterators[m.step]);
    this.current = -1;
    cursor.reset();
    cursor.show();
    this.moveTo(this.onlyBars ? (this.score.measures[this.onlyBars[0]]?.start ?? 0) : 0);
  }

  /** The SVG of the (single, endless) page, and a layer of ours on top of it. */
  private svg(): SVGSVGElement | null {
    return this.container.querySelector('svg');
  }

  private layer(behind: boolean): SVGGElement | undefined {
    const svg = this.svg();
    if (!svg) return undefined;
    const g = svg.ownerDocument.createElementNS(SVG_NS, 'g') as SVGGElement;
    g.setAttribute('class', behind ? 'pianomg-loop' : 'pianomg-overlay');
    g.setAttribute('pointer-events', 'none');
    if (behind) svg.insertBefore(g, svg.firstChild);
    else svg.appendChild(g);
    return g;
  }

  private drawLoop(): void {
    if (!this.loopLayer || !this.loopLayer.isConnected) this.loopLayer = this.layer(true);
    const g = this.loopLayer;
    if (!g) return;
    g.replaceChildren();
    if (!this.loopBars) return;
    const [from, to] = this.loopBars;
    const scale = UNIT * this.osmd.Zoom;
    for (const box of this.measureBoxes()) {
      if (box.measureIndex < from || box.measureIndex > to) continue;
      const rect = g.ownerDocument.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', String(box.x * scale));
      rect.setAttribute('y', String(box.y * scale));
      rect.setAttribute('width', String(box.width * scale));
      rect.setAttribute('height', String(box.height * scale));
      rect.setAttribute('rx', String(0.6 * scale));
      rect.setAttribute('fill', this.options.colors.loop);
      g.appendChild(rect);
    }
  }

  private drawPlayed(): void {
    if (!this.markLayer || !this.markLayer.isConnected) {
      if (!this.played) return;
      this.markLayer = this.layer(false);
    }
    const g = this.markLayer;
    if (!g) return;
    g.replaceChildren();
    const mark = this.played;
    if (!mark) return;
    const under = this.notesUnderCursor();
    if (under.length === 0) return;
    // The staff of the note that was due (or the nearest), placed just after it.
    const target = mark.near ?? midiOf(mark.pitch);
    const ref = under.reduce((best, n) => (Math.abs(n.midi - target) < Math.abs(best.midi - target) ? n : best));
    const { y, ledgers } = placeOnStaff(mark.pitch, ref.clef);
    const scale = UNIT * this.osmd.Zoom;
    const x = ref.right + 2.4 + (mark.pitch.alter !== 0 ? 1.2 : 0);
    const doc = g.ownerDocument;
    const colour = this.options.colors.wrong;
    for (const l of ledgers) {
      const line = doc.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String((x - 1) * scale));
      line.setAttribute('x2', String((x + 1) * scale));
      line.setAttribute('y1', String((ref.staffTop + l) * scale));
      line.setAttribute('y2', String((ref.staffTop + l) * scale));
      line.setAttribute('stroke', colour);
      line.setAttribute('stroke-width', String(Math.max(1, 0.13 * scale)));
      g.appendChild(line);
    }
    const head = doc.createElementNS(SVG_NS, 'ellipse');
    const cx = x * scale;
    const cy = (ref.staffTop + y) * scale;
    head.setAttribute('cx', String(cx));
    head.setAttribute('cy', String(cy));
    head.setAttribute('rx', String(0.66 * scale));
    head.setAttribute('ry', String(0.46 * scale));
    head.setAttribute('transform', `rotate(-20 ${cx} ${cy})`);
    head.setAttribute('fill', colour);
    g.appendChild(head);
    if (mark.pitch.alter !== 0) {
      const sign = doc.createElementNS(SVG_NS, 'text');
      sign.setAttribute('x', String((x - 1.05) * scale));
      sign.setAttribute('y', String(cy + 0.55 * scale));
      sign.setAttribute('text-anchor', 'end');
      sign.setAttribute('font-size', String(2 * scale));
      sign.setAttribute('font-family', 'system-ui, sans-serif');
      sign.setAttribute('fill', colour);
      sign.textContent = mark.pitch.alter > 0 ? '♯'.repeat(mark.pitch.alter) : '♭'.repeat(-mark.pitch.alter);
      g.appendChild(sign);
    }
  }

  /** Notes under the cursor, with where they are drawn and the clef of their staff (OpenSheetMusicDisplay units). */
  private notesUnderCursor(): Array<{ midi: number; right: number; staffTop: number; clef: ClefLike }> {
    const cursor = this.osmd.cursor as unknown as { GNotesUnderCursor?: () => CursorNoteLike[] } | undefined;
    let notes: CursorNoteLike[] = [];
    try {
      notes = cursor?.GNotesUnderCursor?.() ?? [];
    } catch {
      return [];
    }
    const result: Array<{ midi: number; right: number; staffTop: number; clef: ClefLike }> = [];
    for (const note of notes) {
      const measure = note.parentVoiceEntry?.parentStaffEntry?.parentMeasure;
      const box = note.PositionAndShape;
      if (!measure?.PositionAndShape || !box || note.sourceNote.isRest()) continue;
      const clef = measure.InitiallyActiveClef;
      result.push({
        midi: (note.sourceNote.halfTone ?? 48) + 12,
        right: box.AbsolutePosition.x + box.BorderRight,
        staffTop: measure.PositionAndShape.AbsolutePosition.y,
        clef: { type: clef?.ClefType ?? 0, line: clef?.Line ?? 0, octaveOffset: clef?.OctaveOffset ?? 0 },
      });
    }
    return result;
  }

  private drawNoteNames(): void {
    if (!this.options.noteNames) return;
    if (!this.overlay || !this.overlay.isConnected) this.overlay = this.layer(false);
    const g = this.overlay;
    if (!g) return;
    g.replaceChildren();
    const scale = UNIT * this.osmd.Zoom;
    const size = Math.max(9, Math.round(1.1 * scale));
    const line = size / scale; // one line of text, in units
    // Group notes that share a staff and a position (chords), highest first, so their names stack.
    const groups = new Map<string, Array<{ x: number; staffBottom: number; midi: number; letter: string; staffIndex: number }>>();
    for (const { note, x, staffBottom, staffIndex } of this.graphicalNotes()) {
      const pitch = note.sourceNote.Pitch;
      if (!pitch || note.sourceNote.isRest()) continue;
      const letter = NAMES[fundamentalIndex(pitch.FundamentalNote ?? 0)] ?? '';
      const key = `${staffBottom.toFixed(2)}:${x.toFixed(1)}`;
      const group = groups.get(key) ?? [];
      group.push({ x, staffBottom, midi: note.sourceNote.halfTone ?? 0, letter, staffIndex });
      groups.set(key, group);
    }
    let lowest = 0;
    for (const group of groups.values()) {
      group.sort((a, b) => b.midi - a.midi);
      const unique = group.filter((n, i) => group.findIndex((m) => m.letter === n.letter) === i);
      // Below the staff, clear of low ledger notes; lower staves also clear their finger numbers.
      const below = unique[0]!.staffIndex > 0 && this.options.fingering ? 4.6 : 2.8;
      unique.forEach((n, i) => {
        const text = g.ownerDocument.createElementNS(SVG_NS, 'text');
        text.setAttribute('x', String(n.x * scale));
        text.setAttribute('y', String((n.staffBottom + below + i * line) * scale));
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('font-size', String(size));
        text.setAttribute('font-family', 'system-ui, sans-serif');
        text.setAttribute('font-weight', '600');
        text.setAttribute('fill', this.options.colors.noteName);
        text.textContent = n.letter;
        g.appendChild(text);
        lowest = Math.max(lowest, (n.staffBottom + below + i * line) * scale + size * 0.4);
      });
    }
    this.growTo(lowest);
  }

  /** Make the page tall enough for what we drew below the last staff. */
  private growTo(height: number): void {
    const svg = this.svg();
    if (!svg) return;
    const current = Number(svg.getAttribute('height')) || 0;
    if (height <= current) return;
    const width = svg.getAttribute('width') ?? '0';
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  }

  /** Every drawn bar on every staff, in OpenSheetMusicDisplay units. */
  private measureBoxes(): Array<{ measureIndex: number; x: number; y: number; width: number; height: number }> {
    const boxes: Array<{ measureIndex: number; x: number; y: number; width: number; height: number }> = [];
    const list = (this.osmd.GraphicSheet?.MeasureList ?? []) as unknown as GraphicalMeasureLike[][];
    list.forEach((staves, measureIndex) => {
      const drawn = staves.filter((m): m is GraphicalMeasureLike => !!m?.PositionAndShape);
      if (drawn.length === 0) return;
      const first = drawn[0]!.PositionAndShape;
      const last = drawn[drawn.length - 1]!.PositionAndShape;
      // A measure's position is the top line of its staff; a staff is 4 units tall.
      const top = first.AbsolutePosition.y - 1.5;
      const bottom = last.AbsolutePosition.y + 4 + 1.5;
      boxes.push({
        // When only some bars are drawn, the list can start part-way; the source bar knows its place.
        measureIndex: drawn[0]!.parentSourceMeasure?.measureListIndex ?? measureIndex,
        x: first.AbsolutePosition.x + first.BorderLeft,
        y: top,
        width: first.BorderRight - first.BorderLeft,
        height: bottom - top,
      });
    });
    return boxes;
  }

  private graphicalNotes(): Array<{ note: GraphicalNoteLike; x: number; staffBottom: number; staffIndex: number }> {
    const result: Array<{ note: GraphicalNoteLike; x: number; staffBottom: number; staffIndex: number }> = [];
    const list = (this.osmd.GraphicSheet?.MeasureList ?? []) as unknown as GraphicalMeasureLike[][];
    for (const staves of list) {
      for (const [staffIndex, measure] of staves.entries()) {
        if (!measure?.PositionAndShape) continue;
        const staffBottom = measure.PositionAndShape.AbsolutePosition.y + 4; // a staff is 4 units tall
        for (const entry of measure.staffEntries ?? []) {
          for (const voice of entry.graphicalVoiceEntries ?? []) {
            for (const note of voice.notes ?? []) {
              const box = note.PositionAndShape;
              if (!box) continue;
              result.push({ note, x: box.AbsolutePosition.x + (box.BorderLeft + box.BorderRight) / 2, staffBottom, staffIndex });
            }
          }
        }
      }
    }
    return result;
  }

  private handleClick(event: MouseEvent): void {
    if (this.listeners.size === 0) return;
    const svg = this.svg();
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scale = UNIT * this.osmd.Zoom;
    const x = (event.clientX - rect.left) / scale;
    const y = (event.clientY - rect.top) / scale;
    const hit = this.measureBoxes().find((b) => x >= b.x && x <= b.x + b.width && y >= b.y - 2 && y <= b.y + b.height + 2);
    if (hit) for (const listener of this.listeners) listener(hit.measureIndex);
  }

  private scrollToCursor(): void {
    const element = this.osmd.cursor?.cursorElement;
    const scroller = this.options.scrollContainer ?? this.container;
    if (!element || scroller.scrollHeight <= scroller.clientHeight) return;
    const box = element.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const margin = Math.min(40, view.height / 6);
    if (box.top < view.top + margin || box.bottom > view.bottom - margin) {
      scroller.scrollTop += box.top - view.top - margin;
    }
  }
}

// ---- helpers ----------------------------------------------------------------

interface BoxLike {
  AbsolutePosition: { x: number; y: number };
  BorderLeft: number;
  BorderRight: number;
  BorderTop: number;
  BorderBottom: number;
}
interface GraphicalNoteLike {
  PositionAndShape: BoxLike;
  sourceNote: SourceNoteLike;
}
interface CursorNoteLike extends GraphicalNoteLike {
  parentVoiceEntry?: { parentStaffEntry?: { parentMeasure?: GraphicalMeasureLike } };
}
interface GraphicalMeasureLike {
  PositionAndShape: BoxLike;
  parentSourceMeasure?: { measureListIndex?: number };
  InitiallyActiveClef?: { ClefType: number; Line: number; OctaveOffset: number };
  staffEntries?: Array<{ graphicalVoiceEntries?: Array<{ notes?: GraphicalNoteLike[] }> }>;
}
interface SourceNoteLike {
  isRest(): boolean;
  Pitch?: { FundamentalNote?: number };
  halfTone?: number;
  NoteheadColor: string;
  ParentVoiceEntry?: { StemColor: string };
}

const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;
function midiOf(p: SpelledPitch): number {
  return (p.octave + 1) * 12 + SEMITONES[p.step] + p.alter;
}

/** OpenSheetMusicDisplay numbers note letters by semitone (C=0, D=2, E=4, F=5, G=7, A=9, B=11). */
function fundamentalIndex(fundamental: number): number {
  return [0, -1, 1, -1, 2, 3, -1, 4, -1, 5, -1, 6][fundamental] ?? 0;
}

interface TechnicalInstructionLike {
  /** 0 is a fingering. */
  type: number;
  value: string;
  /** 4 lets OpenSheetMusicDisplay choose: above the upper staff, below the lower one. */
  placement: number;
  sourceNote: unknown;
  fontFamily: string;
}
interface SourceVoiceEntryLike {
  Notes: SourceNoteLike[];
  Timestamp?: { RealValue: number };
  IsGrace?: boolean;
  TechnicalInstructions?: TechnicalInstructionLike[];
}

/** Marks suggested finger numbers in the drawn SVG; the browser skips the unknown font and uses the next. */
const SUGGESTED_MARK = 'pianomg-suggested';
const SUGGESTED_FONT = `${SUGGESTED_MARK}, Times New Roman, serif`;

function forEachSourceNote(
  osmd: OpenSheetMusicDisplay,
  visit: (note: SourceNoteLike, staffIndex: number, measureIndex: number, entry: SourceVoiceEntryLike) => void,
) {
  const sheet = osmd.Sheet as unknown as {
    SourceMeasures: Array<{
      VerticalSourceStaffEntryContainers: Array<{
        StaffEntries: Array<{ ParentStaff: { idInMusicSheet: number }; VoiceEntries: SourceVoiceEntryLike[] } | undefined>;
      }>;
    }>;
  };
  for (const [measureIndex, measure] of (sheet?.SourceMeasures ?? []).entries()) {
    for (const container of measure.VerticalSourceStaffEntryContainers) {
      for (const entry of container.StaffEntries) {
        if (!entry) continue;
        const staffIndex = entry.ParentStaff.idInMusicSheet;
        for (const voice of entry.VoiceEntries) for (const note of voice.Notes) visit(note, staffIndex, measureIndex, voice);
      }
    }
  }
}

/** Turn file contents into MusicXML text, unzipping .mxl. MIDI is refused. */
export function toMusicXml(input: Uint8Array | ArrayBuffer | string): string {
  if (typeof input === 'string') return input;
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  if (bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64) {
    throw new ScoreViewError('MIDI files have no sheet music to show. Open a MusicXML (.musicxml or .mxl) file instead.');
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return extractMxl(bytes);
  return new TextDecoder().decode(bytes);
}

export type { Hand };
