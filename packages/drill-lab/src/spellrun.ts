import { Chase, STEP_WINDOWS, costume as costumeOf, judgeStep, scoreRound, type Costume, type Heard, type NoteResult, type RoundPlan, type RoundScore, type Spell, type SpellNote } from '@pianomg/keyquest-core';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import { SpellView } from './spellart.js';

const now = () => performance.now() / 1000;
const wait = (seconds: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, seconds * 1000)));

export interface SpellOutcome {
  score: RoundScore;
  results: NoteResult[];
  /** False when stopped part-way. */
  completed: boolean;
}

interface Elements {
  title: HTMLElement;
  progress: HTMLElement;
  feedback: HTMLElement;
}

/**
 * One round of learning a spell. The mage casts it (at full speed, the first time, so the pupil hears what it
 * will become) and then at this round's speed; then it's the pupil's turn. In the slow round the music waits
 * for each note. In the others a bar of clicks counts in, and an ember follows at the round's pace: each note
 * must be played before it arrives, or the spell fizzles. A wrong key stalls the wand.
 */
export class SpellRun {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private running = false;
  private stopping = false;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  private heard: Heard[] = [];
  private latency = 0;
  private onKey: ((note: PlayedKey) => void) | null = null;
  private finish: (() => void) | null = null;
  /** The game's clothes: the spell by default (the same chase in other costumes for quests). */
  costume: Costume = costumeOf('spell');
  private hiss: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** The pupil's notes still to come and when each is due on the page clock (for automated tests). */
  upcoming: Array<{ midi: number; due: number | null }> = [];

  constructor(
    private readonly view: SpellView,
    private readonly keys: KeyStrip,
    private readonly inputs: Inputs,
    private readonly el: Elements,
  ) {}

  get active(): boolean {
    return this.running;
  }

  heardKey(note: PlayedKey): void {
    if (!this.running || note.type !== 'on') return;
    this.heard.push({ midi: note.midi, time: note.time - this.latency });
    this.keys.mark(note.midi, 'right');
    setTimeout(() => this.keys.mark(note.midi, null), 250);
    this.onKey?.(note);
  }

  stop(): void {
    this.stopping = true;
    this.finish?.();
  }

  leave(): void {
    if (this.running) this.stop();
  }

  // ---- Sound ----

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

  private freshBus(): void {
    this.silence();
    this.hiss = null;
    const ctx = this.audio();
    if (!ctx) return;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.4;
    this.bus.connect(ctx.destination);
  }

  /** Stop every sound of the round, now and still to come. */
  private silence(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    this.bus = null;
    if (!ctx || !bus) return;
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    setTimeout(() => bus.disconnect(), 200);
  }

  /** A piano-ish note with a little shimmer on top: the mage's voice. */
  private note(midi: number, at: number, length: number, soft = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    const f = 440 * 2 ** ((midi - 69) / 12);
    const env = ctx.createGain();
    const peak = soft ? 0.25 : 0.5;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(peak, at + 0.008);
    env.gain.setTargetAtTime(peak * 0.35, at + 0.01, 0.25);
    env.gain.setTargetAtTime(0, at + Math.max(0.08, length * 0.95), 0.08);
    env.connect(this.bus);
    for (const [mult, gain, type] of [
      [1, 1, 'triangle'],
      [2, 0.3, 'sine'],
      [4, 0.06, 'sine'],
    ] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      g.gain.value = gain;
      o.connect(g).connect(env);
      o.start(at);
      o.stop(at + length + 0.6);
    }
  }

