import { BackingSynth } from '@pianomg/accompaniment';
import { BEATS, STEP_WINDOWS, judgeStep, scoreJourney, type Heard, type JourneyScore, type RouteId, type StepResult, type Tune, type TuneNote } from '@pianomg/keyquest-core';
import type { Inputs, PlayedKey } from './inputs.js';
/** The picture above the music: a stone per note and the traveller (quest crossings, later), or the cart on its rails (the Mine Rails). */
export interface TrackScene {
  start(id: string, steps: number): void;
  step(i: number, result: StepResult): void;
  arrive(): void;
}
import type { KeyStrip } from './keys.js';
import type { ScoreStrip } from './scorestrip.js';

const now = () => performance.now() / 1000;

export interface JourneyOutcome {
  score: JourneyScore;
  steps: Array<{ note: TuneNote; result: StepResult; offset: number | null }>;
  /** False when stopped part-way. */
  completed: boolean;
}

interface Elements {
  title: HTMLElement;
  progress: HTMLElement;
  feedback: HTMLElement;
  /** A counter for the bar's beats: the beat now lit, the beats the child plays on ringed gold. */
  beats: HTMLElement;
}

/**
 * Plays a journey: a bar's count-in, then the tune with its backing, the child's notes left out
 * for them to play. Each of their notes is judged once its window has passed. With the microphone,
 * the backing is drums only and the app's own notes are muffled for the listener, so the speaker
 * isn't heard as the child.
 */
export class TrackRun {
  private ctx: AudioContext | null = null;
  private synth: BackingSynth | null = null;
  /** This journey's sound: everything it schedules goes through here, so cutting it silences the lot. */
  private out: GainNode | null = null;
  private heard: Heard[] = [];
  private running = false;
  private stopping = false;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private latency = 0;
  private octaves = false;
  private hook = false;
  private mine = false;
  /** The child's next note, to colour a key's mark on the music. */
  private expected: number | null = null;

  constructor(
    private readonly strip: ScoreStrip,
    private readonly scene: TrackScene,
    private readonly keys: KeyStrip,
    private readonly inputs: Inputs,
    private readonly el: Elements,
  ) {}

  get active(): boolean {
    return this.running;
  }

  /** The child's notes still to come, with when each is due on the page clock (for automated tests). */
  upcoming: Array<{ midi: number; due: number }> = [];

  heardKey(note: PlayedKey): void {
    if (!this.running || note.type !== 'on') return;
    this.heard.push({ midi: note.midi, time: note.time - this.latency });
    this.strip.tap(note.midi === this.expected ? 'right' : 'wrong');
    this.keys.mark(note.midi, 'right');
    setTimeout(() => this.keys.mark(note.midi, null), 250);
  }

  stop(): void {
    this.stopping = true;
    this.finish?.();
  }
  private finish: (() => void) | null = null;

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

  /**
   * A fresh bus and band for each journey. The whole tune is scheduled ahead, so stopping must cut
   * the bus off, not just turn it down: anything still queued then plays into nothing.
   */
  private freshBus(ctx: AudioContext): void {
    this.silence();
    const bus = ctx.createGain();
    bus.connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.gain.value = 0.35;
    this.out.connect(bus);
    this.synth = new BackingSynth(ctx, { volume: 0.45, destination: bus });
    this.bus = bus;
  }
  private bus: GainNode | null = null;

  /** Stop every sound of the journey, now and still to come. */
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

  /** Leaving the screen, or the app going to the background: stop the journey and its music. */
  leave(): void {
    if (this.running) this.stop();
  }

