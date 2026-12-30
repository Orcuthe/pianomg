import { DrillSession, parseNote, type DrillItem, type DrillNote, type DrillSummary, type ItemResult } from '@pianomg/drill-engine';
import { DASH_HINT_AFTER, DASH_LENGTH, DASH_PENALTY, dashDrill, dashHint, scoreDash, type DashScore, dashPace } from '@pianomg/keyquest-core';
import type { StatsBook, DrillSettings } from '@pianomg/drill-engine';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { GrandStave } from './stave.js';

const now = () => performance.now() / 1000;
/** Seconds the found note shows in green before the next one: short, and not on the clock. */
const NEXT_AFTER = 0.25;

export interface DashOutcome {
  score: DashScore;
  results: readonly ItemResult[];
  summary: DrillSummary;
  /** False when the player stopped part-way. */
  completed: boolean;
}

interface Elements {
  title: HTMLElement;
  progress: HTMLElement;
  feedback: HTMLElement;
  stave: HTMLElement;
  clock: HTMLElement;
  /** The track: a runner that moves a stone along for each note found. */
  track: HTMLElement;
}

/**
 * Runs one Key Dash on the stave: a note at a time, straight on to the next when it is found,
 * with a running clock. Wrong keys make the note blink and add a penalty; hints, when on,
 * show the nearest landmark after a few seconds or straight after a wrong key.
 */
export class DashRun {
  private session: DrillSession | null = null;
  /** The key the dash is in: its signature on the stave. */
  private key = 0;
  private frame: { item: DrillItem | null; noteIndex: number; wrong: DrillNote | null; reveal: boolean; hint: DrillNote | null } = {
    item: null,
    noteIndex: 0,
    wrong: null,
    reveal: false,
    hint: null,
  };
  private hints = false;
  private banked = 0;
  private promptAt: number | null = null;
  private pending: ReturnType<typeof setTimeout> | undefined;
  private blinkTimer: ReturnType<typeof setTimeout> | undefined;
  private stopping = false;

