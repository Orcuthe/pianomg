import { DrillSession, parseNote, type DrillItem, type DrillNote, type DrillSettings, type DrillSummary, type ItemResult, type WrongKey } from '@pianomg/drill-engine';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { GrandStave } from './stave.js';

const now = () => performance.now() / 1000;

/**
 * How a drill speaks and what it shows besides the stave: plain for the practice room, smithing
 * for the Forge. Each returns the line to show, or undefined for the plain one.
 */
export interface DrillTheme {
  prompt?(item: DrillItem, index: number): string | undefined;
  hit?(noteIndex: number, item: DrillItem): void;
  wrong?(w: WrongKey & { retriesLeft: number }): string | undefined;
  fizzle?(): string | undefined;
  /** On the beat: a note of a run missed its beat and was passed over. */
  lapse?(noteIndex: number, item: DrillItem): string | undefined;
  itemDone?(r: ItemResult): string | undefined;
  /** Each frame while asking: how much of the time limit is left, 0 to 1, or null when untimed. */
  tick?(share: number | null): void;
  /**
   * A gentler clock: the bar still shows the time left, but cools from bright orange to a dull red,
   * with no sudden change of colour near the end.
   */
  calmClock?: boolean;
}

export interface DrillRun {
  title: string;
  settings: DrillSettings;
  landmarks: boolean;
  theme?: DrillTheme;
  /** Beats of count-in before the first note, a second apart: for anything against the clock. */
  countIn?: number;
  onFinished(summary: DrillSummary, results: readonly ItemResult[]): void;
}

interface Elements {
  title: HTMLElement;
  progress: HTMLElement;
  feedback: HTMLElement;
  heat: HTMLElement;
  heatFill: HTMLElement;
  /** A big number over the stave for the count-in. */
  countIn: HTMLElement;
}

/** Runs one drill on the drill screen: the stave, the keyboard strip, feedback and the clock. */
export class DrillView {
  private session: DrillSession | null = null;
  private view: { item: DrillItem | null; noteIndex: number; wrong: DrillNote | null; reveal: boolean } = { item: null, noteIndex: 0, wrong: null, reveal: false };
  private landmarks = true;
  private pending: ReturnType<typeof setTimeout> | undefined;
  private theme: DrillTheme = {};

