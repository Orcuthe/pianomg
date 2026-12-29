import { extractMxl, loadScore, type Hand, type Score } from '@pianomg/score-model';
import { MusicSheetCalculator, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

/** The width OpenSheetMusicDisplay gives each 4/4 bar on the scrolling line. */
const LINE_BAR_WIDTH = 16;

/**
 * On the scrolling line every bar is drawn the same width, so a short bar (a 2/4 bar among 4/4 ones) went by twice
 * as fast. Instead, each bar is drawn in proportion to its length (a 2/4 bar half as wide), so the music slides at
 * one steady speed. OpenSheetMusicDisplay has no setting for this, so its step that sets the fixed width is
 * wrapped, only while a scrolling line is being drawn.
 */
let proportionalBars = false;
/**
 * Clef, key or time signs at the start of a bar (by measure index) are passed while the bar before plays, so that bar
 * is drawn narrower by as much: the slide covers the same distance per beat throughout.
 */
let signsAfter = new Map<number, number>();
{
  const calc = MusicSheetCalculator as unknown as { setMeasuresMinStaffEntriesWidth?: (measures: unknown[], width: number) => void };
  const original = calc.setMeasuresMinStaffEntriesWidth;
  if (original) {
    calc.setMeasuresMinStaffEntriesWidth = function (measures: unknown[], width: number) {
      if (proportionalBars && width === LINE_BAR_WIDTH) {
        const first = measures.find(Boolean) as { parentSourceMeasure?: { Duration?: { RealValue?: number }; measureListIndex?: number } } | undefined;
        const wholes = first?.parentSourceMeasure?.Duration?.RealValue;
        const index = first?.parentSourceMeasure?.measureListIndex;
        if (wholes && wholes > 0) {
          const next = index === undefined ? 0 : (signsAfter.get(index + 1) ?? 0);
          width = Math.max(LINE_BAR_WIDTH * wholes * 0.5, LINE_BAR_WIDTH * wholes - next);
        }
      }
      return original.call(this, measures, width);
    };
  }
}
import { buildCursorMap, stepIndexAt, type CursorStep } from './cursor-map.js';
import { placeOnStaff, type ClefLike, type SpelledPitch } from './played-mark.js';
import { layoutMusicXml, loopLayout, repairMusicXml, type LayoutBar } from './layout-xml.js';

export interface ScoreViewColors {
  rightHand: string;
  leftHand: string;
  /** Notes when colour by hand is off, and all other symbols. */
  ink: string;
  /** The place marker: the moving cursor of the `page` layout, and the still block of the `line` layout. */
  cursor: string;
  /** Shading behind looped bars. */
  loop: string;
  /** Note names written under the notes. */
  noteName: string;
  /** A note the learner played that wasn't due, drawn beside the one that was. */
  wrong: string;
  /** Suggested finger numbers, written slanted so they read differently from the score's own. */
  suggested: string;
  /** A note played right and dead on time: gold, the success colour. */
  perfect: string;
  /** A note played right and in time. */
  hit: string;
  /**
   * The right note, a little early or late. The note was accepted, so by default this is the same green as
   * `hit`; the timing is told by the word, in `timing`.
   */
  close: string;
  /** The floating word for a note a little early or late ("A bit early"). */
  timing: string;
  /** A note that was due and not played. */
  missed: string;
  /** A note lit as it sounds (see `ScoreViewOptions.lightNotes`): the glow round it, or its colour. */
  lit: string;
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
  /**
   * `page` (the default): lines of music down the screen, like a printed copy, with a cursor that moves note to note.
   * `line`: the whole piece on one line that slides from right to left under a still place marker (the same
   * translucent block as the page's cursor), each note reaching it as it is due. Bars are drawn the same width, so the music moves at a steady speed.
   */
  layout?: 'page' | 'line';
  /** Where the place marker of the `line` layout sits, as a fraction of the width from the left. Default 0.25. */
  playLine?: number;
  /**
   * Keep the clefs, key signature and time signature in view at the left of the `line` layout, with the music sliding
   * under them. Default false: once the music moves, they slide away with it, as they are drawn only at the start.
   */
  pinClefs?: boolean;
  /** Empty bars before the music in the `line` layout, so it slides in during a count-in of that many bars. Default 1. */
  lineLeadIn?: number;
  /** Keep the cursor in view by scrolling `scrollContainer` (default: the container itself). Default true. */
  followCursor?: boolean;
  /**
   * Light each note as it sounds, from when it is due until it ends, in every hand: `glow` (a glow in the hand's colour,
   * `rightHand` or `leftHand`, round the note, which keeps its own colour) or `colour` (the note drawn in the `lit` colour). The head, stem,
   * flag, dots and sharp or flat light together; a beam or tie lights with the last note it joins; only the head
   * swells as it starts. A note marked as played shows its mark instead. Default `glow`; false for none.
   */
  lightNotes?: 'glow' | 'colour' | false;
  /** The element that scrolls, if it isn't the container. */
  scrollContainer?: HTMLElement;
  colors?: Partial<ScoreViewColors>;
  /** Draw perfect (gold) notes as metallic gold: shaded, with a glint and a soft shadow. Default true. Only with `goldPerfect`. */
  metallicGold?: boolean;
  /**
   * Draw a perfect note gold. Default false: a perfect note is drawn green like any right note, and its gold is the
   * sparkle as it's marked (a glint and a small gold cloud), because gold on the page reads as yellow, a warning.
   */
  goldPerfect?: boolean;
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
  perfect: '#e0a800',
  hit: '#17a34a',
  close: '#17a34a',
  timing: '#e07b00',
  missed: '#d32f2f',
  lit: '#f2542d',
};

/** How a note the learner was due to play went: perfect (right, dead on time), right, close (right but early or late), or missed. */
export type NoteMark = 'perfect' | 'hit' | 'close' | 'missed';

/** How much a marked note swells, and for how long: most for a perfect note, least for an early or late one. */
const SWELL: Record<Exclude<NoteMark, 'missed'>, { scale: number; ms: number }> = {
  perfect: { scale: 1.6, ms: 460 },
  hit: { scale: 1.45, ms: 380 },
  close: { scale: 1.3, ms: 300 },
};

/** Room either side of the furthest-drifting note, inside the marker band (units, at zoom 1: about two noteheads). */
const BAND_MARGIN = 2.5;
/** How much a note swells as it sounds: less than any mark, so it reads as "now", not as a mark on the pupil's playing. */
const SOUNDING_SWELL = { scale: 1.2, ms: 420 };

/** Metallic gold for a perfect note: shaded from deep to pale gold with a bright band, a darker rim, a shadow. */
const GOLD = {
  stops: [
    ['0', '#7a5410'],
    ['0.35', '#c8941c'],
    ['0.5', '#fff1b8'],
    ['0.62', '#d9a627'],
    ['1', '#8a6112'],
  ] as const,
  rim: '#6e4c0e',
  line: '#b8860f',
  shadow: 'rgba(70, 45, 0, 0.55)',
};

/** What `follow` asks for each frame besides the position. */
export interface FollowFrame {
  /** Hands whose notes swell as they sound (the app's notes): the pupil's own notes react when they play them. */
  sounding?: readonly Hand[];
}

/** Options for `showLoop`. */
export interface LoopLayoutOptions {
  /**
   * Empty bars before each round, for the clicks that lead into it, or a list taken round by round (such as
   * `[1, 0]` when only every other round has a bar of clicks before it). Default 0.
   */
  leadIn?: number | readonly number[];
  /**
   * Empty bars before the first round only, in place of `leadIn` there: a count-in once, then the rounds
   * straight after one another (as in Copy me, where the turns follow on without a break).
   */
  leadInFirst?: number;
  /** Rounds written out in the `page` layout. Default 4. The `line` layout writes out enough to keep sliding. */
  copies?: number;
}

/** A bar as drawn: the bar of the score it shows (null for an empty bar) and where it falls on the drawn timeline. */
interface DrawnBar {
  source: number | null;
  start: number;
  duration: number;
}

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
  /** While counting in, beats until the music starts: the `line` layout slides the music in during the count-in. */
  readonly countIn?: { beatsLeft?: number } | null;
  /**
   * How many times the loop has gone round, counting up. Given, a written-out loop moves to its next round when
   * this goes up; otherwise it guesses, taking the music going back as the next round.
   */
  readonly round?: number;
}

type Listener = (measureIndex: number) => void;