  constructor(
    private readonly staveView: GrandStave,
    private readonly strip: KeyStrip,
    private readonly inputs: Inputs,
    private readonly el: Elements,
  ) {
    const tick = () => {
      if (this.session && this.session.state !== 'finished') {
        const t = now();
        const running = this.promptAt === null ? 0 : t - this.promptAt;
        this.el.clock.textContent = (this.banked + running).toFixed(1);
        if (this.hints && !this.frame.hint && this.promptAt !== null && running >= DASH_HINT_AFTER) this.showHint();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  get active(): boolean {
    return !!this.session && this.session.state !== 'finished';
  }

  /** The note being asked now (for automated tests), or null. */
  get asking(): { midis: number[]; noteIndex: number } | null {
    const a = this.session?.asking;
    return a ? { midis: a.item.notes.map((n) => n.pitch.midi), noteIndex: a.noteIndex } : null;
  }

  heard(note: PlayedKey): void {
    this.session?.heard(note);
  }

  draw(): void {
    this.staveView.render({ ...this.frame, landmarks: false, key: this.key });
    this.strip.draw();
  }

  stop(): void {
    this.stopping = true;
    clearTimeout(this.pending);
    this.session?.finish(now());
  }

  private say(text: string, tone: 'good' | 'bad' | 'plain' = 'plain') {
    this.el.feedback.textContent = text;
    this.el.feedback.dataset.tone = tone;
  }

  private showHint() {
    const note = this.frame.item?.notes[0];
    const hint = note ? dashHint(note) : null;
    if (!hint) return;
    this.frame.hint = hint;
    this.draw();
    const name = hint.pitch.name === 'C4' ? 'middle C' : `${hint.clef} ${hint.pitch.name.replace(/\d/, '')}`;
    this.say(`Hint: the gold note is ${name}. Count from there.`);
  }

  private blink() {
    const host = this.el.stave;
    host.classList.remove('blink');
    void host.offsetWidth;
    host.classList.add('blink');
    clearTimeout(this.blinkTimer);
    this.blinkTimer = setTimeout(() => host.classList.remove('blink'), 600);
  }

  /** Lay out the track's stones and put the runner at the start. */
  private resetTrack() {
    const track = this.el.track;
    track.replaceChildren();
    for (let i = 0; i < DASH_LENGTH; i++) {
      const stone = document.createElement('i');
      stone.className = 'stone';
      track.append(stone);
    }
    const runner = document.createElement('b');
    runner.className = 'runner';
    runner.innerHTML = RUNNER;
    track.append(runner);
    this.moveRunner(0);
  }

  private moveRunner(done: number, slipped = false) {
    const stones = this.el.track.querySelectorAll<HTMLElement>('.stone');
    stones.forEach((s, i) => {
      s.dataset.state = i < done ? 'done' : '';
    });
    if (slipped && done > 0) stones[done - 1]!.dataset.state = 'slip';
    const runner = this.el.track.querySelector<HTMLElement>('.runner')!;
    runner.style.left = `calc(${(done / DASH_LENGTH) * 100}% - ${(done / DASH_LENGTH) * 34}px)`;
    runner.classList.toggle('running', done > 0 && done < DASH_LENGTH);
  }

  run(opts: { title: string; pool: readonly DrillNote[]; stats: StatsBook; hints: boolean; key?: number; withRules(s: DrillSettings): DrillSettings; onFinished(outcome: DashOutcome): void }): void {
    clearTimeout(this.pending);
    this.stopping = false;
    this.hints = opts.hints;
    this.key = opts.key ?? 0;
    this.banked = 0;
    this.promptAt = null;
    this.strip.fit(opts.pool.map((n) => n.pitch.midi));
    this.el.title.textContent = opts.title;
    this.el.clock.textContent = '0.0';
    this.resetTrack();
    this.say('Ready… play each note as soon as you see it.');
    const s = new DrillSession(opts.withRules(dashDrill(opts.pool, opts.stats, this.key)));
    this.session = s;
    let wrongHere = 0;

    s.on('prompt', ({ item, index, time }) => {
      this.frame = { item, noteIndex: 0, wrong: null, reveal: false, hint: null };
      this.promptAt = time;
      wrongHere = 0;
      this.strip.clear();
      this.draw();
      this.inputs.expect(item.notes.map((n) => n.pitch.midi));
      // The pace so far, and the stars it's heading for.
      const pace = dashPace(this.banked, index);
      this.el.progress.textContent = `${index + 1} of ${DASH_LENGTH}${pace ? ` · ${pace}` : ''}`;
      if (index > 0) this.say('');
    });
    s.on('hit', ({ note, reaction }) => {
      this.strip.mark(note.pitch.midi, 'right');
      this.banked += reaction + wrongHere * DASH_PENALTY;
      this.promptAt = null;
      this.el.clock.textContent = this.banked.toFixed(1);
      this.frame.noteIndex = 1;
      this.frame.wrong = null;
      this.frame.hint = null;
      this.draw();
    });
    s.on('wrong', (w) => {
      wrongHere++;
      this.strip.mark(w.midi, 'wrong');
      this.frame.wrong = parseNote(w.played);
      this.draw();
      this.blink();
      this.say(`That was ${w.played}. +${DASH_PENALTY} s`, 'bad');
      if (this.hints && !this.frame.hint) this.showHint();
      // The penalty shows on the clock at once.
      if (this.promptAt !== null) this.promptAt -= DASH_PENALTY;
    });
    s.on('itemDone', (r) => {
      this.moveRunner(r.index + 1, r.outcome !== 'clean');
      this.say(r.outcome === 'clean' ? 'Yes!' : 'Found it.', 'good');
      this.pending = setTimeout(() => s.next(now()), NEXT_AFTER * 1000);
    });
    s.on('finished', (summary) => {
      if (this.session !== s) return;
      clearTimeout(this.pending);
      const results = [...s.results];
      const score = scoreDash(results);
      opts.onFinished({ score, results, summary, completed: !this.stopping && results.length >= DASH_LENGTH });
    });

    // A moment to get ready, then the first note; the clock starts with it.
    this.frame = { item: null, noteIndex: 0, wrong: null, reveal: false, hint: null };
    this.draw();
    this.pending = setTimeout(() => {
      if (this.session === s) s.start(now());
    }, 1200);
  }
}

/** The runner: a messenger in a hood with a pennant, side on. */
export const RUNNER = `<svg viewBox="0 0 34 40" aria-hidden="true">
<path d="M8 6 L8 30" stroke="#6b4a2b" stroke-width="2"/>
<path d="M8 6 L2 9 L8 12 Z" fill="#d2a12a"/>
<g class="legs" stroke="#3d434d" stroke-width="3" stroke-linecap="round"><path class="leg a" d="M19 27 L15 37"/><path class="leg b" d="M19 27 L24 37"/></g>
<path d="M13 28 Q12 16 19 13 Q26 16 25 28 Z" fill="#3b48d1"/>
<circle cx="20" cy="10" r="5.2" fill="#f1c9a0"/>
<path d="M14.5 11 Q14 3 20 3.6 Q25.5 4 25.4 9 Q22 6 18 8 Z" fill="#2a3399"/>
<circle cx="22.4" cy="9.6" r="0.9" fill="#16161d"/>
</svg>`;