  constructor(
    private readonly stave: GrandStave,
    private readonly strip: KeyStrip,
    private readonly inputs: Inputs,
    private readonly el: Elements,
  ) {
    const frame = () => {
      const s = this.session;
      if (s?.state === 'asking') {
        s.tick(now());
        const left = s.timeLeft(now());
        const limit = s.asking?.limit;
        // On the beat a note can be played early, before its time has started: keep to 0 to 1.
        const share = left !== null && limit ? Math.min(1, left / limit) : null;
        if (share !== null) {
          this.el.heatFill.style.width = `${share * 100}%`;
          if (this.theme.calmClock) {
            // Bright orange metal (hue 34) slowly cooling to deep red (hue 8).
            const hue = 8 + 26 * share;
            const light = 38 + 16 * share;
            this.el.heatFill.style.background = `hsl(${hue.toFixed(0)} 90% ${light.toFixed(0)}%)`;
          } else {
            this.el.heatFill.style.background = '';
            this.el.heatFill.dataset.cool = share < 0.33 ? '1' : '';
          }
        }
        this.theme.tick?.(share);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** The notes being asked now (for automated tests), or null. */
  get asking(): { midis: number[]; noteIndex: number } | null {
    const a = this.session?.asking;
    return a ? { midis: a.item.notes.map((n) => n.pitch.midi), noteIndex: a.noteIndex } : null;
  }

  heard(note: PlayedKey): void {
    this.session?.heard(note);
  }

  draw(): void {
    this.stave.render({ ...this.view, landmarks: this.landmarks, clarity: this.clarity, key: this.session?.settings.key ?? 0 });
    this.strip.draw();
  }

  /** A potion of clarity: every landmark lit, the Cs too, even in a dark quench; off puts it back. */
  setClarity(on: boolean): void {
    this.clarity = on;
    this.landmarks = on || this.runLandmarks;
    this.draw();
  }
  private runLandmarks = true;
  private clarity = false;

  stop(): void {
    clearTimeout(this.pending);
    this.el.countIn.hidden = true;
    this.session?.finish(now());
  }

  /** Leave without finishing, for example to go home: nothing is recorded as finished. */
  abandon(): void {
    clearTimeout(this.pending);
    this.el.countIn.hidden = true;
    this.session = null;
  }

  say(text: string, tone: 'good' | 'bad' | 'plain' = 'plain') {
    this.el.feedback.textContent = text;
    this.el.feedback.dataset.tone = tone;
  }

  run(run: DrillRun): void {
    clearTimeout(this.pending);
    this.theme = run.theme ?? {};
    this.landmarks = run.landmarks;
    this.runLandmarks = run.landmarks;
    this.clarity = false;
    this.strip.fit(run.settings.pool.map((n) => n.pitch.midi));
    const total = run.settings.end?.items;
    const s = new DrillSession(run.settings);
    this.session = s;
    this.el.title.textContent = run.title;
    const theme = this.theme;

    s.on('prompt', ({ item, index, limit }) => {
      this.view = { item, noteIndex: 0, wrong: null, reveal: false };
      this.strip.clear();
      this.draw();
      this.inputs.expect(item.notes.map((n) => n.pitch.midi));
      this.el.progress.textContent = total ? `${index + 1} of ${total}` : `${index + 1}`;
      this.el.countIn.hidden = true;
      this.el.heat.hidden = limit === null;
      this.el.heat.style.visibility = '';
      this.say(theme.prompt?.(item, index) ?? (item.notes.length > 1 ? (item.shape === 'chord' ? 'Play these together.' : 'Play these left to right.') : ''));
    });
    s.on('hit', ({ item, noteIndex, note }) => {
      this.strip.mark(note.pitch.midi, 'right');
      this.view.wrong = null;
      this.view.noteIndex = item.shape === 'chord' ? item.notes.length : noteIndex + 1;
      this.draw();
      theme.hit?.(noteIndex, item);
      if (this.view.noteIndex < item.notes.length) this.inputs.expect([item.notes[this.view.noteIndex]!.pitch.midi]);
    });
    s.on('wrong', (w) => {
      this.strip.mark(w.midi, 'wrong');
      this.view.wrong = parseNote(w.played);
      this.draw();
      this.say(theme.wrong?.(w) ?? (w.retriesLeft > 0 ? `That was ${w.played}. Try again.` : `That was ${w.played}.`), 'bad');
    });
    s.on('lapse', ({ item, noteIndex, note }) => {
      this.strip.mark(note.pitch.midi, 'answer');
      this.view.wrong = null;
      this.view.noteIndex = noteIndex + 1;
      this.draw();
      this.say(theme.lapse?.(noteIndex, item) ?? `Missed the beat: that was ${note.pitch.name}. Keep going!`, 'bad');
      if (this.view.noteIndex < item.notes.length) this.inputs.expect([item.notes[this.view.noteIndex]!.pitch.midi]);
    });
    s.on('fizzle', () => this.say(theme.fizzle?.() ?? 'Too quick! Read the note first, then play.', 'bad'));
    s.on('itemDone', (r) => {
      if (r.outcome === 'missed' || r.outcome === 'timeout') {
        this.view.reveal = true;
        this.view.wrong = null;
        for (const n of r.notes) if (!n.correct) this.strip.mark(n.note.pitch.midi, 'answer');
        this.draw();
      }
      const reaction = r.notes[r.notes.length - 1]?.reaction;
      const plain: Record<typeof r.outcome, string> = {
        clean: reaction !== null && reaction !== undefined && r.notes.length === 1 ? `Yes! ${reaction.toFixed(1)} s` : 'Yes!',
        recovered: 'Found it.',
        missed: 'Here it is, in green.',
        timeout: 'Out of time. Here it is, in green.',
      };
      this.say(theme.itemDone?.(r) ?? plain[r.outcome], r.outcome === 'clean' || r.outcome === 'recovered' ? 'good' : 'bad');
      // Emptied, not hidden: hiding it would jump the music up and down between notes.
      this.el.heat.style.visibility = 'hidden';
      this.pending = setTimeout(() => s.next(now()), r.outcome === 'clean' ? 700 : 1600);
    });
    s.on('finished', (summary) => {
      if (this.session !== s) return;
      run.onFinished(summary, s.results);
    });

    // A count-in before anything against the clock: the stave stays empty until the first note.
    const count = run.countIn ?? 0;
    if (count > 0) {
      // A clean stave to count in over: nothing left from the last round.
      this.view = { item: null, noteIndex: 0, wrong: null, reveal: false };
      this.strip.clear();
      this.draw();
      this.el.heat.hidden = false;
      this.el.heat.style.visibility = 'hidden';
      let left = count;
      const tick = () => {
        if (this.session !== s) return;
        if (left === 0) {
          this.el.countIn.hidden = true;
          s.start(now());
          return;
        }
        this.say('Get ready…');
        // A fresh element each beat, so its pop plays again.
        const big = document.createElement('span');
        big.textContent = `${left}`;
        this.el.countIn.replaceChildren(big);
        this.el.countIn.hidden = false;
        left--;
        this.pending = setTimeout(tick, 1000);
      };
      tick();
    } else s.start(now());
  }
}
