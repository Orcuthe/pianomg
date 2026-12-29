import { BackingSynth } from '@pianomg/accompaniment';
import { BEATS, judgeTap, scoreRhythm, strayTaps, tapWindows, type RhythmScore, type TapResult, type Tune, type TuneNote } from '@pianomg/keyquest-core';
import type { GolemScene } from './golemart.js';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { ScoreStrip } from './scorestrip.js';

const now = () => performance.now() / 1000;

export interface RhythmOutcome {
  score: RhythmScore;
  /** False when stopped part-way. */
  completed: boolean;
}

interface Elements {
  title: HTMLElement;
  progress: HTMLElement;
  feedback: HTMLElement;
  /** The beat counter: the beat now lit, the beats with a note to tap ringed gold. */
  beats: HTMLElement;
}

/**
 * Plays a round in the Golem Yard: a bar's count-in, then the war drum on every beat while the
 * rhythm scrolls by. Any key is a stomp. Each note is judged once its window has passed; a tap in
 * nobody's window is a stray. In the silent bars the drum stops, and the beat counter goes dark
 * too, so the child keeps the beat alone.
 */
export class RhythmRun {
  private ctx: AudioContext | null = null;
  private synth: BackingSynth | null = null;
  private bus: GainNode | null = null;
  private taps: number[] = [];
  private due: number[] = [];
  private running = false;
  private stopping = false;
  private latency = 0;
  private finish: (() => void) | null = null;

  constructor(
    private readonly strip: ScoreStrip,
    private readonly scene: GolemScene,
    private readonly keys: KeyStrip,
    private readonly inputs: Inputs,
    private readonly el: Elements,
  ) {}

  get active(): boolean {
    return this.running;
  }

  /** The notes to tap, with when each is due on the page clock (for automated tests). */
  upcoming: number[] = [];

  heardKey(note: PlayedKey): void {
    if (!this.running || note.type !== 'on') return;
    const t = note.time - this.latency;
    this.taps.push(t);
    const due = this.due;
    const near = due.some((d, i) => {
      const w = tapWindows(due, i);
      return t >= d - w.early && t <= d + w.late;
    });
    // Before the first note (the count-in), taps are just counting along.
    const started = due.length > 0 && t >= due[0]! - 0.3;
    this.strip.tap(near || !started ? 'right' : 'wrong');
    if (started && !near) {
      this.scene.flicker();
      this.el.feedback.textContent = 'The golem stumbles: only play where a note starts. Rests and long notes: wait.';
      this.el.feedback.dataset.tone = 'bad';
    }
    this.keys.mark(note.midi, 'right');
    setTimeout(() => this.keys.mark(note.midi, null), 200);
  }

  stop(): void {
    this.stopping = true;
    this.finish?.();
  }

  leave(): void {
    if (this.running) this.stop();
  }

