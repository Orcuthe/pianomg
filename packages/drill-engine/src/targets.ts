import { ItemGenerator, type Selection } from './generator.js';
import { distance, nameOfPlayed, staffPosition, type DrillNote } from './notes.js';
import { percentile, type Random } from './random.js';
import { DEFAULT_JUDGE, type IgnoreReason, type ItemResult, type JudgeSettings, type OctaveRule, type PlayedNote, type WrongKey } from './session.js';
import { StatsBook } from './stats.js';
import { summarise, type DrillSummary } from './summary.js';

/**
 * Several notes live at once, played in any order, each before its own deadline: the engine for
 * games where things approach, such as raiders walking towards a wall. A target can need several
 * hits; after each hit but the last it moves to a different note, so every hit is a fresh read.
 *
 * Like `DrillSession` it draws nothing: the app shows `live` targets (their `progress` says how
 * far along they are), passes keys to `heard()`, and calls `tick(now)` every frame.
 */

export type Side = 'left' | 'right';

export interface Target {
  id: number;
  /** Which target of the run this is, from 0. */
  index: number;
  side: Side;
  /** The note to play now. */
  note: DrillNote;
  /** Hits still needed, including this note's. */
  hitsLeft: number;
  /** Hits it needed at the start. */
  toughness: number;
  /** When it appeared, in seconds. */
  appeared: number;
  /** When this note was shown (after a hit, the new note's time). */
  noteShown: number;
  /** When it arrives if not stopped, in seconds. */
  deadline: number;
  /** Seconds from appearing to arriving, at its speed. */
  travel: number;
  /** Wrong keys counted against the current note. */
  wrongForNote: number;
  /**
   * After a hit it survives, it recovers until this time (see `TargetSettings.recover`): it stands
   * still, can't be hit, and its new note counts as shown from then. 0 when it isn't recovering.
   */
  recoveringUntil: number;
  /** Where it stands while recovering (its progress, 0 to 1). */
  recoveringAt: number;
  /**
   * Standing still only because another target was pushed back into it (see
   * `TargetSettings.convoy`): unlike recovering, it can still be hit.
   */
  held: boolean;
  /** Free for the app's own use, such as which kind of raider it is. */
  tag?: string;
}

export interface TargetSettings {
  pool: readonly DrillNote[];
  /** The key the notes are in (sharps positive, flats negative): wrong keys are spelt to suit. */
  key?: number;
  /** Targets in the run. */
  count: number;
  /** The most live at once. Default 2. */
  concurrent?: number;
  /** Hits each target needs, by its index. Default 1. */
  toughness?: (index: number) => number;
  /** Which side a target comes from, by its note (such as treble from the right). Default: either, at random. */
  side?: (note: DrillNote) => Side;
  /** A label for each target, by index, for the app (kept on `Target.tag`). */
  tag?: (index: number) => string;
  /**
   * Seconds from appearing to arriving. It starts at `start`, then follows the learner: about
   * `factor` times the time they need for most notes (the 80th percentile), allowing for how many
   * are live at once, never below `min` or above `max`.
   */
  travel?: { start: number; min: number; max: number; factor: number };
  /** Least seconds between two targets appearing. Default a third of the travel time. */
  spacing?: number;
  /** Arrivals that end the run. Default 3. */
  lives?: number;
  /** How far a hit pushes a tough target back, as a share of its travel time. Default 0.3. */
  pushBack?: number;
  /**
   * Seconds a tough target takes to recover from a hit it survives, such as an ogre picking up the
   * boulder it dropped. Meanwhile it stands still and can't be hit; its new note is shown, and its
   * reading time counts, from the end. Default 0.
   */
  recover?: number;
  /**
   * After a hit it survives, a tough target's next note is on the same stave and at most this many
   * steps (lines and spaces) from the last, so it never jumps across the field. Default: any note.
   */
  nextNear?: number;
  /**
   * Targets on these sides travel as a convoy: all at the speed of the first on the road, so none
   * catches another up, and at least `gap` (a share of the road) apart. A target pushed back into
   * the one behind pushes that one back too, and it waits while the one in front recovers. A new
   * target only comes on that side when there is room at the start. Default: none.
   */
  convoy?: { sides: readonly Side[]; gap: number };
  judge?: Partial<Pick<JudgeSettings, 'octave' | 'micOctave' | 'minConfidence' | 'fizzle'>>;
  selection?: Selection;
  stats?: StatsBook;
  random?: Random;
  clock?: () => number;
}