  /** A soft piano note on the audio clock: the app's part of the tune. */
  private note(ctx: AudioContext, midi: number, at: number, length: number) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.5, at + 0.008);
    env.gain.setTargetAtTime(0.18, at + 0.01, 0.25);
    env.gain.setTargetAtTime(0, at + length * 0.95, 0.08);
    env.connect(this.out!);
    for (const [mult, gain] of [
      [1, 1],
      [2, 0.3],
      [3, 0.1],
    ] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = mult === 1 ? 'triangle' : 'sine';
      o.frequency.value = f * mult;
      g.gain.value = gain;
      o.connect(g).connect(env);
      o.start(at);
      o.stop(at + length + 0.6);
    }
  }

  run(opts: {
    title: string;
    routeId: RouteId;
    tune: Tune;
    tempo: number;
    /** The device's delay, in seconds: subtracted from each note heard. */
    latency: number;
    mic: boolean;
    /** Any octave of the note will do (the microphone's forgiving setting). */
    octaves: boolean;
    /** A grappling hook: a missed note scores as a stumble. */
    hook?: boolean;
    /** The Mine Rails: the cart's words, and the lantern lighting this many beats ahead. */
    mine?: { lantern: number };
    onFinished(outcome: JourneyOutcome): void;
  }): void {
    const ctx = this.audio();
    if (ctx) this.freshBus(ctx);
    const { tune, tempo } = opts;
    this.latency = opts.latency;
    this.octaves = opts.octaves;
    this.hook = !!opts.hook;
    this.heard = [];
    this.stopping = false;
    this.running = true;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    const beat = 60 / tempo;
    const childNotes = tune.notes.filter((n) => n.child);
    this.el.title.textContent = opts.title;
    this.el.progress.textContent = `0 of ${childNotes.length}`;
    this.mine = !!opts.mine;
    this.el.feedback.textContent = this.mine
      ? 'Read ahead and keep going: the cart never stops. Play every note in time, and if you slip, catch the next one.'
      : "It's all about rhythm: count along with the clicks, then play each gold note right on its beat.";
    this.el.feedback.dataset.tone = 'plain';
    this.strip.start(tune, { reach: opts.mine?.lantern ?? null });
    this.scene.start(opts.routeId, childNotes.length);
    this.keys.fit(tune.notes.map((n) => n.note.pitch.midi));
    this.keys.clear();

    // When beat 0 of bar 0 falls: on the audio clock, and on the page clock the keys are timed on.
    const lead = 0.6;
    const countIn = BEATS * beat;
    const audioStart = (ctx?.currentTime ?? 0) + lead + countIn;
    const outLatency = ctx ? (ctx.outputLatency || ctx.baseLatency || 0) : 0;
    const pageStart = now() + lead + countIn + outLatency;
    const pageAt = (n: Pick<TuneNote, 'bar' | 'beat'>) => pageStart + (n.bar * BEATS + n.beat) * beat;

    if (ctx && this.synth) {
      const play = (sound: 'kick' | 'snare' | 'hat' | 'bass' | 'chord', at: number, midi: number[], length: number, velocity: number) =>
        this.synth!.play({ sound, part: sound === 'bass' ? 'bass' : sound === 'chord' ? 'chords' : 'drums', midi, velocity, time: at, duration: length });
      // The count-in: four clicks.
      for (let i = 0; i < BEATS; i++) play(i === 0 ? 'kick' : 'hat', audioStart - countIn + i * beat, [], 0.1, i === 0 ? 0.8 : 0.9);
      tune.chords.forEach((c, bar) => {
        const at = audioStart + bar * BEATS * beat;
        for (let b = 0; b < BEATS; b++) play(b % 2 === 0 ? 'kick' : 'snare', at + b * beat, [], 0.1, 0.45);
        for (let h = 0; h < BEATS * 2; h++) play('hat', at + h * beat * 0.5, [], 0.05, 0.25);
        if (opts.mic) return; // Drums only: pitched backing would be heard as notes.
        // Bass for the right hand's journeys, chords above for the left hand's, to keep clear of the child's notes.
        const right = tune.notes[0]!.note.clef === 'treble';
        if (right) {
          play('bass', at, [36 + c.root], beat * 2 * 0.95, 0.6);
          play('bass', at + 2 * beat, [36 + ((c.root + 7) % 12)], beat * 2 * 0.95, 0.5);
          play('chord', at, c.tones.map((t) => 48 + t + (t < c.root ? 12 : 0)), beat * 4 * 0.95, 0.35);
        } else play('chord', at, c.tones.map((t) => 72 + t + (t < c.root ? 12 : 0)), beat * 4 * 0.95, 0.3);
      });
      // The app's notes of the tune: all but the child's.
      for (const n of tune.notes) {
        if (n.child) continue;
        const at = audioStart + (n.bar * BEATS + n.beat) * beat;
        this.note(ctx, n.note.pitch.midi, at, n.length * beat);
        // The microphone mustn't take the speaker for the child.
        if (opts.mic) {
          const wait = (pageAt(n) - now() - 0.15) * 1000;
          this.timers.push(setTimeout(() => this.inputs.mic?.suppress([n.note.pitch.midi], n.length * beat + 0.4), Math.max(0, wait)));
        }
      }
    }

    this.upcoming = childNotes.map((n) => ({ midi: n.note.pitch.midi, due: pageAt(n) }));
    const steps: JourneyOutcome['steps'] = [];
    let next = 0;
    // Tell the listener which note is coming, a beat ahead.
    const expectNext = () => {
      this.expected = childNotes[next]?.note.pitch.midi ?? null;
      this.inputs.expect(this.expected !== null ? [this.expected] : []);
    };
    expectNext();
    const end = pageStart + tune.notes.reduce((m, n) => Math.max(m, (n.bar * BEATS + n.beat + n.length) * beat), 0) + 0.2;

    const done = (completed: boolean) => {
      if (!this.running) return;
      this.running = false;
      this.finish = null;
      this.timers.forEach(clearTimeout);
      this.timers = [];
      // Stopped early, the rest of the tune is still queued: cut it all off. At the end, let the last note ring.
      if (completed) setTimeout(() => !this.running && this.silence(), 1500);
      else this.silence();
      this.inputs.expect([]);
      opts.onFinished({ score: scoreJourney(steps, opts.hook), steps, completed });
    };
    this.finish = () => done(false);

    // The beat counter: 1 2 3 4, lit in turn; the beats the child plays on ringed gold.
    const dots = Array.from({ length: BEATS }, (_, i) => {
      const d = document.createElement('span');
      d.textContent = `${i + 1}`;
      return d;
    });
    this.el.beats.replaceChildren(...dots);
    let shown = '';
    const showBeat = (bar: number, b: number | null) => {
      const key = `${bar}:${b}`;
      if (key === shown) return;
      shown = key;
      const mine = new Set(childNotes.filter((n) => n.bar === bar).map((n) => Math.floor(n.beat)));
      dots.forEach((d, i) => {
        d.classList.toggle('child', bar >= 0 && mine.has(i));
        d.classList.toggle('now', b === i);
      });
    };

    const frame = () => {
      if (!this.running) {
        showBeat(-1, null);
        return;
      }
      const t = now();
      // The line on the music.
      const beats = (t - pageStart) / beat;
      // The beat counter, through the count-in too.
      if (beats >= -BEATS) {
        const whole = Math.floor(beats);
        const bar = beats < 0 ? -1 : Math.min(tune.chords.length - 1, Math.floor(whole / BEATS));
        showBeat(bar, ((whole % BEATS) + BEATS) % BEATS);
      }
      if (beats >= 0) {
        const bar = Math.min(tune.chords.length - 1, Math.floor(beats / BEATS));
        this.strip.at(bar, Math.min(BEATS, beats - bar * BEATS));
      } else {
        this.strip.at(0, 0);
        const count = Math.ceil(-beats);
        if (count <= BEATS) this.el.feedback.textContent = `${BEATS + 1 - count}…`;
      }
      // Judge each of the child's notes once its window has passed.
      while (next < childNotes.length && t > pageAt(childNotes[next]!) + STEP_WINDOWS.late) {
        const n = childNotes[next]!;
        const due = pageAt(n);
        const judged = judgeStep(n.note.pitch.midi, due, this.heard, this.octaves);
        steps.push({ note: n, ...judged });
        this.strip.mark(n, judged.result);
        this.scene.step(next, judged.result);
        this.say(judged.result, judged.offset);
        next++;
        // Stars so far, by the journey's own scoring.
        this.el.progress.textContent = `${next} of ${childNotes.length} · ${'★'.repeat(scoreJourney(steps, this.hook).stars)}`;
        expectNext();
      }
      if (t >= end && next >= childNotes.length) {
        this.scene.arrive();
        done(!this.stopping);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private say(result: StepResult, offset: number | null) {
    const early = offset !== null && offset < 0;
    if (this.mine) {
      const cart: Record<StepResult, string> = {
        sure: 'On the rails! Ore in the cart.',
        wobble: early ? 'A little early: keep with the beat.' : 'A little late: read ahead to be ready.',
        stumble: 'A jolt: a wrong key first. Keep rolling!',
        splash: this.hook ? 'Missed one, but your grappling hook held the cart.' : offset !== null ? 'Too early! Keep with the beat.' : 'Missed one: let it go, and catch the next.',
      };
      this.el.feedback.textContent = cart[result];
      this.el.feedback.dataset.tone = result === 'sure' ? 'good' : result === 'wobble' ? 'plain' : 'bad';
      return;
    }
    const words: Record<StepResult, string> = {
      sure: 'Right on the beat! A sure step.',
      wobble: early ? 'A little early: wait for the beat.' : 'A little late: play right on the beat.',
      stumble: 'A stumble: a wrong key first.',
      splash:
        offset !== null
          ? `Too early! ${this.hook ? 'Your grappling hook caught you. ' : 'Splash! '}Wait for its beat, then play.`
          : this.hook
            ? 'Missed, but your grappling hook caught you.'
            : 'Splash! That note was missed.',
    };
    this.el.feedback.textContent = words[result];
    this.el.feedback.dataset.tone = result === 'sure' ? 'good' : result === 'wobble' ? 'plain' : 'bad';
  }
}