  private click(at: number, accent: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = accent ? 1760 : 1320;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(accent ? 0.5 : 0.3, at + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    o.connect(g).connect(this.bus);
    o.start(at);
    o.stop(at + 0.06);
  }

  /** A small bright ping above a right note: a spark from the wand. */
  private ping(midi: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(440 * 2 ** ((midi + 24 - 69) / 12), t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.3);
  }

  /** The ember's sizzle: a soft hiss, from silent (0) to its loudest (1) as the ember closes in. */
  private sizzle(level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    if (!this.hiss) {
      if (level <= 0) return;
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 2200;
      band.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(band).connect(gain).connect(this.bus);
      src.start();
      this.hiss = { src, gain };
    }
    this.hiss.gain.gain.setTargetAtTime(0.18 * level * level, ctx.currentTime, 0.05);
  }

  /** A rising run of bells: the spell is cast. */
  private chime(): void {
    const ctx = this.audio();
    if (!ctx || !this.bus) return;
    [84, 88, 91, 96, 100].forEach((m, i) => this.note(m, ctx.currentTime + 0.05 + i * 0.07, 0.5, true));
  }

  /** A soft falling puff: the spell fizzles. */
  private fizzleSound(): void {
    const ctx = this.audio();
    if (!ctx || !this.bus) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime;
    o.type = 'sine';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.35);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.45);
  }

  /** The app's notes mustn't be heard by the microphone as the pupil's. */
  private hush(n: SpellNote, pageAt: number, seconds: number): void {
    if (!this.inputs.mic) return;
    this.timers.push(setTimeout(() => this.inputs.mic?.suppress([n.note.pitch.midi], seconds + 0.4), Math.max(0, (pageAt - now() - 0.15) * 1000)));
  }

  private say(text: string, tone: 'plain' | 'good' | 'bad' = 'plain'): void {
    this.el.feedback.textContent = text;
    this.el.feedback.dataset.tone = tone;
  }

  // ---- A round ----

  run(opts: {
    spell: Spell;
    plan: RoundPlan;
    /** Cast it at full speed first, before this round's speed. */
    castFirst: boolean;
    /** Skip the mage's playing altogether: straight into the pupil's turn (trying again after a fizzle). */
    straightIn?: boolean;
    latency: number;
    octaves: boolean;
    onFinished(outcome: SpellOutcome): void;
  }): void {
    const { spell, plan } = opts;
    this.latency = opts.latency;
    this.heard = [];
    this.upcoming = [];
    this.stopping = false;
    this.running = true;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.onKey = null;
    this.freshBus();
    const order = SpellView.order(spell);
    this.view.draw(spell);
    this.view.colour(this.costume.colours);
    this.view.reset();
    this.keys.fit(order.map((n) => n.note.pitch.midi));
    this.keys.clear();
    this.el.title.textContent = spell.name;
    this.el.progress.textContent = plan.label;
    const pupil = order.map((n, i) => ({ n, i })).filter(({ n }) => plan.pupil.includes(n.hand));
    const results: NoteResult[] = [];

    let done = false;
    const end = (completed: boolean, fizzled = false) => {
      if (done) return;
      done = true;
      this.running = false;
      this.finish = null;
      this.onKey = null;
      this.timers.forEach(clearTimeout);
      this.timers = [];
      this.inputs.expect([]);
      this.view.emberAt(null);
      const score = scoreRound(results, pupil.length, plan.passBy);
      if (fizzled) {
        this.view.fizzle();
        this.fizzleSound();
      } else if (completed && score.passed) {
        this.view.cast();
        this.chime();
      }
      if (completed) setTimeout(() => !this.running && this.silence(), 1500);
      else this.silence();
      opts.onFinished({ score, results, completed: completed || fizzled });
    };
    this.finish = () => end(false);

    void (async () => {
      if (!opts.straightIn) {
        if (opts.castFirst) {
          this.say(this.costume.words.intro(spell.name));
          await this.demo(order, spell, 1);
          if (!this.running) return;
          await wait(0.7);
        }
        if (!(opts.castFirst && plan.speed === 1)) {
          this.view.reset();
          this.say(plan.waits ? 'Now slowly, the way you will play it first.' : `Now at ${Math.round(plan.speed * 100)}%: this round's speed.`);
          await this.demo(order, spell, plan.speed);
          if (!this.running) return;
          await wait(0.6);
        }
      }
      if (!this.running) return;
      this.view.reset();
      if (plan.waits) this.waiting(order, pupil, plan, spell, results, opts.octaves, end);
      else this.timed(order, pupil, plan, spell, results, opts.octaves, end);
    })();
  }

  /** The mage plays the spell at `speed`, its notes and curls lighting as they sound. */
  private demo(order: SpellNote[], spell: Spell, speed: number): Promise<void> {
    const ctx = this.audio();
    const spb = 60 / (spell.tempo * speed);
    const lead = 0.3;
    const audioStart = (ctx?.currentTime ?? 0) + lead;
    const outLatency = ctx ? ctx.outputLatency || ctx.baseLatency || 0 : 0;
    const pageStart = now() + lead + outLatency;
    order.forEach((n, i) => {
      this.note(n.note.pitch.midi, audioStart + n.beat * spb, n.length * spb);
      this.hush(n, pageStart + n.beat * spb, n.length * spb);
      this.timers.push(setTimeout(() => this.running && this.view.light(i, 'demo'), Math.max(0, (pageStart + n.beat * spb - now()) * 1000)));
    });
    const length = Math.max(...order.map((n) => n.beat + n.length)) * spb;
    return wait(lead + outLatency + length + 0.2);
  }

  /** The slow round: the music waits for each note. The app plays its hand's notes as the pupil reaches them. */
  private waiting(
    order: SpellNote[],
    pupil: Array<{ n: SpellNote; i: number }>,
    plan: RoundPlan,
    spell: Spell,
    results: NoteResult[],
    octaves: boolean,
    end: (completed: boolean) => void,
  ): void {
    const spb = 60 / (spell.tempo * plan.speed);
    const groups: Array<Array<{ n: SpellNote; i: number }>> = [];
    for (const p of pupil) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0]!.n.beat - p.n.beat) < 1e-6) g.push(p);
      else groups.push([p]);
    }
    const app = order.map((n, i) => ({ n, i })).filter(({ n }) => plan.app.includes(n.hand));
    const appPlayed = new Set<number>();
    const playApp = (upTo: number, from: number) => {
      const ctx = this.ctx;
      for (const a of app) {
        if (appPlayed.has(a.i) || a.n.beat > upTo + 1e-6) continue;
        appPlayed.add(a.i);
        const delay = Math.max(0, (a.n.beat - from) * spb);
        if (ctx) this.note(a.n.note.pitch.midi, ctx.currentTime + 0.02 + delay, a.n.length * spb);
        this.hush(a.n, now() + delay, a.n.length * spb);
        this.timers.push(setTimeout(() => this.running && this.view.light(a.i, 'lit'), delay * 1000));
      }
    };
    let g = 0;
    let left = new Set<number>();
    let slipped = false;
    let firstPlayed = false;
    const right = (midi: number, target: number) => midi === target || (octaves && (midi - target) % 12 === 0);
    const begin = () => {
      const group = groups[g];
      if (!group) {
        // App notes after the pupil's last.
        playApp(Infinity, groups[groups.length - 1]?.[0]?.n.beat ?? 0);
        this.timers.push(setTimeout(() => end(true), 900));
        return;
      }
      left = new Set(group.map((p) => p.i));
      slipped = false;
      firstPlayed = false;
      for (const p of group) this.view.light(p.i, 'next');
      this.upcoming = groups.slice(g).flat().map((p) => ({ midi: p.n.note.pitch.midi, due: null }));
      this.inputs.expect(group.map((p) => p.n.note.pitch.midi));
      this.el.progress.textContent = `${plan.label} · ${results.length} of ${pupil.length}`;
    };
    this.say(plan.goal);
    this.onKey = (key) => {
      const group = groups[g];
      if (!group) return;
      const hit = group.find((p) => left.has(p.i) && right(key.midi, p.n.note.pitch.midi));
      if (!hit) {
        slipped = true;
        this.view.puff(group[0]!.i);
        this.say('Not that one: the wand stalls. Find the glowing note.', 'bad');
        return;
      }
      if (!firstPlayed) {
        firstPlayed = true;
        playApp(group[0]!.n.beat, group[0]!.n.beat);
      }
      left.delete(hit.i);
      this.view.light(hit.i, 'lit');
      results.push(slipped ? 'stumble' : 'sure');
      this.say(slipped ? 'There it is.' : 'Yes!', 'good');
      if (left.size === 0) {
        const at = group[0]!.n.beat;
        g++;
        // The app's notes between this moment and the next, in time.
        const next = groups[g]?.[0]?.n.beat;
        if (next !== undefined) playApp(next - 1e-6, at);
        begin();
      }
    };
    begin();
  }

  /**
   * A timed round: a bar of clicks, then the chase. The wand rides the music, waiting at each note until it's
   * played; the ember wakes at the first note and comes on at the round's pace. Right notes knock it back, a
   * wrong key lets it gain, and if it reaches the wand the spell fizzles.
   */
  private timed(
    order: SpellNote[],
    pupil: Array<{ n: SpellNote; i: number }>,
    plan: RoundPlan,
    spell: Spell,
    results: NoteResult[],
    octaves: boolean,
    end: (completed: boolean, fizzled?: boolean) => void,
  ): void {
    const ctx = this.audio();
    const spb = 60 / (spell.tempo * plan.speed);
    const unit = (4 / spell.time[1]) * spb;
    const clicks = spell.time[0];
    const lead = 0.5;
    const countIn = clicks * unit;
    const audioStart = (ctx?.currentTime ?? 0) + lead + countIn;
    const outLatency = ctx ? ctx.outputLatency || ctx.baseLatency || 0 : 0;
    const pageStart = now() + lead + countIn + outLatency;
    const due = (n: SpellNote) => pageStart + n.beat * spb;
    for (let c = 0; c < clicks; c++) this.click(audioStart - countIn + c * unit, c === 0);
    // The app's hand, if any, in time.
    for (const [i, n] of order.entries()) {
      if (!plan.app.includes(n.hand)) continue;
      this.note(n.note.pitch.midi, audioStart + n.beat * spb, n.length * spb, true);
      this.hush(n, due(n), n.length * spb);
      this.timers.push(setTimeout(() => this.running && this.view.light(i, 'lit'), Math.max(0, (due(n) - now()) * 1000)));
    }
    // The pupil's notes in groups that start together (a chord's notes can come in any order).
    const groups: Array<Array<{ n: SpellNote; i: number }>> = [];
    for (const p of pupil) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0]!.n.beat - p.n.beat) < 1e-6) g.push(p);
      else groups.push([p]);
    }
    const chase = new Chase(groups[0]![0]!.n.beat, groups[groups.length - 1]![0]!.n.beat);
    /** A beat as a place on the path: a note's index, with the fraction of the way to the next. */
    const placeOf = (beat: number) => {
      let k = 0;
      while (k + 1 < order.length && order[k + 1]!.beat <= beat + 1e-9) k++;
      const a = order[k]!.beat;
      const b = order[k + 1]?.beat;
      return b === undefined || b <= a ? k : k + Math.min(1, Math.max(0, (beat - a) / (b - a)));
    };
    this.upcoming = pupil.map((p) => ({ midi: p.n.note.pitch.midi, due: due(p.n) }));
    const right = (midi: number, target: number) => midi === target || (octaves && (midi - target) % 12 === 0);
    let g = 0;
    let left = new Set(groups[0]!.map((p) => p.i));
    let slipped = false;
    /** The pupil's own start, so steady playing a shade behind the count isn't marked late throughout. */
    let anchor: number | null = null;
    let finishing = false;
    const fizzle = () => {
      this.say(this.costume.words.caught, 'bad');
      this.sizzle(0);
      end(true, true);
    };
    const nextGroupBeat = () => groups[g + 1]?.[0]?.n.beat ?? null;
    this.onKey = (key) => {
      if (finishing) return;
      const t = key.time - this.latency;
      if (t < pageStart - STEP_WINDOWS.early) return; // during the clicks: ignore
      const group = groups[g];
      const hit = group?.find((p) => left.has(p.i) && right(key.midi, p.n.note.pitch.midi));
      if (!hit) {
        slipped = true;
        this.view.puff(group?.[0]?.i ?? 0);
        this.say(this.costume.words.wrong, 'bad');
        if (chase.wrong(spb)) fizzle();
        return;
      }
      if (anchor === null) anchor = Math.max(-0.5 * spb, Math.min(0.5 * spb, t - due(hit.n)));
      const judged = judgeStep(hit.n.note.pitch.midi, due(hit.n) + anchor, [{ midi: key.midi, time: t }], octaves);
      const result: NoteResult = slipped || judged.result === 'splash' ? 'stumble' : judged.result;
      results.push(result);
      left.delete(hit.i);
      this.view.light(hit.i, result === 'sure' ? 'lit' : 'wobble');
      this.view.spark(hit.i);
      this.ping(hit.n.note.pitch.midi);
      if (left.size === 0) {
        const next = nextGroupBeat();
        chase.played(group![0]!.n.beat, next, result === 'sure' ? 'sure' : result === 'wobble' ? 'wobble' : 'stumble');
        slipped = false;
        g++;
        if (next === null) {
          finishing = true;
          this.view.wandAt(order.length - 1);
          this.sizzle(0);
          this.timers.push(setTimeout(() => end(true), 500));
          return;
        }
        left = new Set(groups[g]!.map((p) => p.i));
        this.inputs.expect(groups[g]!.map((p) => p.n.note.pitch.midi));
      } else chase.played(chase.wand, group![0]!.n.beat, result === 'sure' ? 'sure' : 'stumble');
    };
    this.say(plan.goal);
    let last = now();
    const frame = () => {
      if (!this.running || finishing) return;
      const t = now();
      const beats = (t - pageStart) / spb;
      if (beats < 0) {
        const count = Math.ceil(-beats / (unit / spb));
        if (count <= clicks) this.el.progress.textContent = `${plan.label} · ${clicks + 1 - count}…`;
        last = t;
        this.view.wandAt(placeOf(chase.wand));
      } else {
        this.el.progress.textContent = `${plan.label} · ${results.length} of ${pupil.length}`;
        // The ember wakes at the first note, or soon after its time if it isn't played.
        if (beats > groups[0]![0]!.n.beat + 0.3 / spb * 1) chase.wake();
        if (chase.advance((t - last) / spb)) {
          last = t;
          this.view.emberAt(placeOf(chase.ember!));
          fizzle();
          return;
        }
        last = t;
        this.view.wandAt(placeOf(chase.wand), chase.stalled);
        this.view.emberAt(chase.ember === null ? null : placeOf(Math.max(order[0]!.beat, chase.ember)));
        const gap = chase.gap;
        // The ember's sizzle grows as it closes in.
        this.sizzle(gap === null ? 0 : Math.max(0, Math.min(1, 1 - gap / 1.5)));
      }
      requestAnimationFrame(frame);
    };
    this.inputs.expect(groups[0]!.map((p) => p.n.note.pitch.midi));
    requestAnimationFrame(frame);
  }
}