const SVG_NS = 'http://www.w3.org/2000/svg';
const UNIT = 10; // OpenSheetMusicDisplay draws 10 pixels per unit at zoom 1.
/** When guessing (no `round` given): how far back, in beats, the music must go to count as the next round. */
const ROUND_BACK = 0.5;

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
  /** The MusicXML as read, and the version last given to OpenSheetMusicDisplay. */
  private readonly xml: string;
  private loaded = '';
  private loadedLine = false;
  /** The bars drawn, in order (bars of the score, or null for an empty bar); null when the score is drawn as written. */
  private bars: LayoutBar[] | null = null;
  /** Each drawn bar, on the drawn timeline (the same as the score's when it is drawn as written). */
  private drawn: DrawnBar[] = [];
  /** A loop written out, and which round of it the music has reached. */
  private written: { from: number; to: number; copies: number; leadIn: number[]; first?: number; key: string } | null = null;
  /** Where each round of a written-out loop starts, as an index into `drawn`. */
  private roundStarts: number[] = [];
  private round = 0;
  private lastBeat = Number.NaN;
  /** The line layout: where each drawn bar starts and ends (units), and how far notes sit from a steady line. */
  private barEnds: number[] = [];
  private barLefts: number[] = [];
  /** Each drawn bar's top and height (units): its line, all staves, for the page layout's band. */
  private barTops: number[] = [];
  /** Where the page layout's drawing sits in the container (px), for its band; found again after each drawing. */
  private svgAt: { x: number; y: number } | null = null;
  private barHeights: number[] = [];
  /** The furthest any drawn note sits from the steady slide's place for it (units, at zoom 1). */
  private drift = 0;
  private offset = 0;
  /** Drawing again once the signs at the starts of bars are known (see `signsAfter`). */
  private redrawingForSigns = false;
  private shift = Number.NaN;
  private playLineElement: HTMLDivElement | undefined;
  private pinElement: HTMLDivElement | undefined;
  private pending: Promise<void> = Promise.resolve();
  /** The bar of the score (as played) the cursor is in. */
  private playedNow = 0;
  /** Noteheads, stems and flags coloured by `markNote`, with the colour each had, to put back. */
  private marked: Array<{ el: Element; fill: string | null; stroke: string | null; filter: string }> = [];
  /** A stem shared by a chord takes its colour once every note of the chord has been marked. */
  private stemMarks = new Map<Element, { notes: number; marks: Map<number, NoteMark> }>();
  /** Elements showing a mark: the light leaves them alone. */
  private markedEls = new Set<Element>();
  /** Elements lit now. */
  private litEls = new Set<Element>();
  /** Each beam's copy, drawn over it so it can be lit (a beam is drawn as loose lines, not a shape of its own). */
  private beamCopies = new Map<unknown, Element | null>();
  private beamLayer: SVGGElement | null = null;
  /** Each drawn note's parts that light, found once per drawing (looking up every frame is slow on older tablets). */
  private partsCache = new Map<DrawnNote['note'], Element[]>();
  /** The drawn ties, by the note each ends on, and (broken at the end of a line) by the note each starts from. */
  private tieIndex: { byLast: Map<unknown, Element[]>; openFrom: Map<unknown, Element[]> } | null = null;
  /** The notes in order of start, for finding those that began sounding since the last frame. */
  private byStart: Score['notes'] = [];
  /** The beat the sounding swells were last brought up to. */
  private soundedTo = Number.NaN;

  private constructor(container: HTMLElement, score: Score, osmd: OpenSheetMusicDisplay, options: ScoreViewOptions, xml: string) {
    this.container = container;
    // Mended where OpenSheetMusicDisplay would leave notes out (see repairMusicXml).
    this.xml = repairMusicXml(xml);
    this.score = score;
    this.osmd = osmd;
    this.byStart = score.notes.filter((n) => !n.grace).sort((a, b) => a.start - b.start);
    this.options = {
      colorByHand: options.colorByHand ?? true,
      fingering: options.fingering ?? true,
      suggestedFingering: options.suggestedFingering ?? null,
      noteNames: options.noteNames ?? false,
      title: options.title ?? false,
      zoom: options.zoom ?? 1,
      layout: options.layout ?? 'page',
      playLine: options.playLine ?? 0.25,
      lineLeadIn: options.lineLeadIn ?? 1,
      metallicGold: options.metallicGold ?? true,
      goldPerfect: options.goldPerfect ?? false,
      pinClefs: options.pinClefs ?? false,
      followCursor: options.followCursor ?? true,
      lightNotes: options.lightNotes ?? 'glow',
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
      // Empty bars in a row stay separate bars, so bar n drawn is bar n (and each has its place on the timeline).
      autoGenerateMultipleRestMeasuresFromRestMeasures: false,
      coloringEnabled: true,
      colorStemsLikeNoteheads: true,
      pageBackgroundColor: 'transparent',
    });
    const view = new ScoreView(container, score, osmd, options, xml);
    await view.relayout();
    container.addEventListener('click', view.onClick);
    if (typeof ResizeObserver !== 'undefined') {
      view.lastWidth = container.clientWidth;
      view.resizeObserver = new ResizeObserver(() => {
        const width = container.clientWidth;
        if (Math.abs(width - view.lastWidth) < 8) return;
        view.lastWidth = width;
        // The line layout is one line whatever the width; only where the play line sits changes.
        if (view.options.layout === 'line') {
          view.shift = Number.NaN;
          view.placePlayLine();
        } else view.draw();
      });
      view.resizeObserver.observe(container);
    }
    return view;
  }

  /** Change how the music looks. Redraws the sheet; changing the layout reloads it, so wait for the promise. */
  setOptions(options: ScoreViewOptions): Promise<void> {
    const colors = { ...this.options.colors, ...options.colors };
    const layout = this.options.layout;
    const lead = this.options.lineLeadIn;
    for (const [key, value] of Object.entries(options)) {
      if (value !== undefined && key !== 'colors') (this.options as Record<string, unknown>)[key] = value;
    }
    this.options.colors = colors;
    if (this.options.layout !== layout || (layout === 'line' && this.options.lineLeadIn !== lead)) return this.relayout();
    this.draw();
    return this.pending;
  }

  get currentOptions(): Readonly<ScoreViewOptions> {
    return { ...this.options, colors: { ...this.options.colors } };
  }

  /**
   * Move the cursor to the note playing at `beat`. Cheap to call every frame: the cursor only moves when the note
   * changes, and the `line` layout slides the music smoothly.
   */
  moveTo(beat: number): void {
    if (this.map.length === 0) return;
    const at = this.toDrawn(beat);
    if (this.options.layout === 'line') this.slideTo(at);
    else this.placePageBand(at);
    const index = stepIndexAt(this.map, at);
    if (index === this.current) return;
    const bar = this.playedAt(beat);
    if (this.onlyBars && !this.bars && (bar < this.onlyBars[0] || bar > this.onlyBars[1])) return;
    this.playedNow = bar;
    this.current = index;
    if (this.played) this.markPlayed(null);
    const cursor = this.osmd.cursor;
    const iterator = this.iterators[index] as { clone(): unknown } | undefined;
    if (!cursor || !iterator) return;
    (cursor as unknown as { iterator: unknown }).iterator = iterator.clone();
    cursor.update();
    // The band shows where you are, in both layouts: the cursor stays, unseen, for knowing which notes are due
    // and for keeping the page scrolled to them.
    this.hideCursorBox();
    if (this.options.layout !== 'line' && this.options.followCursor) this.scrollToCursor();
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

  /**
   * Colour how a due note went: `hit` green; `perfect` green too, with a gold sparkle (a glint and a small gold cloud)
   * and its word in gold (drawn gold with `goldPerfect`); `close` (right, but early or late) green with a smaller swell
   * and its word in the timing colour; `missed` in the `missed` colour. Played notes swell for a moment, so
   * they're seen as they happen: the right note is told by the colour, the timing by the word. `beat` and `midi` are the note's
   * in the score; on a written-out loop the mark goes on the round the cursor is in. The marks stay
   * until `clearNoteMarks()` or the sheet is redrawn. `label` ("Perfect!", "A bit early") is written
   * at a slant just above the note, and drifts up and fades, with a faint copy of the notehead.
   */
  markNote(beat: number, midi: number, mark: NoteMark, label?: string): void {
    const drawn = this.drawnNoteAt(beat, midi);
    if (!drawn) return;
    const { heads } = drawn;
    const colour = this.markColour(mark);
    const word = mark === 'close' ? this.options.colors.timing : mark === 'perfect' ? this.options.colors.perfect : colour;
    if (mark !== 'missed') this.floatUp(heads[0]!, colour, label, word);
    for (const el of heads) {
      this.colour(el, colour);
      if (mark !== 'missed') swell(el, SWELL[mark]);
      if (mark === 'perfect') this.glint(el);
    }
    if (mark === 'perfect') this.goldCloud(heads[0]!);
    this.markStem(drawn, midi, mark);
    this.markTiedOn(drawn, beat, midi, mark);
  }

  /**
   * A note tied on to more of the same note (one sound, written as two or more): each tied note, with its stem,
   * takes the same colour, so the whole sound shows as played.
   */
  private markTiedOn(drawn: DrawnNote, beat: number, midi: number, mark: NoteMark): void {
    type Tied = { NoteTie?: { Notes?: Tied[] }; Length?: { RealValue: number } };
    let source = drawn.note.sourceNote as unknown as Tied;
    let at = beat;
    const colour = this.markColour(mark);
    for (let guard = 0; guard < 16; guard++) {
      const notes = source.NoteTie?.Notes;
      const next = notes?.[notes.indexOf(source) + 1];
      if (!next || !source.Length) return;
      // Quarter-note beats: the note's length is in whole notes.
      at += source.Length.RealValue * 4;
      const tied = this.drawnNoteAt(at, midi, drawn.bar);
      if (!tied) return;
      for (const el of tied.heads) this.colour(el, colour);
      this.markStem(tied, midi, mark);
      drawn = tied;
      source = next;
    }
  }

  /**
   * The stem, flag and dots take the colour of their note. A chord shares one stem, so it waits until every note of the
   * chord is marked, then takes the least good of them: grey if any was missed, green unless all were perfect.
   */
  private markStem(drawn: DrawnNote, midi: number, mark: NoteMark): void {
    let stem: Element | null = null;
    let flag: Element | null = null;
    let dots: Element[] = [];
    try {
      stem = drawn.note.getStemSVG?.() ?? null;
      flag = drawn.note.getFlagSVG?.() ?? null;
      // A note's modifiers: its dots, and any sharp or flat.
      // Each is a group whose shapes have colours of their own: colour the shapes.
      dots = ((drawn.note.getModifierSVGs?.() ?? []).filter(Boolean) as Element[]).flatMap((g) => [g, ...g.querySelectorAll('path, rect, text')]);
    } catch {
      return;
    }
    const key = stem ?? flag ?? dots[0];
    if (!key) return;
    const entry = this.stemMarks.get(key) ?? { notes: drawn.chord, marks: new Map<number, NoteMark>() };
    this.stemMarks.set(key, entry);
    entry.marks.set(midi, mark);
    if (entry.marks.size < entry.notes) return;
    const worst = (['missed', 'close', 'hit', 'perfect'] as const).find((m) => [...entry.marks.values()].includes(m))!;
    for (const el of [stem, flag, ...dots]) if (el) this.colour(el, this.markColour(worst), true);
  }

  /** A mark's colour: a perfect note is green like any right note (its gold is the sparkle), unless `goldPerfect`. */
  private markColour(mark: NoteMark): string {
    const c = this.options.colors;
    return mark === 'perfect' && !this.options.goldPerfect ? c.hit : c[mark];
  }

  /** Colour a drawn element, remembering its colour for `clearNoteMarks`. */
  private colour(el: Element, colour: string, line = false): void {
    const style = (el as unknown as HTMLElement).style;
    // A mark shows instead of the light.
    this.unlightEl(el);
    this.markedEls.add(el);
    if (!this.marked.some((m) => m.el === el)) this.marked.push({ el, fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), filter: style?.filter ?? '' });
    if (colour === this.options.colors.perfect && this.options.metallicGold !== false && line) {
      // A stem, flag or dot: a solid mid gold, as a line can't show the shading.
      el.setAttribute('fill', GOLD.line);
      el.setAttribute('stroke', GOLD.line);
      if (style) style.filter = '';
      return;
    }
    if (colour === this.options.colors.perfect && this.options.metallicGold !== false) {
      // Gold that looks like metal, not yellow: a shaded fill with a bright band across it, a darker rim, and a
      // soft shadow beneath, as if it stands off the page.
      el.setAttribute('fill', `url(#${this.goldGradient()})`);
      el.setAttribute('stroke', GOLD.rim);
      if (style) style.filter = `drop-shadow(0 0.6px 0.5px ${GOLD.shadow})`;
      return;
    }
    el.setAttribute('fill', colour);
    el.setAttribute('stroke', colour);
    if (style) style.filter = '';
  }

  /** The metallic gold fill, added to the drawn music once (it is redrawn now and then). Returns its id. */
  private goldGradient(): string {
    const id = 'pianomgGold';
    const svg = this.svg();
    if (!svg || svg.querySelector(`#${id}`)) return id;
    const ns = 'http://www.w3.org/2000/svg';
    let defs = svg.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS(ns, 'defs');
      svg.prepend(defs);
    }
    const g = document.createElementNS(ns, 'linearGradient');
    g.id = id;
    for (const [k, v] of Object.entries({ x1: '0', y1: '0', x2: '1', y2: '1' })) g.setAttribute(k, v);
    for (const [offset, colour] of GOLD.stops) {
      const stop = document.createElementNS(ns, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', colour);
      g.appendChild(stop);
    }
    defs.appendChild(g);
    return id;
  }

  /** A gold note as it's marked: one glowing pulse, a quick brightening with a gold glow, as light catching metal. */
  private glint(el: Element): void {
    const html = el as unknown as HTMLElement;
    if (typeof html.animate !== 'function' || reducedMotion()) return;
    const shadow = `drop-shadow(0 0.6px 0.5px ${GOLD.shadow})`;
    html.animate(
      [
        { filter: `${shadow} drop-shadow(0 0 0 rgba(255, 205, 60, 0)) brightness(1)` },
        { filter: `${shadow} drop-shadow(0 0 3px rgba(255, 205, 60, 0.95)) brightness(1.6)`, offset: 0.3 },
        { filter: `${shadow} drop-shadow(0 0 0 rgba(255, 205, 60, 0)) brightness(1)` },
      ],
      { duration: 700, easing: 'ease-out' },
    );
  }

  /** A small gold cloud from a perfect note: it swells out from the note and fades away. */
  private goldCloud(head: Element): void {
    const svg = this.svg();
    if (!svg || reducedMotion() || typeof (head as SVGGraphicsElement).getBBox !== 'function') return;
    let box: DOMRect;
    try {
      box = (head as SVGGraphicsElement).getBBox();
    } catch {
      return;
    }
    if (!box.width) return;
    const doc = svg.ownerDocument;
    const id = 'pianomgGoldCloud';
    if (!doc.getElementById(id)) {
      let defs = svg.querySelector('defs');
      if (!defs) defs = svg.insertBefore(doc.createElementNS(SVG_NS, 'defs'), svg.firstChild);
      const grad = doc.createElementNS(SVG_NS, 'radialGradient');
      grad.setAttribute('id', id);
      for (const [offset, colour, opacity] of [['0', '#fff1b0', '0.95'], ['0.45', '#f2be2a', '0.6'], ['1', '#e0a800', '0']] as const) {
        const stop = doc.createElementNS(SVG_NS, 'stop');
        stop.setAttribute('offset', offset);
        stop.setAttribute('stop-color', colour);
        stop.setAttribute('stop-opacity', opacity);
        grad.appendChild(stop);
      }
      defs.appendChild(grad);
    }
    const cloud = doc.createElementNS(SVG_NS, 'circle') as SVGCircleElement;
    cloud.setAttribute('class', 'pianomg-spark');
    cloud.setAttribute('pointer-events', 'none');
    cloud.setAttribute('cx', String(box.x + box.width / 2));
    cloud.setAttribute('cy', String(box.y + box.height / 2));
    cloud.setAttribute('r', String(Math.max(box.width, box.height) * 0.9));
    cloud.setAttribute('fill', `url(#${id})`);
    cloud.setAttribute('style', 'transform-box: fill-box; transform-origin: center');
    // Behind the music, so the note stays crisp in front of it.
    svg.insertBefore(cloud, svg.firstChild?.nextSibling ?? null);
    const html = cloud as unknown as HTMLElement;
    if (typeof html.animate !== 'function') return cloud.remove();
    html.animate(
      [
        { transform: 'scale(0.5)', opacity: 0 },
        { transform: 'scale(1.3)', opacity: 0.9, offset: 0.2 },
        { transform: 'scale(2.8)', opacity: 0 },
      ],
      { duration: 1000, easing: 'ease-out', fill: 'forwards' },
    );
    setTimeout(() => cloud.remove(), 1050);
  }

  /**
   * Swell the notes of `hands` that began sounding since the last call, up to `beat`: the app's notes, so every note
   * shows when it is played. Nothing when the music jumps (a seek, a loop going round) or when motion is reduced.
   */
  private sound(beat: number, hands: readonly Hand[] | undefined): void {
    const from = this.soundedTo;
    this.soundedTo = beat;
    if (!hands?.length || !(beat > from) || beat - from > 2 || reducedMotion()) return;
    const notes = this.byStart;
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (notes[mid]!.start <= from + 1e-9) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < notes.length && notes[i]!.start <= beat + 1e-9; i++) {
      const n = notes[i]!;
      if (!hands.includes(n.hand)) continue;
      for (const el of this.noteheadsAt(n.start, n.pitch.midi)) swell(el, SOUNDING_SWELL);
    }
  }

  /**
   * Light the notes sounding at `beat` (see `ScoreViewOptions.lightNotes`), and let go of those that have ended.
   * Cheap each frame: only the few notes sounding are looked up.
   */
  private light(beat: number): void {
    const style = this.options.lightNotes;
    if (!style) return;
    // Each part lit, in its hand's colour (orange or blue), whether the notes are drawn by hand or in black.
    const want = new Map<Element, string>();
    const notes = this.byStart;
    for (let i = 0; i < notes.length && notes[i]!.start <= beat + 1e-6; i++) {
      const n = notes[i]!;
      const end = n.start + n.duration;
      if (end <= beat + 1e-6) continue;
      let drawn = this.drawnNoteAt(n.start, n.pitch.midi);
      if (!drawn) continue;
      const glow = n.hand === 'left' ? this.options.colors.leftHand : this.options.colors.rightHand;
      for (const el of this.partsOf(drawn)) want.set(el, glow);
      // Tied on: each tied note (with its tie) lights as its own written time comes, until the sound ends.
      type Tied = { NoteTie?: { Notes?: Tied[] }; Length?: { RealValue: number } };
      let source = drawn.note.sourceNote as unknown as Tied;
      let at = n.start;
      for (let guard = 0; guard < 16; guard++) {
        const list = source.NoteTie?.Notes;
        const next = list?.[list.indexOf(source) + 1];
        if (!next || !source.Length) break;
        at += source.Length.RealValue * 4;
        if (at > beat + 1e-6) break;
        const tied = this.drawnNoteAt(at, n.pitch.midi, drawn.bar);
        if (!tied) break;
        for (const el of this.tiesBetween(drawn, tied)) want.set(el, glow);
        for (const el of this.partsOf(tied)) want.set(el, glow);
        drawn = tied;
        source = next;
      }
    }
    for (const el of [...this.litEls]) if (!want.has(el)) this.unlightEl(el);
    for (const [el, glow] of want) if (!this.litEls.has(el) && !this.markedEls.has(el)) this.lightEl(el, style, glow);
  }

  /** A drawn note's parts that light with it: heads, stem, flag, dots and sharps or flats, and a beam it ends. */
  private partsOf(drawn: DrawnNote): Element[] {
    const known = this.partsCache.get(drawn.note);
    if (known) return known;
    const out: Element[] = [...drawn.heads];
    this.partsCache.set(drawn.note, out);
    try {
      const note = drawn.note;
      const stem = note.getStemSVG?.();
      const flag = note.getFlagSVG?.();
      if (stem) out.push(stem);
      if (flag) out.push(flag);
      for (const g of (note.getModifierSVGs?.() ?? []).filter(Boolean) as Element[]) out.push(g);
      // A beam lights with the last note it joins.
      const vf = (note as unknown as { vfnote?: [{ beam?: { notes?: unknown[] } | null }] }).vfnote?.[0];
      const beam = vf?.beam;
      if (beam?.notes && beam.notes[beam.notes.length - 1] === vf) {
        const copy = this.beamCopy(beam);
        if (copy) out.push(copy);
      }
    } catch {
      // The drawing library's internals differ: light what was found.
    }
    return out;
  }

  /** The tie (or the two halves of one broken across lines) from one drawn note to the next. */
  private tiesBetween(from: DrawnNote, to: DrawnNote): Element[] {
    const index = (this.tieIndex ??= this.indexTies());
    const vfOf = (d: DrawnNote) => (d.note as unknown as { vfnote?: [unknown] }).vfnote?.[0];
    return [...(index.byLast.get(vfOf(to)) ?? []), ...(index.openFrom.get(vfOf(from)) ?? [])];
  }

  private indexTies(): { byLast: Map<unknown, Element[]>; openFrom: Map<unknown, Element[]> } {
    const byLast = new Map<unknown, Element[]>();
    const openFrom = new Map<unknown, Element[]>();
    type TieLike = { first_note?: unknown; last_note?: unknown; attrs?: { el?: Element } };
    const list = (this.osmd.GraphicSheet?.MeasureList ?? []) as unknown as Array<Array<{ vfTies?: TieLike[] } | undefined>>;
    for (const staves of list)
      for (const m of staves)
        for (const tie of m?.vfTies ?? []) {
          const el = tie.attrs?.el;
          const key = tie.last_note ?? tie.first_note;
          if (!el || !key) continue;
          const els = [el];
          const into = tie.last_note ? byLast : openFrom;
          into.set(key, [...(into.get(key) ?? []), ...els]);
        }
    return { byLast, openFrom };
  }

  /** A copy of a beam's lines, drawn exactly over it (unseen until lit), so the beam can be lit. */
  private beamCopy(beam: unknown): Element | null {
    if (this.beamCopies.has(beam)) return this.beamCopies.get(beam)!;
    let copy: Element | null = null;
    try {
      type Ctx = { parent: Element; save(): void; restore(): void; setFillStyle(c: string): void };
      const b = beam as { context?: Ctx; drawBeamLines?: () => void; applyStyle?: () => void; restoreStyle?: () => void };
      const ctx = b.context;
      const svg = this.svg();
      if (ctx && b.drawBeamLines && svg) {
        if (!this.beamLayer || !this.beamLayer.isConnected) {
          this.beamLayer = svg.ownerDocument.createElementNS(SVG_NS, 'g') as SVGGElement;
          this.beamLayer.setAttribute('class', 'pianomg-beams');
          this.beamLayer.setAttribute('pointer-events', 'none');
          svg.appendChild(this.beamLayer);
        }
        const g = svg.ownerDocument.createElementNS(SVG_NS, 'g');
        g.setAttribute('class', 'pianomg-beam-copy');
        (g as unknown as HTMLElement).style.opacity = '0';
        this.beamLayer.appendChild(g);
        const saved = ctx.parent;
        ctx.save();
        ctx.parent = g;
        ctx.setFillStyle(this.options.colors.ink);
        // In the beam's own colour (by hand, when notes are coloured by hand), as it was drawn.
        b.applyStyle?.call(beam);
        b.drawBeamLines.call(beam);
        b.restoreStyle?.call(beam);
        ctx.restore();
        ctx.parent = saved;
        copy = g;
      }
    } catch {
      copy = null;
    }
    this.beamCopies.set(beam, copy);
    return copy;
  }

  private lightEl(el: Element, style: 'glow' | 'colour', glow: string): void {
    const s = (el as unknown as HTMLElement).style;
    if (!s) return;
    const lit = style === 'glow' ? glow : this.options.colors.lit;
    s.transition = 'fill 0.25s, stroke 0.25s, filter 0.25s, opacity 0.25s';
    if (el.classList?.contains('pianomg-beam-copy')) s.opacity = '1';
    if (style === 'colour') {
      // The shapes inside too: some carry colours of their own.
      for (const part of [el, ...el.querySelectorAll('path, rect, text')]) {
        const ps = (part as unknown as HTMLElement).style;
        ps.transition = s.transition;
        ps.fill = lit;
        ps.stroke = lit;
      }
    } else s.filter = `drop-shadow(0 0 2px ${lit}) drop-shadow(0 0 4px ${lit}) drop-shadow(0 0 7px ${lit})`;
    this.litEls.add(el);
  }

  private unlightEl(el: Element): void {
    if (!this.litEls.delete(el)) return;
    const s = (el as unknown as HTMLElement).style;
    if (!s) return;
    if (el.classList?.contains('pianomg-beam-copy')) s.opacity = '0';
    for (const part of [el, ...el.querySelectorAll('path, rect, text')]) {
      const ps = (part as unknown as HTMLElement).style;
      ps.fill = '';
      ps.stroke = '';
    }
    s.filter = '';
  }

  /**
   * A faint copy of the notehead and the word, rising and fading from the note, like a spark off it.
   * Drawn in the sheet's own SVG, so on the moving line layout it travels with the music.
   */
  private floatUp(head: Element, colour: string, label?: string, wordColour = colour): void {
    const svg = this.svg();
    if (!svg || typeof (head as SVGGraphicsElement).getBBox !== 'function') return;
    let box: DOMRect;
    try {
      box = (head as SVGGraphicsElement).getBBox();
    } catch {
      return;
    }
    if (!box.width) return;
    const doc = svg.ownerDocument;
    const g = doc.createElementNS(SVG_NS, 'g') as SVGGElement;
    g.setAttribute('class', 'pianomg-spark');
    g.setAttribute('pointer-events', 'none');
    svg.appendChild(g);
    const ghost = head.cloneNode(true) as SVGElement;
    ghost.setAttribute('fill', colour);
    ghost.setAttribute('stroke', colour);
    ghost.removeAttribute('style');
    g.appendChild(ghost);
    const rise = box.height * 2.2;
    const parts: Array<{ el: SVGElement; to: number; ms: number; from: number; hold?: boolean }> = [{ el: ghost, to: rise, ms: 650, from: 0.55 }];
    if (label) {
      const size = Math.max(13, box.height * 1.6);
      const x = box.x + box.width / 2;
      const y = box.y - box.height * 0.9;
      const text = doc.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', String(x));
      text.setAttribute('y', String(y));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('font-size', String(size));
      text.setAttribute('font-family', 'system-ui, sans-serif');
      // Semi-bold, with a thin outline in the page's own colour: crisper than bold text with a thick white halo,
      // which looked soft (and glowed on the dark theme). Tilted a little, for life.
      text.setAttribute('font-weight', '600');
      text.setAttribute('fill', wordColour);
      // The colour actually behind the music, read from the page: dark on the dark theme.
      text.setAttribute('stroke', backgroundOf(this.container));
      text.setAttribute('stroke-width', String(size * 0.14));
      text.setAttribute('paint-order', 'stroke');
      text.setAttribute('stroke-linejoin', 'round');
      text.setAttribute('transform', `rotate(-14 ${x} ${y})`);
      text.textContent = label;
      const holder = doc.createElementNS(SVG_NS, 'g') as SVGGElement;
      holder.appendChild(text);
      g.appendChild(holder);
      parts.push({ el: holder, to: box.height * 1.4, ms: 1300, from: 1, hold: true });
    }
    let longest = 0;
    for (const p of parts) {
      longest = Math.max(longest, p.ms);
      const html = p.el as unknown as HTMLElement;
      if (typeof html.animate !== 'function') continue;
      // The word stays clear for most of its time, then fades as it finishes rising.
      html.animate(
        p.hold
          ? [
              { transform: 'translate(0, 0)', opacity: p.from },
              { transform: `translate(0, ${-p.to * 0.6}px)`, opacity: p.from, offset: 0.65 },
              { transform: `translate(0, ${-p.to}px)`, opacity: 0 },
            ]
          : [
              { transform: 'translate(0, 0)', opacity: p.from },
              { transform: `translate(0, ${-p.to}px)`, opacity: 0 },
            ],
        { duration: p.ms, easing: 'ease-out', fill: 'forwards' },
      );
    }
    setTimeout(() => g.remove(), longest + 50);
  }

  /** Put every note marked by `markNote` back as it was (such as when a loop goes round). */
  clearNoteMarks(): void {
    this.markedEls.clear();
    for (const m of this.marked) {
      if (m.fill === null) m.el.removeAttribute('fill');
      else m.el.setAttribute('fill', m.fill);
      if (m.stroke === null) m.el.removeAttribute('stroke');
      else m.el.setAttribute('stroke', m.stroke);
      const style = (m.el as unknown as HTMLElement).style;
      if (style) style.filter = m.filter;
    }
    this.marked = [];
    this.stemMarks.clear();
  }

  /** The drawn noteheads for a score note: in the drawn bar the cursor is in (or last passed) for its bar. */
  private noteheadsAt(beat: number, midi: number): Element[] {
    return this.drawnNoteAt(beat, midi)?.heads ?? [];
  }

  /** A score note as drawn: its heads, the note itself, and how many notes share its stem. */
  private drawnNoteAt(beat: number, midi: number, from?: number): DrawnNote | null {
    const measures = this.score.measures;
    const played = this.playedAt(beat);
    const measure = measures[played];
    if (!measure || this.drawn.length === 0) return null;
    let drawnIndex: number;
    if (!this.bars) drawnIndex = this.writtenOf(played);
    else {
      // A written-out loop draws its bars several times: take the copy the cursor is in or has just left.
      const now = this.map[this.current]?.beat ?? 0;
      const copies = this.drawn.map((d, i) => ({ d, i })).filter(({ d }) => d.source === played);
      if (copies.length === 0) return null;
      const passed = copies.filter(({ d }) => d.start <= now + 0.01);
      // A note tied on from one drawn at `from`: the first copy from there on.
      const after = from === undefined ? undefined : copies.find(({ i }) => i >= from);
      drawnIndex = (after ?? (passed.length ? passed[passed.length - 1]! : copies[0]!)).i;
    }
    const within = beat - measure.start;
    const list = (this.osmd.GraphicSheet?.MeasureList ?? []) as unknown as GraphicalMeasureLike[][];
    const staves = list[drawnIndex] ?? [];
    for (const graphical of staves) {
      for (const entry of graphical?.staffEntries ?? []) {
        const at = (entry.relInMeasureTimestamp?.RealValue ?? -1) * 4;
        if (Math.abs(at - within) > 0.01) continue;
        for (const voice of entry.graphicalVoiceEntries ?? []) {
          const notes = (voice.notes ?? []) as MarkableNoteLike[];
          const note = notes.find((n) => !n.sourceNote.isRest() && (n.sourceNote.halfTone ?? -99) + 12 === midi);
          if (!note) continue;
          let heads: Element[] = [];
          try {
            heads = (note.getNoteheadSVGs?.() ?? []).filter(Boolean) as Element[];
          } catch {
            heads = [];
          }
          // A chord's heads come lowest first: pick this note's.
          if (heads.length > 1) {
            const order = notes.filter((n) => !n.sourceNote.isRest()).map((n) => n.sourceNote.halfTone ?? 0).sort((a, b) => a - b);
            const rank = order.indexOf(note.sourceNote.halfTone ?? 0);
            if (heads.length === order.length && rank >= 0) heads = [heads[rank]!];
          }
          // Notes sharing the stem that are played (not held over from a tie).
          const chord = notes.filter((n) => !n.sourceNote.isRest() && !isTiedOver(n)).length;
          if (heads.length) return { heads, note, chord: Math.max(1, chord), bar: drawnIndex };
        }
      }
    }
    return null;
  }

  /** The bar the cursor is in, 0-based. */
  get measureIndex(): number {
    return this.playedNow;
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
    if (this.written) {
      this.written = null;
      void this.relayout();
    } else this.draw();
  }

  /**
   * Write a loop out as the music the learner plays: bars `from` to `to` (0-based, inclusive) drawn round after
   * round, each after `leadIn` empty bars for the clicks before it, so two bars looped four times read as eight bars
   * of music. The cursor moves on to the next round each time the music goes back. Pass null to show the whole piece.
   */
  showLoop(range: [number, number] | null, options: LoopLayoutOptions = {}): Promise<void> {
    const leads = (typeof options.leadIn === 'number' || options.leadIn === undefined ? [options.leadIn ?? 0] : [...options.leadIn]).map((n) =>
      Math.max(0, Math.floor(n)),
    );
    const copies = Math.max(1, Math.floor(options.copies ?? 4));
    const next = range
      ? {
          from: Math.min(...range),
          to: Math.max(...range),
          copies,
          leadIn: leads.length ? leads : [0],
          first: options.leadInFirst === undefined ? undefined : Math.max(0, Math.floor(options.leadInFirst)),
          key: '',
        }
      : null;
    if (next) next.key = `${next.from}-${next.to}x${next.copies}/${next.leadIn.join(',')}/${next.first ?? ''}`;
    if ((next?.key ?? null) === (this.written?.key ?? null)) return this.pending;
    this.written = next;
    this.onlyBars = null;
    return this.relayout();
  }

  /** The bars drawn: all of them, or those given to `showOnlyBars` or `showLoop`. */
  get drawnBars(): [number, number] | null {
    if (this.written) return [this.written.from, this.written.to];
    return this.onlyBars ? [...this.onlyBars] : null;
  }

  /** Listen for taps on a bar. The listener gets the 0-based bar index. Returns an unsubscribe function. */
  onBarClick(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Move the cursor and loop shading every animation frame from a player, and swell each note of `extra().sounding`'s
   * hands as it starts. Returns a function that stops it.
   */
  follow(source: PositionSource, extra?: () => FollowFrame): () => void {
    let handle = 0;
    let running = true;
    this.soundedTo = Number.NaN;
    this.sourceRound = Number.NaN;
    this.roundsGiven = false;
    const frame = () => {
      if (!running) return;
      if (source.round !== undefined) this.followRound(source.round);
      const lead = this.options.layout === 'line' ? (source.countIn?.beatsLeft ?? 0) : 0;
      this.moveTo(source.position - lead);
      this.sound(source.position - lead, this.options.lightNotes ? ['left', 'right'] : extra?.().sounding);
      this.light(source.position - lead);
      if (source.settings) this.setLoop(source.settings.loop);
      handle = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      running = false;
      cancelAnimationFrame(handle);
    };
  }

  /**
   * Start a written-out loop again from its first round, such as when playback starts afresh. Otherwise each time
   * the music goes back counts as the next round.
   */
  restartLoop(): void {
    this.round = 0;
    this.lastBeat = Number.NaN;
    this.sourceRound = Number.NaN;
  }

  /** The round count the source gave last (see `PositionSource.round`), and whether it gives one. */
  private sourceRound = Number.NaN;
  private roundsGiven = false;

  /** Follow the source's count of rounds: each one it goes up is the next round of the written-out loop. */
  private followRound(round: number) {
    this.roundsGiven = true;
    if (Number.isNaN(this.sourceRound) || round < this.sourceRound) {
      this.sourceRound = round;
      return;
    }
    for (; this.sourceRound < round; this.sourceRound++) this.nextRound();
  }

  /** The written-out loop's next round: which copy of the bars the music is in now. */
  private nextRound() {
    const written = this.written;
    if (!written || !this.bars) return;
    this.round++;
    const copies = this.options.layout === 'line' ? LINE_COPIES : written.copies;
    // Going back keeps the same place in a list of lead-ins: LINE_BACK and the wrap are even, and so is the page's.
    const period = written.leadIn.length;
    // With a lead-in before the first round only, going back never returns to the first round.
    const lowest = written.first === undefined ? 0 : 1;
    if (this.options.layout === 'line') {
      if (this.round >= copies - LINE_AHEAD) this.round = LINE_BACK + ((this.round - LINE_BACK) % period);
    } else if (this.round >= copies) this.round = Math.max(lowest, this.round % period);
  }

  /** Resolves once any reload of the sheet (a new layout or loop) has been drawn. */
  get ready(): Promise<void> {
    return this.pending;
  }

  dispose(): void {
    this.container.removeEventListener('click', this.onClick);
    this.playLineElement?.remove();
    this.pinElement?.remove();
    this.resizeObserver?.disconnect();
    this.listeners.clear();
    this.osmd.clear();
  }

  // ---- layout ----------------------------------------------------------------

  /** Work out which bars to draw, give OpenSheetMusicDisplay the music for them if it changed, and draw. */
  private relayout(): Promise<void> {
    const run = async () => {
      const line = this.options.layout === 'line';
      const written = this.written;
      const measures = this.score.measures;
      let bars: LayoutBar[] | null = null;
      if (written) {
        // The line keeps sliding, so it writes out more rounds than fit on screen and goes back a few, unseen.
        bars = loopLayout(written.from, written.to, line ? LINE_COPIES : written.copies, written.leadIn, written.first);
      } else if (line) {
        // An empty bar first, so the first notes slide in during the count-in.
        const lead = Math.max(0, Math.floor(this.options.lineLeadIn));
        bars = [...Array<null>(lead).fill(null), ...measures.map((_, i) => i)];
      }
      const rules = this.osmd.EngravingRules as unknown as Record<string, unknown>;
      rules.RenderSingleHorizontalStaffline = line;
      rules.FixedMeasureWidth = line;
      rules.FixedMeasureWidthFixedValue = LINE_BAR_WIDTH;
      proportionalBars = line;
      // The bars to draw are bars as played; the music for each is its printed bar.
      const xml = bars ? layoutMusicXml(this.xml, bars.map((b) => (b === null ? null : this.writtenOf(b)))) : this.xml;
      if (xml !== this.loaded || line !== this.loadedLine) {
        await this.osmd.load(xml);
        this.loaded = xml;
        this.loadedLine = line;
      }
      this.bars = bars;
      this.drawn = drawnBars(this.score, bars);
      this.roundStarts = [];
      if (written) {
        const length = written.to - written.from + 1;
        let at = 0;
        for (let r = 0; at < bars!.length; r++) {
          this.roundStarts.push(at);
          at += this.leadOf(r) + length;
        }
      }
      this.draw();
    };
    this.pending = this.pending.then(run, run);
    return this.pending;
  }

  /** Empty bars before round `r` of a written-out loop. */
  private leadOf(r: number): number {
    const w = this.written;
    if (!w) return 0;
    if (r === 0 && w.first !== undefined) return w.first;
    return w.leadIn[r % w.leadIn.length]!;
  }

  /** The printed bar (0-based) a bar of the score, as played, comes from. */
  private writtenOf(played: number): number {
    return this.score.measures[played]?.written ?? played;
  }

  /** The bar of the score, as played, sounding at `beat`. */
  private playedAt(beat: number): number {
    const measures = this.score.measures;
    let index = 0;
    while (index + 1 < measures.length && measures[index + 1]!.start <= beat + 1e-9) index++;
    return index;
  }

  /**
   * The bar of the score, as played, that a tap on drawn bar `drawnIndex` means. On the page a repeated bar is drawn
   * once: the tap means it on the time through the cursor is on, or else the first.
   */
  private playedForTap(drawnIndex: number): number | null {
    const bar = this.drawn[drawnIndex];
    if (!bar || bar.source === null) return null;
    if (this.bars) return bar.source;
    const measures = this.score.measures;
    const pass = measures[this.playedNow]?.pass ?? 1;
    const same = measures.find((m) => (m.written ?? m.index) === drawnIndex && (m.pass ?? 1) === pass);
    return same ? same.index : bar.source;
  }

  /** The bar of the score a drawn bar shows; an empty bar counts as the next bar of music. */
  private sourceOf(drawnIndex: number): number {
    for (let i = Math.max(0, drawnIndex); i < this.drawn.length; i++) {
      const source = this.drawn[i]!.source;
      if (source !== null) return source;
    }
    return Math.max(0, this.score.measures.length - 1);
  }

  /** Where `beat` of the score falls on the drawn timeline, following a written-out loop round by round. */
  private toDrawn(beat: number): number {
    const bars = this.bars;
    const drawn = this.drawn;
    const measures = this.score.measures;
    if (drawn.length === 0) return beat;
    if (!bars) {
      // The page as printed: a repeated bar is drawn once, so the cursor goes back to it.
      if (!this.score.writtenMeasures) return beat;
      const played = this.playedAt(beat);
      const bar = drawn[this.writtenOf(played)];
      const measure = measures[played];
      return bar && measure ? bar.start + Math.min(beat - measure.start, bar.duration) : beat;
    }
    const written = this.written;
    if (written) {
      const loopStart = measures[written.from]?.start ?? 0;
      const last = measures[written.to];
      const loopEnd = last ? last.start + last.duration : loopStart;
      const previous = this.lastBeat;
      // The music went back: the next round has begun. Only a real step back counts (half a beat or more): the
      // place followed can wobble back a little, such as when a tablet's reported sound delay varies, and each
      // wobble taken for a new round sent the marker (and the marks) leaping from copy to copy.
      if (!this.roundsGiven && !Number.isNaN(previous) && beat < previous - ROUND_BACK && previous >= loopStart - 1e-6) this.nextRound();
      this.lastBeat = beat;
      const startIndex = this.roundStarts[this.round] ?? 0;
      const roundStart = drawn[startIndex]?.start ?? 0;
      const first = drawn[startIndex + this.leadOf(this.round)]?.start ?? roundStart;
      return Math.max(roundStart, first + Math.min(beat, loopEnd) - loopStart);
    }
    // Straight through, after the empty bars at the start.
    const index = this.playedAt(beat);
    const at = drawn.findIndex((b) => b.source === index);
    const bar = drawn[at];
    if (!bar) return beat;
    const measure = measures[index]!;
    return Math.max(0, Math.min(bar.start + beat - measure.start, bar.start + bar.duration));
  }

  /** The line layout: slide the music so the point at drawn `beat` sits on the play line. */
  private slideTo(beat: number): void {
    const svg = this.svg();
    if (!svg || this.barEnds.length === 0) return;
    const x = this.steadyX(beat) + this.offset;
    const scale = UNIT * this.osmd.Zoom;
    // To whole device pixels, so the moving music stays sharp rather than being drawn between pixels.
    const ratio = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    const shift = Math.round((this.container.clientWidth * this.options.playLine - x * scale) * ratio) / ratio;
    if (shift === this.shift) return;
    this.shift = shift;
    svg.style.transform = `translateX(${shift}px)`;
  }

  /** The drawn bar playing at `beat` (an index into `drawn`). */
  private barAt(beat: number): number {
    let i = 0;
    while (i + 1 < this.drawn.length && this.drawn[i + 1]!.start <= beat + 1e-9) i++;
    return i;
  }

  /**
   * Where the marker is at `beat`, at a steady pace (units, before `offset`): across each bar from where its notes
   * start to where the next bar's notes start on the same line (or its own end, at the end of a line). Bars are
   * drawn in proportion to their length, so the speed holds steady; a time or key change at the start of a bar is
   * passed during the bar before, rather than jumped.
   */
  private steadyX(beat: number): number {
    const i = this.barAt(beat);
    const bar = this.drawn[i]!;
    const end = this.barRight(i);
    const left = this.barLefts[i] ?? end;
    return left + ((beat - bar.start) / Math.max(1e-6, bar.duration)) * (end - left);
  }

  /** Where bar `i`'s stretch ends: the next bar's notes on the same line, or its own end at the end of a line. */
  private barRight(i: number): number {
    const sameLine = this.barTops[i + 1] !== undefined && Math.abs(this.barTops[i + 1]! - (this.barTops[i] ?? 0)) < 0.5;
    return (sameLine ? this.barLefts[i + 1] : undefined) ?? this.barEnds[i] ?? 0;
  }

  /**
   * Measure the drawn bars and notes (both layouts), for a marker that moves at a steady pace and meets each note
   * near its time: where each bar's notes start and end, its line's height, and how far the notes sit from the
   * steady pace.
   */
  private measureLine(): void {
    this.barTops = [];
    this.barHeights = [];
    this.svgAt = null;
    this.barEnds = [];
    this.barLefts = [];
    this.offset = 0;
    this.shift = Number.NaN;
    const boxes = this.measureBoxes();
    for (const box of boxes) {
      this.barLefts[box.measureIndex] = box.x + box.signs;
      this.barEnds[box.measureIndex] = box.x + box.width;
      this.barTops[box.measureIndex] = box.y;
      this.barHeights[box.measureIndex] = box.height;
    }
    // How far notes usually sit from where a steady line would put them: the play line meets them there.
    const list = (this.osmd.GraphicSheet?.MeasureList ?? []) as unknown as GraphicalMeasureLike[][];
    const gaps: number[] = [];
    list.forEach((staves, index) => {
      const bar = this.drawn[index];
      const end = this.barEnds[index] === undefined ? undefined : this.barRight(index);
      const left = this.barLefts[index];
      if (!bar || end === undefined || left === undefined) return;
      for (const measure of staves) {
        for (const entry of measure?.staffEntries ?? []) {
          const within = (entry.relInMeasureTimestamp?.RealValue ?? 0) * 4;
          for (const voice of entry.graphicalVoiceEntries ?? []) {
            for (const note of voice.notes ?? []) {
              const box = note.PositionAndShape;
              if (!box || note.sourceNote.isRest()) continue;
              const x = box.AbsolutePosition.x + (box.BorderLeft + box.BorderRight) / 2;
              gaps.push(x - (left + (within / Math.max(1e-6, bar.duration)) * (end - left)));
            }
          }
        }
      }
    });
    gaps.sort((a, b) => a - b);
    this.offset = gaps[Math.floor(gaps.length / 2)] ?? 0;
    // How far any note sits from where the steady slide puts it: the marker band is made wide enough to hold them all.
    this.drift = gaps.reduce((most, gap) => Math.max(most, Math.abs(gap - this.offset)), 0);
  }

  /**
   * The line layout's place marker, drawn over the music where it stays still: the same translucent block as the
   * page's cursor, so the note being played looks the same in both layouts.
   */
  private placePlayLine(): void {
    const line = this.options.layout === 'line';
    let el = this.playLineElement;
    if (!el || !el.isConnected) {
      el = this.container.ownerDocument.createElement('div');
      el.className = 'pianomg-play-line';
      el.setAttribute('aria-hidden', 'true');
      this.container.appendChild(el);
      this.playLineElement = el;
    }
    if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative';
    // As wide as this piece needs, so every note meets it comfortably inside (notes in a bar are spaced for reading,
    // not by time, so at a steady speed they sit a little ahead or behind): the furthest any note drifts, either
    // side, plus about two noteheads. At least a beat; at most four (a guard against an oddly drawn piece).
    const bandWidth = this.bandWidth();
    Object.assign(el.style, {
      position: 'absolute',
      // The line layout's band stands still, full height, while the music slides under it; the page layout's moves
      // along each line of music (placed by `placePageBand`), the same band in the same grey.
      top: '0',
      bottom: line ? '0' : 'auto',
      transform: line ? '' : (this.playLineElement?.style.transform ?? ''),
      left: line ? `${this.options.playLine * 100}%` : '0',
      // A soft band, strongest across the middle, fading at the edges: it says "about here", and the note sounding
      // lights up to say exactly which.
      width: `${bandWidth}px`,
      marginLeft: line ? `${-bandWidth / 2}px` : '0',
      background: `linear-gradient(90deg, transparent 0%, ${this.options.colors.cursor} 18%, ${this.options.colors.cursor} 82%, transparent 100%)`,
      pointerEvents: 'none',
      zIndex: '1',
    });
  }

  /** The band's width (px): see `placePlayLine`. */
  private bandWidth(): number {
    const zoom = UNIT * this.osmd.Zoom;
    const beat = (LINE_BAR_WIDTH / 4) * zoom;
    return Math.min(4 * beat, Math.max(beat, 2 * (this.drift + BAND_MARGIN) * zoom));
  }

  /**
   * The page layout's band at `beat`: on the line of music being played, across all its staves, moving at a steady
   * pace across each bar (as the music does in the line layout), and on to the next line at the end of one.
   */
  private placePageBand(beat: number): void {
    const el = this.playLineElement;
    const svg = this.svg();
    if (!el || !svg || this.barEnds.length === 0) return;
    const i = this.barAt(beat);
    const top = this.barTops[i];
    const height = this.barHeights[i];
    if (top === undefined || height === undefined) return;
    const scale = UNIT * this.osmd.Zoom;
    const width = this.bandWidth();
    // Where the drawing sits in the container (found once per drawing: reading it every frame costs a layout).
    if (!this.svgAt) {
      const a = svg.getBoundingClientRect();
      const b = this.container.getBoundingClientRect();
      this.svgAt = { x: a.left - b.left, y: a.top - b.top };
    }
    const x = this.svgAt.x + (this.steadyX(beat) + this.offset) * scale - width / 2;
    const y = this.svgAt.y + (top - 1) * scale;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.style.height = `${Math.round((height + 2) * scale)}px`;
  }

  /**
   * The line layout with `pinClefs`: a still copy of the start of the line (clefs, key and time signature) at the
   * left, on the page's own background, so the music slides under it.
   */
  private pinClefs(): void {
    this.pinElement?.remove();
    this.pinElement = undefined;
    const svg = this.svg();
    if (this.options.layout !== 'line' || !this.options.pinClefs || !svg) return;
    const first = ((this.osmd.GraphicSheet?.MeasureList ?? []) as unknown as Array<Array<GraphicalMeasureLike | undefined>>)[0]?.find(
      (m) => !!m?.PositionAndShape,
    );
    if (!first) return;
    const scale = UNIT * this.osmd.Zoom;
    const width = (first.PositionAndShape.AbsolutePosition.x + (first.beginInstructionsWidth ?? 0) + 0.6) * scale;
    const box = this.container.ownerDocument.createElement('div');
    box.className = 'pianomg-pinned-clefs';
    box.setAttribute('aria-hidden', 'true');
    Object.assign(box.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      width: `${Math.ceil(width)}px`,
      height: `${svg.getAttribute('height') ?? svg.getBoundingClientRect().height}px`,
      overflow: 'hidden',
      background: backgroundOf(this.container),
      pointerEvents: 'none',
      zIndex: '1',
    });
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.style.transform = '';
    copy.style.willChange = '';
    // Only the clefs and signatures: shading and marks of ours stay on the moving music.
    for (const g of copy.querySelectorAll('.pianomg-loop, .pianomg-overlay')) g.remove();
    box.appendChild(copy);
    if (getComputedStyle(this.container).position === 'static') this.container.style.position = 'relative';
    this.container.appendChild(box);
    this.pinElement = box;
  }

  /** The line layout keeps the cursor for knowing which notes are due, but the play line shows where you are. */
  private hideCursorBox(): void {
    const element = this.osmd.cursor?.cursorElement as HTMLElement | undefined;
    if (element) element.style.visibility = 'hidden';
  }

  // ---- drawing -------------------------------------------------------------

  private draw(): void {
    const o = this.options;
    const rules = this.osmd.EngravingRules as unknown as Record<string, unknown>;
    rules.RenderFingerings = o.fingering;
    rules.RenderTitle = o.title;
    rules.RenderComposer = o.title;
    const only = this.bars ? null : this.onlyBars;
    const printed = only ? [this.writtenOf(only[0]), this.writtenOf(only[1])] : null;
    rules.MinMeasureToDrawIndex = printed ? Math.min(...printed) : 0;
    rules.MaxMeasureToDrawIndex = printed ? Math.max(...printed) : Number.MAX_VALUE;
    this.osmd.setOptions({ defaultColorMusic: o.colors.ink, defaultColorLabel: o.colors.ink, defaultColorTitle: o.colors.ink });
    this.colourNotes();
    this.addSuggestedFingers();
    this.osmd.Zoom = o.zoom;
    this.osmd.render();
    // A new drawing: the marked noteheads have gone with the old one.
    this.marked = [];
    this.markedEls.clear();
    this.litEls.clear();
    this.beamCopies.clear();
    this.partsCache.clear();
    this.tieIndex = null;
    this.beamLayer = null;
    const line = o.layout === 'line';
    this.container.style.overflow = line ? 'hidden' : '';
    const svg = this.svg();
    if (svg) {
      svg.style.transform = '';
      svg.style.willChange = line ? 'transform' : '';
    }
    this.measureLine();
    if (line) {
      // Signs at the start of a bar (a time or key change) make the bar before cover more ground: draw that bar
      // narrower by as much, and draw again (once).
      const signs = new Map<number, number>();
      this.measureBoxes().forEach((b) => {
        if (b.measureIndex > 0 && b.signs > 0.05) signs.set(b.measureIndex, Math.round(b.signs * 100) / 100);
      });
      const changed = signs.size !== signsAfter.size || [...signs].some(([k, v]) => Math.abs((signsAfter.get(k) ?? -1) - v) > 0.05);
      if (changed && !this.redrawingForSigns) {
        signsAfter = signs;
        this.redrawingForSigns = true;
        try {
          this.draw();
        } finally {
          this.redrawingForSigns = false;
        }
        return;
      }
    }
    this.placePlayLine();
    this.pinClefs();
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
      // On the page, a repeated bar is drawn once: its first time through stands for it.
      const source = this.drawn[measureIndex]?.source;
      const measure = source === null || source === undefined ? undefined : measures[source];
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
    const drawn = this.drawn;
    let guard = 0;
    while (!cursor.Iterator.EndReached && guard++ < 100000) {
      const it = cursor.Iterator;
      const source = it.CurrentMeasure;
      const measureIndex = Math.min(it.CurrentMeasureIndex, drawn.length - 1);
      const within = (it.CurrentSourceTimestamp.RealValue - source.AbsoluteTimestamp.RealValue) * 4;
      const start = drawn[measureIndex]?.start ?? source.AbsoluteTimestamp.RealValue * 4;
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
    this.round = 0;
    this.lastBeat = Number.NaN;
    // Newly drawn: count rounds on from wherever the source's count is now.
    this.sourceRound = Number.NaN;
    const first = this.written ? this.written.from : this.onlyBars ? this.onlyBars[0] : 0;
    this.moveTo(this.written || this.onlyBars ? (this.score.measures[first]?.start ?? 0) : 0);
    this.lastBeat = Number.NaN;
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
    // A loop written out is all loop: no shading needed.
    if (!this.loopBars || this.written) return;
    const [from, to] = this.loopBars;
    const scale = UNIT * this.osmd.Zoom;
    // On the page, a printed bar is shaded when any time it is played falls in the loop.
    const inLoop = (drawnIndex: number) => {
      if (this.bars) {
        const source = this.drawn[drawnIndex]?.source;
        return source !== null && source !== undefined && source >= from && source <= to;
      }
      for (let k = from; k <= to; k++) if (this.writtenOf(k) === drawnIndex) return true;
      return false;
    };
    for (const box of this.measureBoxes()) {
      if (!inLoop(box.measureIndex)) continue;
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
  private measureBoxes(): Array<{ measureIndex: number; x: number; y: number; width: number; height: number; signs: number }> {
    const boxes: Array<{ measureIndex: number; x: number; y: number; width: number; height: number; signs: number }> = [];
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
        // Clef, key or time signs at the start of the bar, before its notes.
        signs: Math.max(0, drawn[0]!.beginInstructionsWidth ?? 0),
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
    const source = hit ? this.playedForTap(hit.measureIndex) : null;
    if (source !== null) for (const listener of this.listeners) listener(source);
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
interface MarkableNoteLike extends GraphicalNoteLike {
  getNoteheadSVGs?(): Array<Element | null | undefined>;
  getStemSVG?(): Element | null | undefined;
  getFlagSVG?(): Element | null | undefined;
  getModifierSVGs?(): Array<Element | null | undefined>;
}
interface DrawnNote {
  heads: Element[];
  note: MarkableNoteLike;
  /** How many played notes share the note's stem: 1 for a single note. */
  chord: number;
  /** The drawn bar it is in (an index into the drawn bars). */
  bar: number;
}

/** A note continuing a tie from an earlier one: drawn, but not played again. */
function isTiedOver(note: GraphicalNoteLike): boolean {
  const source = note.sourceNote as unknown as { NoteTie?: { StartNote?: unknown } };
  return !!source.NoteTie && source.NoteTie.StartNote !== source;
}

/** Whether the person has asked their device for less motion. */
function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Swell an element for a moment and back. */
function swell(el: Element, size: { scale: number; ms: number }): void {
  const html = el as unknown as HTMLElement;
  if (typeof html.animate !== 'function') return;
  html.style.transformBox = 'fill-box';
  html.style.transformOrigin = 'center';
  html.animate([{ transform: 'scale(1)' }, { transform: `scale(${size.scale})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: size.ms, easing: 'ease-out' });
}
interface CursorNoteLike extends GraphicalNoteLike {
  parentVoiceEntry?: { parentStaffEntry?: { parentMeasure?: GraphicalMeasureLike } };
}
interface GraphicalMeasureLike {
  PositionAndShape: BoxLike;
  beginInstructionsWidth?: number;
  parentSourceMeasure?: { measureListIndex?: number };
  InitiallyActiveClef?: { ClefType: number; Line: number; OctaveOffset: number };
  staffEntries?: Array<{ relInMeasureTimestamp?: { RealValue: number }; graphicalVoiceEntries?: Array<{ notes?: GraphicalNoteLike[] }> }>;
}

/** The first background colour behind `el` that isn't see-through, so a still copy can cover the music. */
function backgroundOf(el: HTMLElement): string {
  for (let at: HTMLElement | null = el; at; at = at.parentElement) {
    const colour = getComputedStyle(at).backgroundColor;
    if (colour && colour !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(colour)) return colour;
  }
  return '#fff';
}

/** Rounds of a loop the line layout writes out, how many stay ahead of the music, and the round it goes back to. */
const LINE_COPIES = 8;
const LINE_AHEAD = 2;
const LINE_BACK = 2;

/** Each drawn bar and where it falls on the drawn timeline. An empty bar lasts a full bar of the music after it. */
function drawnBars(score: Score, bars: readonly LayoutBar[] | null): DrawnBar[] {
  const measures = score.measures;
  if (!bars) {
    // The page as printed. Each printed bar stands for its first time through.
    const printed = score.writtenMeasures ?? measures;
    return printed.map((m, i) => ({
      source: score.writtenMeasures ? (measures.find((p) => p.written === i)?.index ?? null) : i,
      start: m.start,
      duration: m.duration,
    }));
  }
  const full = (i: number) => {
    const m = measures[i] ?? measures[0];
    return m ? (m.timeSignature.beats * 4) / m.timeSignature.beatType : 4;
  };
  let start = 0;
  return bars.map((bar, at) => {
    let duration: number;
    if (bar === null) {
      const next = bars.slice(at + 1).find((b): b is number => b !== null);
      duration = full(next ?? 0);
    } else duration = measures[bar]?.duration ?? full(bar);
    const out = { source: bar, start, duration };
    start += duration;
    return out;
  });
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
