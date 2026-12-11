import type { Hand, NoteEvent, Score } from '@pianomg/score-model';
import { DEFAULT_COLORS, type RollColors } from './colors.js';
import { FULL_RANGE, fitRange, keyboardLayout, type KeyRect } from './keyboard.js';

export type RollMode = 'falling' | 'keyboard' | 'notes';

export interface PianoRollOptions {
  /**
   * `falling` (default) shows notes falling onto the keyboard; `keyboard` draws only the keyboard strip;
   * `notes` draws only the falling notes, which then fall to the bottom edge.
   */
  mode?: RollMode;
  /** Which keys to draw: `fit` (default) the piece's range, `full` all 88, or `[low, high]` MIDI numbers. */
  range?: 'fit' | 'full' | readonly [number, number];
  /** How many beats of music fit above the keyboard. Default 8. More beats squash the notes closer. */
  beatsVisible?: number;
  /** Keyboard height in CSS pixels. Default: a fifth of the canvas, between 48 and 140. */
  keyboardHeight?: number;
  /** Write finger numbers on notes that have them. Default true. */
  showFingering?: boolean;
  /**
   * Finger numbers to add to notes that have none, by note id, such as the `suggested` fingers from
   * `@pianomg/fingering`. They are written slanted and a little fainter, so they read as suggestions.
   * Shown only with `showFingering`. Default null.
   */
  suggestedFingering?: ReadonlyMap<string, number> | null;
  /** Write note names such as "C4" on notes. Default false. */
  showNoteNames?: boolean;
  /** Label every C key on the keyboard, with middle C as "C4". Default true. */
  labelCs?: boolean;
  /** Show bar lines and numbers in the falling area. Default true. */
  showBars?: boolean;
  /**
   * While a loop is set, draw only the loop, coming round again and again: after its last bar the first comes
   * next, so nothing beyond the loop suggests the music carries on. Default false.
   */
  repeatLoop?: boolean;
  /** With `repeatLoop`, beats of gap between one time round and the next, such as a one-bar lead-in. Default 0. */
  loopGap?: number;
  colors?: Partial<RollColors>;
}

/** What to draw that changes from frame to frame. */
export interface RollFrame {
  /** Position in quarter-note beats. */
  beat: number;
  /** Hands drawn faded, because they are muted. */
  mutedHands?: readonly Hand[];
  /** An A–B loop to shade, in beats. */
  loop?: { start: number; end: number } | null;
  /** Keys being pressed right now, such as from a digital piano. */
  pressed?: Iterable<number>;
  /**
   * Wrong notes to show: the key fills with the `wrong` colour, with an optional short label
   * such as "E" or "F♯" on it, so the learner sees which key they played.
   */
  wrong?: ReadonlyArray<{ midi: number; label?: string }>;
  /** Hands whose notes swell a little as they start sounding (the app's notes), as on the sheet music. */
  sounding?: readonly Hand[];
  /**
   * How the learner's notes went, by note id, as on the sheet music: gold for perfect, green for right (a little
   * early or late too: words say the timing), red for missed. Each swells as it is marked. With `repeatLoop`, only
   * the copy being played now is marked, not the copies of later times round.
   */
  marks?: ReadonlyMap<string, RollMark>;
  /** Keys just played right: each lights up for a moment, gold for perfect, green otherwise. */
  hits?: ReadonlyArray<{ midi: number; mark: 'perfect' | 'hit' }>;
  /**
   * Long notes whose length is judged, by note id: from the beat played to the beat let go (null while held), and
   * once let go whether that was long enough. A marked note keeps its colour while held; cut off very early, the
   * rest of it goes grey (gently: right notes matter far more than exact lengths).
   */
  holds?: ReadonlyMap<string, { from: number; to: number | null; verdict?: 'full' | 'cut' }>;
}

/** How a note the learner was due to play went: perfect, right (`hit`, or `close`: a little early or late), or missed. */
export type RollMark = 'perfect' | 'hit' | 'close' | 'missed';