  private audio(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return this.ctx;
    }
    const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor({ latencyHint: 'interactive' });
    return this.ctx;
  }

  private silence(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    this.synth?.stopAll();
    this.synth = null;
    this.bus = null;
    if (!ctx || !bus) return;
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    setTimeout(() => bus.disconnect(), 200);
  }

  run(opts: { title: string; tune: Tune; tempo: number; latency: number; silent?: ReadonlySet<number>; onFinished(outcome: RhythmOutcome): void }): void {
    const ctx = this.audio();
    this.silence();
    if (ctx) {
      this.bus = ctx.createGain();
      this.bus.connect(ctx.destination);
      this.synth = new BackingSynth(ctx, { volume: 0.6, destination: this.bus });
    }
    const { tune, tempo } = opts;
    const silent = opts.silent ?? new Set<number>();
    this.latency = opts.latency;
    this.taps = [];
    this.stopping = false;
    this.running = true;
    const beat = 60 / tempo;
    const toTap = tune.notes.filter((n) => n.child);
    const bars = tune.chords.length;
    this.el.title.textContent = opts.title;
    this.el.progress.textContent = `0 of ${toTap.length}`;
    this.el.feedback.textContent = silent.size
      ? 'Count along with the drum. When it falls silent, keep the beat yourself: the golem is counting on you.'
      : 'Count along with the drum, then play each note as it starts, on any key.';
    this.el.feedback.dataset.tone = 'plain';
    this.strip.start(tune, { rhythm: true });
    this.scene.start(toTap.length);
    this.keys.clear();

    const lead = 0.6;
    const countIn = BEATS * beat;
    const audioStart = (ctx?.currentTime ?? 0) + lead + countIn;
    const outLatency = ctx ? ctx.outputLatency || ctx.baseLatency || 0 : 0;
    const pageStart = now() + lead + countIn + outLatency;
    const pageAt = (n: Pick<TuneNote, 'bar' | 'beat'>) => pageStart + (n.bar * BEATS + n.beat) * beat;
    this.due = toTap.map(pageAt);
    this.upcoming = [...this.due];

    if (this.synth) {
      const click = (at: number, first: boolean, soft = false) =>
        this.synth!.play({ sound: first ? 'kick' : 'hat', part: 'drums', midi: [], velocity: soft ? 0.5 : first ? 0.8 : 0.9, time: at, duration: 0.1 });
      for (let i = 0; i < BEATS; i++) click(audioStart - countIn + i * beat, i === 0);
      for (let b = 0; b < bars * BEATS; b++) if (!silent.has(Math.floor(b / BEATS))) click(audioStart + b * beat, b % BEATS === 0, true);
    }

    const results: Array<{ result: TapResult; offset: number | null }> = [];
    const inSilence = toTap.map((n) => silent.has(n.bar));
    const score = (upTo: number) => scoreRhythm(results, strayTaps(this.due.slice(0, upTo), this.taps, used), inSilence.slice(0, upTo));
    const used = new Set<number>();
    let next = 0;
    const end = pageStart + bars * BEATS * beat + 0.2;

    const done = (completed: boolean) => {
      if (!this.running) return;
      this.running = false;
      this.finish = null;
      if (completed) setTimeout(() => !this.running && this.silence(), 800);
      else this.silence();
      opts.onFinished({ score: scoreRhythm(results, strayTaps(this.due, this.taps, used), inSilence), completed });
    };
    this.finish = () => done(false);

    const dots = Array.from({ length: BEATS }, (_, i) => {
      const d = document.createElement('span');
      d.textContent = `${i + 1}`;
      return d;
    });
    this.el.beats.replaceChildren(...dots);
    let shown = '';
    let quiet = false;
    const showBeat = (bar: number, b: number | null) => {
      const key = `${bar}:${b}`;
      if (key === shown) return;
      shown = key;
      const hush = bar >= 0 && silent.has(bar);
      if (hush !== quiet) {
        quiet = hush;
        this.scene.quiet(hush);
        this.el.beats.classList.toggle('quiet', hush);
        if (hush) {
          this.el.feedback.textContent = 'The drum falls silent: keep the beat!';
          this.el.feedback.dataset.tone = 'plain';
        }
      }
      if (!hush && b !== null) this.scene.beat();
      const mine = new Set(toTap.filter((n) => n.bar === bar).map((n) => Math.floor(n.beat)));
      dots.forEach((d, i) => {
        d.classList.toggle('child', bar >= 0 && mine.has(i));
        // No lit beat while the drum is silent: the child keeps the count.
        d.classList.toggle('now', b === i && !hush);
      });
    };

    const frame = () => {
      if (!this.running) {
        showBeat(-1, null);
        this.scene.quiet(false);
        this.el.beats.classList.remove('quiet');
        return;
      }
      const t = now();
      const beats = (t - pageStart) / beat;
      if (beats >= -BEATS) {
        const whole = Math.floor(beats);
        const bar = beats < 0 ? -1 : Math.min(bars - 1, Math.floor(whole / BEATS));
        showBeat(bar, ((whole % BEATS) + BEATS) % BEATS);
      }
      if (beats >= 0) {
        const bar = Math.min(bars - 1, Math.floor(beats / BEATS));
        this.strip.at(bar, Math.min(BEATS, beats - bar * BEATS));
      } else {
        this.strip.at(0, 0);
        const count = Math.ceil(-beats);
        if (count <= BEATS) this.el.feedback.textContent = `${BEATS + 1 - count}…`;
      }
      while (next < toTap.length && t > this.due[next]! + tapWindows(this.due, next).late) {
        const judged = judgeTap(this.due, next, this.taps, used);
        results.push(judged);
        this.strip.mark(toTap[next]!, judged.result);
        this.scene.light(next, judged.result);
        this.say(judged.result, judged.offset);
        next++;
        this.el.progress.textContent = `${next} of ${toTap.length} · ${'★'.repeat(score(next).stars)}`;
      }
      if (t >= end && next >= toTap.length) {
        done(!this.stopping);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private say(result: TapResult, offset: number | null) {
    const words: Record<TapResult, string> = {
      sure: 'Right on time! A stone goes into the wall.',
      wobble: offset !== null && offset < 0 ? 'A little early: wait for it.' : 'A little late: be ready for it.',
      missed: 'Missed one: a gap in the wall.',
    };
    this.el.feedback.textContent = words[result];
    this.el.feedback.dataset.tone = result === 'sure' ? 'good' : result === 'wobble' ? 'plain' : 'bad';
  }
}