export interface TargetEvents {
  spawn: Target;
  /** A right key. `defeated` when it was the last hit needed; otherwise `target.note` is now the next note. */
  hit: { target: Target; note: DrillNote; reaction: number; defeated: boolean; octaveSlip: boolean };
  /** A key that matched no live target, measured against the nearest one. */
  wrong: WrongKey & { target: Target | null };
  /** A target arrived. */
  breach: Target;
  fizzle: { until: number };
  ignored: { note: PlayedNote; reason: IgnoreReason };
  finished: DrillSummary & { breaches: number; defeated: number; held: boolean };
}

type Listener<K extends keyof TargetEvents> = (value: TargetEvents[K]) => void;

export const DEFAULT_TRAVEL = { start: 9, min: 3, max: 12, factor: 1.5 };

export class TargetSession {
  readonly stats: StatsBook;
  /** One result per note asked (a target needing three hits gives up to three), for summaries and records. */
  readonly results: ItemResult[] = [];
  readonly heardLog: PlayedNote[] = [];
  breaches = 0;
  /** Breaches repaired (a potion of mending): the wall stands while breaches less mended is under `lives`. */
  mended = 0;
  defeated = 0;
  fizzles = 0;
  private readonly settings: Required<Pick<TargetSettings, 'count' | 'concurrent' | 'lives' | 'pushBack'>> & TargetSettings;
  private readonly judge: JudgeSettings;
  private readonly generator: ItemGenerator;
  private readonly random: Random;
  private readonly clock: () => number;
  private readonly listeners = new Map<keyof TargetEvents, Set<(v: never) => void>>();
  private _live: Target[] = [];
  private spawned = 0;
  private nextId = 1;
  private lastSpawn = -Infinity;
  private startTime = 0;
  private state: 'ready' | 'running' | 'finished' = 'ready';
  private recentReactions: number[] = [];
  private recentWrong: number[] = [];
  private cooldownUntil = -Infinity;
  private pending: { target: Target; wrong: WrongKey[] }[] = [];
  /** When the learner last stopped a note: with several live, reading time counts from here. */
  private lastHit = -Infinity;

  constructor(settings: TargetSettings) {
    this.settings = { concurrent: 2, lives: 3, pushBack: 0.3, ...settings };
    this.judge = { ...DEFAULT_JUDGE, ...settings.judge, retries: Infinity, chordWindow: 0 };
    this.stats = settings.stats ?? new StatsBook();
    this.random = settings.random ?? Math.random;
    this.clock = settings.clock ?? Date.now;
    this.generator = new ItemGenerator({
      pool: settings.pool,
      selection: settings.selection ?? 'adaptive',
      stats: this.stats,
      random: this.random,
      now: this.clock,
    });
    const known = this.stats.readiness(settings.pool).typicalSpeed;
    if (known !== null) this.recentReactions.push(known);
  }

  get live(): readonly Target[] {
    return this._live;
  }

  get running(): boolean {
    return this.state === 'running';
  }

  get finished(): boolean {
    return this.state === 'finished';
  }

  /** How far along its road a target is: 0 just appeared, 1 arrived. */
  progress(target: Target, now: number): number {
    if (now < target.recoveringUntil) return target.recoveringAt;
    return Math.max(0, Math.min(1, 1 - (target.deadline - now) / target.travel));
  }

  /** Keys are ignored until this time after a fizzle. */
  get cooledUntil(): number {
    return this.cooldownUntil;
  }