/** A perfect note's gold cloud: how long it takes to swell out and fade, in seconds. */
const GOLD_CLOUD_SECONDS = 1;

/** How much a marked note swells, and for how long, as on the sheet music. */
const MARK_SWELL: Record<Exclude<RollMark, 'missed'>, { scale: number; seconds: number }> = {
  perfect: { scale: 1.6, seconds: 0.46 },
  hit: { scale: 1.45, seconds: 0.38 },
  close: { scale: 1.25, seconds: 0.3 },
};

/** The part of a `PracticePlayer` the roll needs, so this package doesn't depend on it. */
export interface PositionSource {
  readonly position: number;
  readonly settings?: { mutedHands: Hand[]; loop: { start: number; end: number } | null };
}

/** The canvas drawing calls the roll uses, so tests can pass a recording fake. */
export type DrawingContext = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'setTransform'
  | 'fillRect'
  | 'strokeRect'
  | 'clearRect'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'arcTo'
  | 'closePath'
  | 'fill'
  | 'stroke'
  | 'fillText'
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'globalAlpha'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
>;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Notes visible in a window of beats: any part of them between `from` and `to`. */
export function notesInWindow(notes: readonly NoteEvent[], from: number, to: number): NoteEvent[] {
  return notes.filter((n) => n.start < to && n.start + Math.max(n.duration, 0.05) > from);
}

/** How long a key is let go before the same key is struck again, in beats, so repeated notes look like separate presses. */
export const REPEAT_GAP = 0.15;

/**
 * Notes sounding at `beat`, keyed by MIDI number. Later notes win when two share a key.
 * A note followed straight away by another on the same key ends a little early (`gap` beats,
 * at most a third of the note), so the key visibly comes up between the two presses.
 */
export function soundingKeys(notes: readonly NoteEvent[], beat: number, gap = REPEAT_GAP): Map<number, NoteEvent> {
  const keys = new Map<number, NoteEvent>();
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i]!;
    if (n.start > beat + 1e-9) break; // notes are sorted by start
    let end = n.start + n.duration;
    if (beat >= end - Math.min(gap, n.duration / 3) - 1e-9 && restruck(notes, i, end)) end -= Math.min(gap, n.duration / 3);
    // A tap (an unpitched note, such as a finger click) is any key: no key in particular lights.
    if (beat < end - 1e-9 && !n.tap) keys.set(n.pitch.midi, n);
  }
  return keys;
}

/** Whether the key of `notes[i]` is struck again by the time that note ends. */
function restruck(notes: readonly NoteEvent[], i: number, end: number): boolean {
  const midi = notes[i]!.pitch.midi;
  for (let j = i + 1; j < notes.length; j++) {
    const m = notes[j]!;
    if (m.start > end + 1e-6) return false;
    if (m.pitch.midi === midi) return true;
  }
  return false;
}

/** How long, in seconds, a key goes dark when a new note takes it over with no gap, as in Wait mode. */
const RETRIGGER_BLINK = 0.1;
/** A falling note swells this much, for this many seconds, as it starts sounding. */
const SOUNDING_SWELL = { scale: 1.15, seconds: 0.3 };

/**
 * Falling notes onto a piano keyboard, drawn on a canvas from a `@pianomg/score-model` score.
 * Call `render(frame)` yourself, or `follow(player)` to redraw every animation frame.
 */
export class PianoRoll {
  readonly score: Score;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly context: DrawingContext;
  private options: Required<Omit<PianoRollOptions, 'colors'>> & { colors: RollColors };
  private size: { width: number; height: number; ratio: number } | undefined;
  private lastFrame: RollFrame = { beat: 0 };
  /** The note each key was lit for last frame, and when a key was last taken over by a new note. */
  private litNotes = new Map<number, string>();
  private retriggered = new Map<number, number>();
  /** Notes of the sounding hands now sounding, and when each began (the page clock, in seconds). */
  private soundingSince = new Map<string, number>();

  /**
   * @param target A canvas, or for tests any drawing context together with its size.
   */
  constructor(
    target: HTMLCanvasElement | { context: DrawingContext; width: number; height: number },
    score: Score,
    options: PianoRollOptions = {},
  ) {
    this.score = score;
    if (isCanvas(target)) {
      const context = target.getContext('2d');
      if (!context) throw new Error('This canvas cannot draw in 2D.');
      this.canvas = target;
      this.context = context;
    } else {
      this.context = target.context;
      this.size = { width: target.width, height: target.height, ratio: 1 };
    }
    this.options = resolveOptions(options);
  }

  /** Change options. Pass `colors` to restyle, for example after a theme change. */
  setOptions(options: PianoRollOptions): void {
    const colors = { ...this.options.colors, ...options.colors };
    this.options = { ...this.options, ...stripUndefined(options), colors };
    this.render(this.lastFrame);
  }

  /** The lowest and highest MIDI numbers drawn. */
  get range(): [number, number] {
    const r = this.options.range;
    if (r === 'full') return [FULL_RANGE[0], FULL_RANGE[1]];
    if (r === 'fit') return fitRange(this.score);
    return [r[0], r[1]];
  }

  /** The keys as currently laid out, in CSS pixels. Useful for hit-testing taps on the keyboard. */
  keys(): KeyRect[] {
    const { width } = this.measure();
    return keyboardLayout(this.range[0], this.range[1], width);
  }

  /** The key under a point in CSS pixels, or null when the point isn't on the keyboard. Black keys win where they overlap. */
  keyAt(x: number, y: number): number | null {
    const { width, height } = this.measure();
    const kbH = this.keyboardHeight(height);
    const kbTop = height - kbH;
    if (kbH <= 0 || y < kbTop || y > height || x < 0 || x > width) return null;
    const keys = keyboardLayout(this.range[0], this.range[1], width);
    if (y <= kbTop + kbH * 0.62) {
      const black = keys.find((k) => k.black && x >= k.x && x < k.x + k.width);
      if (black) return black.midi;
    }
    return keys.find((k) => !k.black && x >= k.x && x < k.x + k.width)?.midi ?? null;
  }

  private keyboardHeight(height: number): number {
    const o = this.options;
    if (o.mode === 'notes') return 0;
    return o.mode === 'keyboard' ? height : Math.min(height, o.keyboardHeight || clamp(height / 5, 48, 140));
  }