  on<K extends keyof TargetEvents>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(listener as (v: never) => void);
    return () => set.delete(listener as (v: never) => void);
  }

  start(now: number): void {
    if (this.state !== 'ready') return;
    this.state = 'running';
    this.startTime = now;
    this.tick(now);
  }

  /** The travel time for a target appearing now. */
  travelTime(): number {
    const t = this.settings.travel ?? DEFAULT_TRAVEL;
    const usual = percentile(this.recentReactions.slice(-10), 0.8);
    if (usual === null) return t.start;
    // More live at once means more to read before each arrives.
    const reading = usual * t.factor * (1 + 0.35 * (this.settings.concurrent - 1));
    return Math.min(t.max, Math.max(t.min, reading));
  }

  tick(now: number): void {
    if (this.state !== 'running') return;
    for (const target of [...this._live]) if (now >= target.deadline) this.arrive(target, now);
    if (this.state !== 'running') return;
    const spacing = this.settings.spacing ?? this.travelTime() / 3;
    if (this.spawned < this.settings.count && this._live.length < this.settings.concurrent && (now - this.lastSpawn >= spacing || this._live.length === 0)) {
      this.spawn(now);
    }
    if (this.spawned >= this.settings.count && this._live.length === 0) this.finish(now);
  }

  heard(note: PlayedNote): void {
    this.heardLog.push(note);
    if (note.type === 'off') return this.emit('ignored', { note, reason: 'note-off' });
    if (this.state !== 'running') return this.emit('ignored', { note, reason: 'not-asking' });
    if ((note.confidence ?? 1) < this.judge.minConfidence) return this.emit('ignored', { note, reason: 'unsure' });
    if (note.time < this.cooldownUntil) return this.emit('ignored', { note, reason: 'cooldown' });
    // Earliest deadline first, so a key matching two targets stops the nearer one. A recovering
    // target's new note isn't showing yet, so it can't be hit or played at.
    const live = [...this._live].filter((t) => t.held || note.time >= t.recoveringUntil).sort((a, b) => a.deadline - b.deadline);
    for (const target of live) {
      const match = this.matches(target.note, note);
      if (match) return this.hit(target, note, match === 'octave');
    }
    this.wrongKey(note, live);
  }

  finish(now: number): void {
    if (this.state === 'finished') return;
    // Targets still live when the run ends weren't asked to the end: no record for them.
    this._live = [];
    this.pending = [];
    this.state = 'finished';
    const summary = summarise(this.results, { duration: now - this.startTime, fizzles: this.fizzles, slow: this.stats.slow, fluent: this.stats.fluent });
    this.emit('finished', { ...summary, breaches: this.breaches, defeated: this.defeated, held: this.breaches - this.mended < this.settings.lives });
  }

  private spawn(now: number) {
    // In a convoy, a new target only comes on a side with room at the start of its road.
    const sideOf = this.settings.side;
    const roomFor = (n: DrillNote) => !sideOf || !this.inConvoy(sideOf(n)) || this.roomOn(sideOf(n), now);
    const note = this.freshNote(undefined, roomFor);
    if (!roomFor(note)) return;
    const index = this.spawned++;
    const toughness = Math.max(1, Math.round(this.settings.toughness?.(index) ?? 1));
    const side: Side = sideOf ? sideOf(note) : this.random() < 0.5 ? 'left' : 'right';
    const convoy = this.inConvoy(side) ? this._live.filter((t) => t.side === side) : [];
    const travel = convoy[0]?.travel ?? this.travelTime();
    const target: Target = {
      id: this.nextId++,
      index,
      side,
      note,
      hitsLeft: toughness,
      toughness,
      appeared: now,
      noteShown: now,
      deadline: now + travel,
      travel,
      wrongForNote: 0,
      recoveringUntil: 0,
      recoveringAt: 0,
      held: false,
      tag: this.settings.tag?.(index),
    };
    this._live.push(target);
    this.pending.push({ target, wrong: [] });
    this.lastSpawn = now;
    this.emit('spawn', target);
  }

  /** A note not already carried by a live target, so one key never answers two. */
  private freshNote(avoid?: DrillNote, allowed?: (n: DrillNote) => boolean): DrillNote {
    const taken = new Set(this._live.map((t) => t.note.pitch.midi));
    if (avoid) taken.add(avoid.pitch.midi);
    const near = avoid && this.settings.nextNear !== undefined ? this.settings.nextNear : null;
    const ok = (n: DrillNote) =>
      !taken.has(n.pitch.midi) && (!allowed || allowed(n)) && (near === null || (n.clef === avoid!.clef && Math.abs(staffPosition(n.pitch) - staffPosition(avoid!.pitch)) <= near));
    // The generator favours the notes the learner finds hardest: ask it first.
    let note = this.generator.next().notes[0]!;
    for (let i = 0; i < 40 && !ok(note); i++) note = this.generator.next().notes[0]!;
    if (ok(note)) return note;
    const nearby = this.settings.pool.filter(ok);
    return nearby.length ? nearby[Math.floor(this.random() * nearby.length)]! : note;
  }

  private octaveRule(source: string | undefined): OctaveRule {
    return source === 'mic' ? (this.judge.micOctave ?? this.judge.octave) : this.judge.octave;
  }

  private matches(expected: DrillNote, played: PlayedNote): 'exact' | 'octave' | null {
    if (played.midi === expected.pitch.midi) return 'exact';
    if ((played.midi - expected.pitch.midi) % 12 !== 0) return null;
    const rule = this.octaveRule(played.source);
    if (rule === 'lenient' || (rule === 'lenient-low' && expected.pitch.midi < 48)) return 'octave';
    return null;
  }

  private record(target: Target, outcome: 'clean' | 'recovered' | 'timeout', time: number, reaction: number | null, octaveSlip: boolean) {
    const entry = this.pending.find((p) => p.target === target);
    const wrong = entry?.wrong ?? [];
    const firstTry = outcome === 'clean';
    this.results.push({
      index: this.results.length,
      item: { shape: 'single', notes: [target.note] },
      outcome,
      promptTime: target.noteShown,
      endTime: time,
      limit: null,
      notes: [{ note: target.note, firstTry, correct: outcome !== 'timeout', timedOut: outcome === 'timeout', reaction, octaveSlip }],
      wrong,
    });
    this.stats.record(target.note.key, { firstTry, correct: outcome !== 'timeout', timedOut: outcome === 'timeout', reaction, wrong: wrong.map((w) => w.played) }, this.clock());
    if (entry) entry.wrong = [];
  }

  private hit(target: Target, played: PlayedNote, octaveSlip: boolean) {
    // Reading time: from when this note was shown, or from the learner's last hit if that was later
    // (while they were busy with another target, this one was only waiting).
    const reaction = Math.max(0, played.time - Math.max(target.noteShown, this.lastHit));
    this.lastHit = played.time;
    const note = target.note;
    this.recentReactions.push(reaction);
    this.record(target, target.wrongForNote === 0 ? 'clean' : 'recovered', played.time, reaction, octaveSlip);
    target.hitsLeft--;
    const defeated = target.hitsLeft <= 0;
    if (defeated) {
      this._live = this._live.filter((t) => t !== target);
      this.pending = this.pending.filter((p) => p.target !== target);
      this.defeated++;
    } else {
      // Staggered: pushed back a little, and the next hit needs a different note.
      target.note = this.freshNote(note);
      target.wrongForNote = 0;
      // Hit while held up by another: it was standing still, so let the clock catch up first.
      if (target.held && played.time < target.recoveringUntil) target.deadline -= target.recoveringUntil - played.time;
      target.held = false;
      const was = this.progress(target, played.time);
      const pushed = Math.min(played.time + target.travel, target.deadline + target.travel * this.settings.pushBack);
      const recover = this.settings.recover ?? 0;
      target.recoveringAt = this.progress({ ...target, deadline: pushed, recoveringUntil: 0 }, played.time);
      target.recoveringUntil = recover > 0 ? played.time + recover : 0;
      // The clock stops while it recovers: it carries on from where it stood.
      target.deadline = pushed + recover;
      target.noteShown = played.time + recover;
      if (this.inConvoy(target.side)) this.shunt(target, was, played.time);
    }
    this.emit('hit', { target, note, reaction, defeated, octaveSlip });
    this.tick(played.time);
  }

  /** Repair one breach of the wall. Returns false when there is none to repair. */
  mend(): boolean {
    if (this.breaches - this.mended <= 0 || this.state === 'finished') return false;
    this.mended++;
    return true;
  }

  /**
   * Hold every target where it stands for `seconds` (a slowing draught), and the next to come
   * with them. Held targets can still be hit; one recovering from a hit waits the longer of the two.
   */
  holdAll(seconds: number, now: number): void {
    for (const t of this._live) {
      const at = this.progress(t, now);
      const recovering = !t.held && now < t.recoveringUntil;
      t.held = !recovering;
      t.recoveringAt = at;
      t.recoveringUntil = Math.max(t.recoveringUntil, now) + seconds;
      t.deadline = t.recoveringUntil + (1 - at) * t.travel;
    }
    this.lastSpawn = Math.max(this.lastSpawn, now) + seconds;
  }

  /** Whether a convoy side has room for another at the start of its road. */
  private roomOn(side: Side, now: number): boolean {
    const gap = this.settings.convoy?.gap ?? 0;
    return this._live.every((t) => t.side !== side || this.progress(t, now) >= gap);
  }

  private inConvoy(side: Side): boolean {
    return !!this.settings.convoy?.sides.includes(side);
  }

  /**
   * `front` was pushed back from `was`: push back any in the convoy behind it that it would run
   * into, each keeping the gap to the one in front, and hold them still while `front` recovers.
   */
  private shunt(front: Target, was: number, now: number) {
    const gap = this.settings.convoy!.gap;
    const until = Math.max(now, front.recoveringUntil);
    let ahead = this.progress(front, now);
    const behind = this._live
      .filter((t) => t !== front && t.side === front.side && this.progress(t, now) < was)
      .sort((a, b) => this.progress(b, now) - this.progress(a, now));
    for (const t of behind) {
      const at = this.progress(t, now);
      const room = Math.max(0, ahead - gap);
      if (at <= room && until <= now) {
        ahead = at;
        continue;
      }
      const stand = Math.min(at, room);
      // Recovering from its own hit: it stays unhittable, and waits at least as long as the front.
      const recovering = !t.held && now < t.recoveringUntil;
      t.held = !recovering;
      t.recoveringAt = stand;
      t.recoveringUntil = Math.max(until, recovering ? t.recoveringUntil : 0);
      t.deadline = t.recoveringUntil + (1 - stand) * t.travel;
      ahead = stand;
    }
  }

  private wrongKey(played: PlayedNote, live: Target[]) {
    // Count it against the live target nearest in pitch: the one most likely being read.
    const nearest = live.reduce<Target | null>(
      (best, t) => (!best || Math.abs(t.note.pitch.midi - played.midi) < Math.abs(best.note.pitch.midi - played.midi) ? t : best),
      null,
    );
    if (nearest) {
      const d = distance(nearest.note.pitch, played.midi);
      const wrong: WrongKey = { noteIndex: 0, expected: nearest.note, midi: played.midi, played: nameOfPlayed(nearest.note.pitch, played.midi, (this.settings.key ?? 0) < 0), time: played.time, ...d };
      nearest.wrongForNote++;
      this.pending.find((p) => p.target === nearest)?.wrong.push(wrong);
      this.emit('wrong', { ...wrong, target: nearest });
    }
    const fizzle = this.judge.fizzle;
    if (fizzle) {
      this.recentWrong = [...this.recentWrong.filter((t) => played.time - t <= fizzle.within), played.time];
      if (this.recentWrong.length >= fizzle.wrong) {
        this.recentWrong = [];
        this.cooldownUntil = played.time + fizzle.cooldown;
        this.fizzles++;
        this.emit('fizzle', { until: this.cooldownUntil });
      }
    }
  }

  private arrive(target: Target, now: number) {
    this.record(target, 'timeout', now, null, false);
    this._live = this._live.filter((t) => t !== target);
    this.pending = this.pending.filter((p) => p.target !== target);
    this.breaches++;
    // A note that arrives counts as slow: the travel time eases, as the clock does in drills.
    this.recentReactions.push(target.travel / ((this.settings.travel ?? DEFAULT_TRAVEL).factor * (1 + 0.35 * (this.settings.concurrent - 1))) * 1.3);
    this.emit('breach', target);
    if (this.breaches - this.mended >= this.settings.lives) this.finish(now);
  }

  private emit<K extends keyof TargetEvents>(event: K, value: TargetEvents[K]) {
    for (const l of this.listeners.get(event) ?? []) (l as Listener<K>)(value);
  }
}