  /** Draw one frame. */
  render(frame: RollFrame | number): void {
    const f: RollFrame = typeof frame === 'number' ? { ...this.lastFrame, beat: frame } : frame;
    this.lastFrame = f;
    const { width: W, height: H, ratio } = this.measure();
    if (!W || !H) return;
    const g = this.context;
    const o = this.options;
    const c = o.colors;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = c.background;
    g.fillRect(0, 0, W, H);

    const [low, high] = this.range;
    const keys = keyboardLayout(low, high, W);
    const byMidi = new Map(keys.map((k) => [k.midi, k]));
    const kbH = this.keyboardHeight(H);
    const kbTop = H - kbH;
    const muted = new Set(f.mutedHands ?? []);
    const pos = f.beat;

    if (o.mode !== 'keyboard' && kbTop > 0) {
      const pxPerBeat = kbTop / Math.max(0.5, o.beatsVisible);
      const y = (beat: number) => kbTop - (beat - pos) * pxPerBeat;
      const windowEnd = pos + kbTop / pxPerBeat;

      const repeat = o.repeatLoop && f.loop ? { start: f.loop.start, end: f.loop.end, period: f.loop.end - f.loop.start + Math.max(0, o.loopGap) } : null;
      // Shade the loop (unless only the loop is drawn).
      if (f.loop && !repeat) {
        const top = Math.max(0, y(f.loop.end));
        const bottom = Math.min(kbTop, y(f.loop.start));
        if (bottom > top) {
          g.fillStyle = c.loop;
          g.fillRect(0, top, W, bottom - top);
        }
      }
      // Faint guides at every C, and bar lines with numbers.
      g.fillStyle = c.grid;
      for (const k of keys) if (k.midi % 12 === 0) g.fillRect(Math.round(k.x), 0, 1, kbTop);
      if (o.showBars) {
        g.font = '600 12px system-ui, sans-serif';
        g.textAlign = 'left';
        g.textBaseline = 'bottom';
        for (const [m, at] of this.repeated(this.score.measures.map((m) => ({ ...m, duration: 0 })), repeat, pos, windowEnd)) {
          if (at < pos - 1e-9 || at > windowEnd) continue;
          const yy = Math.round(y(at));
          g.fillStyle = c.grid;
          g.fillRect(0, yy, W, 1);
          g.fillStyle = c.label;
          g.fillText(m.number, 4, yy - 2);
        }
      }
      // Notes: white-key notes first, so notes on black keys stay visible on top.
      const visible = repeat
        ? this.repeated(this.score.notes, repeat, pos, windowEnd).map(([n, at]) => ({ ...n, start: at, duration: Math.min(n.duration, repeat.end - n.start), later: at > n.start + 1e-9 }))
        : notesInWindow(this.score.notes, pos, windowEnd);
      // How the learner's notes went: only on the copy being played now, not those of later times round.
      const marks = f.marks;
      this.trackMarks(marks);
      visible.sort((a, b) => Number(isBlack(byMidi, a)) - Number(isBlack(byMidi, b)));
      this.trackSounding(visible, pos, f.sounding);
      // Perfect notes' gold clouds, behind the notes: each swells out from where its note met the keys, and fades.
      if (marks?.size && !reducedMotion()) {
        const now = clock();
        for (const [id, mark] of marks) {
          if (mark !== 'perfect') continue;
          const since = this.markedSince.get(id);
          const note = since === undefined ? undefined : this.noteById(id);
          const key = note ? byMidi.get(note.pitch.midi) : undefined;
          if (!key || since === undefined) continue;
          const t = (now - since) / GOLD_CLOUD_SECONDS;
          if (t < 0 || t >= 1) continue;
          const cx = key.x + key.width / 2;
          const size = key.width * (1.2 + 3 * t);
          const fade = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
          // Soft rings, faintest outside: a small cloud diffusing.
          for (const [scale, alpha, colour] of [[1, 0.18, '#f2be2a'], [0.66, 0.28, '#f7d35e'], [0.36, 0.4, '#fff1b0']] as const) {
            const d = size * scale;
            g.globalAlpha = alpha * fade;
            g.fillStyle = colour;
            roundRect(g, cx - d / 2, kbTop - d * 0.6, d, d, d / 2);
            g.fill();
          }
        }
        g.globalAlpha = 1;
      }
      for (const n of visible) {
        const key = byMidi.get(n.pitch.midi);
        if (!key) continue;
        const top = y(n.start + n.duration);
        const bottom = y(n.start);
        const h = Math.max(4, bottom - top - 3);
        const inset = key.black ? 0.5 : Math.max(1, key.width * 0.08);
        const x = key.x + inset;
        const w = Math.max(2, key.width - inset * 2);
        g.globalAlpha = muted.has(n.hand) ? 0.25 : 1;
        const mark = (n as { later?: boolean }).later ? undefined : marks?.get(n.id);
        g.fillStyle = mark === 'perfect' ? c.perfect : mark === 'hit' || mark === 'close' ? c.hit : mark === 'missed' ? c.missed : n.hand === 'right' ? c.rightHand : c.leftHand;
        const grow = (Math.max(this.swellOf(n.id), mark ? this.markSwellOf(n.id, mark) : 1) - 1) * w;
        if (n.tap) {
          // A tap (a finger click, a knock: any key): a short ring with a cross, where it sits on the stave, so it
          // doesn't look like a key to hold.
          const d = Math.max(10, Math.min(w + grow, 22));
          const cx = x + w / 2;
          const cy = bottom - d / 2;
          roundRect(g, cx - d / 2, cy - d / 2, d, d, d / 2);
          g.fill();
          g.fillStyle = c.noteText;
          g.font = `700 ${Math.floor(d * 0.75)}px system-ui, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('×', cx, cy + 1);
          g.globalAlpha = 1;
          continue;
        }
        const radius = Math.min(4, w / 3, h / 2);
        const hold = mark && mark !== 'missed' ? f.holds?.get(n.id) : undefined;
        if (hold) {
          // A long note: in its mark's colour while held (the part already held has sunk under the keys); cut off very
          // early, the rest of it turns grey, the held part keeping its colour.
          const markColour = g.fillStyle;
          g.fillStyle = hold.verdict === 'cut' ? c.short : markColour;
          roundRect(g, x - grow / 2, bottom - h, w + grow, h, radius);
          g.fill();
          const heldTo = Math.min(n.start + n.duration, hold.to ?? Math.max(pos, n.start));
          const fillH = Math.max(0, Math.min(h, bottom - y(heldTo)));
          if (fillH > 0) {
            g.fillStyle = markColour;
            roundRect(g, x - grow / 2, bottom - fillH, w + grow, fillH, Math.min(radius, fillH / 2));
            g.fill();
          }
        } else {
          roundRect(g, x - grow / 2, bottom - h, w + grow, h, radius);
          g.fill();
        }
        if (mark === 'perfect' && !hold) {
          // Metallic, as on the sheet music: a lighter sheen down the left, a darker edge down the right.
          const alpha = g.globalAlpha;
          g.globalAlpha = alpha * 0.45;
          g.fillStyle = '#fff6c8';
          g.fillRect(x - grow / 2 + 1, bottom - h + radius, Math.max(1, (w + grow) * 0.28), Math.max(0, h - radius * 2));
          g.fillStyle = '#7a5600';
          g.fillRect(x - grow / 2 + (w + grow) * 0.78, bottom - h + radius, Math.max(1, (w + grow) * 0.2), Math.max(0, h - radius * 2));
          g.globalAlpha = alpha;
        }
        const suggested = o.showFingering && n.fingering[0] === undefined ? o.suggestedFingering?.get(n.id) : undefined;
        const label = noteLabel(n, o.showFingering, o.showNoteNames, suggested);
        if (label && w >= 10 && h >= 14) {
          g.fillStyle = c.noteText;
          if (suggested !== undefined) g.globalAlpha *= 0.8;
          g.font = `${suggested !== undefined ? 'italic ' : ''}700 ${clamp(Math.floor(w * 0.6), 9, 13)}px system-ui, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'bottom';
          g.fillText(label, x + w / 2, bottom - 3);
        }
      }
      g.globalAlpha = 1;
    }

    if (kbH <= 0) return;
    // Keyboard.
    const sounding = this.blink(soundingKeys(this.score.notes, pos));
    const pressed = new Set(f.pressed ?? []);
    const wrong = new Map((f.wrong ?? []).map((w) => [w.midi, w.label ?? '']));
    const hits = new Map((f.hits ?? []).map((h) => [h.midi, h.mark]));
    // A wrong key is shown as wrong, not as pressed; a right one lights gold or green.
    for (const midi of wrong.keys()) pressed.delete(midi);
    for (const midi of hits.keys()) if (!wrong.has(midi)) pressed.delete(midi);
    const whiteH = kbH;
    const blackH = kbH * 0.62;
    for (const k of keys) {
      if (k.black) continue;
      g.fillStyle = c.whiteKey;
      g.fillRect(k.x, kbTop, k.width, whiteH);
      this.lightKey(k, kbTop, whiteH, sounding.get(k.midi), pressed.has(k.midi), muted);
      if (wrong.has(k.midi)) this.wrongKey(k, kbTop, whiteH, wrong.get(k.midi)!);
      else if (hits.has(k.midi)) this.hitKey(k, kbTop, whiteH, hits.get(k.midi)!);
      g.fillStyle = c.keyEdge;
      g.fillRect(Math.round(k.x), kbTop, 1, whiteH);
    }
    for (const k of keys) {
      if (!k.black) continue;
      g.fillStyle = c.blackKey;
      g.fillRect(k.x, kbTop, k.width, blackH);
      this.lightKey(k, kbTop, blackH, sounding.get(k.midi), pressed.has(k.midi), muted);
      if (wrong.has(k.midi)) this.wrongKey(k, kbTop, blackH, wrong.get(k.midi)!);
      else if (hits.has(k.midi)) this.hitKey(k, kbTop, blackH, hits.get(k.midi)!);
    }
    // The line notes fall onto.
    g.fillStyle = c.keyEdge;
    g.fillRect(0, kbTop, W, 2);
    if (o.labelCs) {
      g.fillStyle = c.label;
      g.font = `600 ${clamp(Math.floor((keys.find((k) => !k.black)?.width ?? 12) * 0.5), 8, 12)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      for (const k of keys) {
        if (k.midi % 12 !== 0) continue;
        g.fillText(`C${k.midi / 12 - 1}`, k.x + k.width / 2, H - 4);
      }
    }
  }

  /**
   * With `repeatLoop`: the items that start inside the loop, each paired with where it is drawn on each time round
   * that shows between `from` and `to`. Without a loop to repeat, each item at its own start.
   */
  private repeated<T extends { start: number; duration: number }>(
    items: readonly T[],
    repeat: { start: number; end: number; period: number } | null,
    from: number,
    to: number,
  ): Array<[T, number]> {
    if (!repeat) return items.filter((i) => i.start < to && i.start + Math.max(i.duration, 0.05) > from).map((i) => [i, i.start]);
    const inside = items.filter((i) => i.start >= repeat.start - 1e-9 && i.start < repeat.end - 1e-9);
    const out: Array<[T, number]> = [];
    for (let k = 0; k < 64; k++) {
      const shift = k * repeat.period;
      if (repeat.start + shift > to) break;
      for (const i of inside) {
        const at = i.start + shift;
        const end = at + Math.max(Math.min(i.duration, repeat.end - i.start), 0.05);
        if (at < to && end > from) out.push([i, at]);
      }
    }
    return out;
  }

  /**
   * Redraw from a player's position, hands and loop, each animation frame that something has changed (and at least
   * once a second, for anything else, such as a new size): nothing is redrawn while all is still, to save battery.
   * Returns a function that stops it.
   */
  follow(source: PositionSource, extra?: () => Partial<RollFrame>): () => void {
    let handle = 0;
    let running = true;
    let last = '';
    let drawnAt = 0;
    const frame = () => {
      if (!running) return;
      const settings = source.settings;
      const f: RollFrame = {
        beat: source.position,
        mutedHands: settings?.mutedHands ?? [],
        loop: settings?.loop ?? null,
        ...extra?.(),
      };
      const canvas = (this.context as { canvas?: { width: number; height: number } }).canvas;
      const key = JSON.stringify([
        Math.round(f.beat * 1e4),
        f.mutedHands,
        f.loop,
        f.pressed ? [...f.pressed].sort((a, b) => a - b) : null,
        f.wrong ?? null,
        f.sounding ?? null,
        f.marks ? [...f.marks] : null,
        f.hits ?? null,
        f.holds ? [...f.holds].map(([id, h]) => [id, h.to, h.verdict ?? null]) : null,
        canvas ? [canvas.width, canvas.height] : null,
      ]);
      const now = clock();
      if (key !== last || this.animating(now) || now - drawnAt > 1) {
        last = key;
        drawnAt = now;
        this.render(f);
      }
      handle = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      running = false;
      cancelAnimationFrame(handle);
    };
  }

  /** Whether a swell or a key's blink is under way, which needs redrawing even when nothing else changes. */
  private animating(now: number): boolean {
    for (const since of this.soundingSince.values()) if (now - since < SOUNDING_SWELL.seconds) return true;
    for (const at of this.retriggered.values()) if (now - at < RETRIGGER_BLINK) return true;
    for (const since of this.markedSince.values()) if (now - since < GOLD_CLOUD_SECONDS) return true;
    return false;
  }

  /** When each sounding note of the `sounding` hands began to sound, for its swell. Notes no longer sounding drop out. */
  private trackSounding(notes: readonly NoteEvent[], pos: number, hands: readonly Hand[] | undefined): void {
    const now = clock();
    const still = new Map<string, number>();
    if (hands?.length && !reducedMotion()) {
      for (const n of notes) {
        if (!hands.includes(n.hand) || n.start > pos + 1e-9 || n.start + n.duration <= pos) continue;
        // A note already under way when first seen (after a jump) doesn't swell.
        const since = this.soundingSince.get(n.id) ?? (pos - n.start < 0.25 ? now : -Infinity);
        still.set(n.id, since);
      }
    }
    this.soundingSince = still;
  }

  /** How wide a falling note is drawn now, as a multiple of its width: a quick swell as it starts sounding. */
  private swellOf(id: string): number {
    const since = this.soundingSince.get(id);
    if (since === undefined) return 1;
    const t = (clock() - since) / SOUNDING_SWELL.seconds;
    return t >= 1 || t < 0 ? 1 : 1 + (SOUNDING_SWELL.scale - 1) * Math.sin(Math.PI * t);
  }

  /**
   * When a key goes straight from one note to the next on the same key (in Wait mode the position
   * jumps from step to step), leave it dark for a moment so the new press can be seen.
   */
  private blink(sounding: Map<number, NoteEvent>): Map<number, NoteEvent> {
    const now = clock();
    const shown = new Map(sounding);
    for (const [midi, note] of sounding) {
      const before = this.litNotes.get(midi);
      if (before !== undefined && before !== note.id) this.retriggered.set(midi, now);
      const at = this.retriggered.get(midi);
      if (at !== undefined && now - at < RETRIGGER_BLINK) shown.delete(midi);
    }
    this.litNotes = new Map([...sounding].map(([midi, n]) => [midi, n.id]));
    return shown;
  }

  private lightKey(k: KeyRect, top: number, h: number, note: NoteEvent | undefined, pressed: boolean, muted: Set<Hand>) {
    const g = this.context;
    const c = this.options.colors;
    if (note) {
      g.globalAlpha = muted.has(note.hand) ? 0.3 : 1;
      g.fillStyle = note.hand === 'right' ? c.rightHand : c.leftHand;
      g.fillRect(k.x + 1, top + 2, k.width - 2, h - 2);
      g.globalAlpha = 1;
    }
    if (pressed) {
      // A neutral dot with a light ring, readable on white, black and lit keys: green is kept for "right".
      g.fillStyle = c.pressed;
      const d = Math.min(k.width * 0.7, 14);
      roundRect(g, k.x + (k.width - d) / 2, top + h - d - (k.black ? 4 : 18), d, d, d / 2);
      g.fill();
      g.strokeStyle = c.whiteKey;
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  /** A key just played right: gold for perfect, green otherwise. */
  private hitKey(k: KeyRect, top: number, h: number, mark: 'perfect' | 'hit') {
    const g = this.context;
    const c = this.options.colors;
    g.fillStyle = mark === 'perfect' ? c.perfect : c.hit;
    g.fillRect(k.x + 1, top + 2, k.width - 2, h - 2);
  }

  /** A score note by its id. */
  private noteById(id: string): NoteEvent | undefined {
    if (!this.byId) this.byId = new Map(this.score.notes.map((n) => [n.id, n]));
    return this.byId.get(id);
  }
  private byId: Map<string, NoteEvent> | null = null;

  /** When each marked note was first seen marked, for its swell. */
  private markedSince = new Map<string, number>();

  private trackMarks(marks: ReadonlyMap<string, RollMark> | undefined): void {
    if (!marks?.size) {
      if (this.markedSince.size) this.markedSince.clear();
      return;
    }
    const now = clock();
    for (const id of this.markedSince.keys()) if (!marks.has(id)) this.markedSince.delete(id);
    for (const id of marks.keys()) if (!this.markedSince.has(id)) this.markedSince.set(id, reducedMotion() ? -Infinity : now);
  }

  /** How wide a note is drawn as it is marked, as a multiple of its width: a quick swell, as on the sheet music. */
  private markSwellOf(id: string, mark: RollMark): number {
    if (mark === 'missed') return 1;
    const since = this.markedSince.get(id);
    if (since === undefined) return 1;
    const s = MARK_SWELL[mark];
    const t = (clock() - since) / s.seconds;
    return t >= 1 || t < 0 ? 1 : 1 + (s.scale - 1) * Math.sin(Math.PI * t);
  }

  private wrongKey(k: KeyRect, top: number, h: number, label: string) {
    const g = this.context;
    const c = this.options.colors;
    g.fillStyle = c.wrong;
    g.fillRect(k.x + 1, top + 2, k.width - 2, h - 2);
    if (!label) return;
    // The label sits above the C labels on white keys, and near the bottom of black keys.
    const size = clamp(Math.floor(k.width * (k.black ? 0.75 : 0.55)), 8, 14);
    g.fillStyle = c.noteText;
    g.font = `700 ${size}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText(label, k.x + k.width / 2, top + h - (k.black ? 4 : 18));
  }

  private measure(): { width: number; height: number; ratio: number } {
    const canvas = this.canvas;
    if (!canvas) return this.size!;
    const ratio = globalThis.devicePixelRatio || 1;
    // A hidden canvas has no size on the page: leave it alone (nothing to draw). Falling back to its pixel size here
    // made it grow by the screen's pixel ratio every frame on phones and tablets, until drawing it froze the page.
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return { width: 0, height: 0, ratio };
    const pw = Math.round(width * ratio);
    const ph = Math.round(height * ratio);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return { width, height, ratio };
  }
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clock(): number {
  return (globalThis.performance?.now() ?? Date.now()) / 1000;
}

function noteLabel(n: NoteEvent, fingering: boolean, names: boolean, suggested?: number): string {
  const parts: string[] = [];
  if (names) parts.push(`${NOTE_NAMES[n.pitch.midi % 12]!.replace('#', '♯')}`);
  const finger = n.fingering[0] ?? suggested;
  if (fingering && finger !== undefined) parts.push(String(finger));
  return parts.join(' ');
}

function isBlack(byMidi: Map<number, KeyRect>, n: NoteEvent): boolean {
  return byMidi.get(n.pitch.midi)?.black ?? false;
}

function roundRect(g: DrawingContext, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function isCanvas(t: unknown): t is HTMLCanvasElement {
  return typeof (t as HTMLCanvasElement).getContext === 'function';
}

function resolveOptions(options: PianoRollOptions) {
  return {
    mode: options.mode ?? 'falling',
    range: options.range ?? 'fit',
    beatsVisible: options.beatsVisible ?? 8,
    keyboardHeight: options.keyboardHeight ?? 0,
    showFingering: options.showFingering ?? true,
    showNoteNames: options.showNoteNames ?? false,
    suggestedFingering: options.suggestedFingering ?? null,
    labelCs: options.labelCs ?? true,
    showBars: options.showBars ?? true,
    repeatLoop: options.repeatLoop ?? false,
    loopGap: options.loopGap ?? 0,
    colors: { ...DEFAULT_COLORS, ...options.colors },
  } satisfies Required<Omit<PianoRollOptions, 'colors'>> & { colors: RollColors };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && k !== 'colors')) as Partial<T>;
}
