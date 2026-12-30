import { TargetSession, parseNote, type TargetEvents, type TargetSettings } from '@pianomg/drill-engine';
import { OGRE_RECOVERY, type OgreKind } from '@pianomg/keyquest-core';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { Battlefield } from './siegeart.js';

const now = () => performance.now() / 1000;
/** How far along the road a raider counts as close to the tower (a slowing draught's moment). */
const NEAR = 0.8;

export interface SiegeOutcome {
  finished: TargetEvents['finished'];
  defeatedKinds: OgreKind[];
  session: TargetSession;
  /** False when the player stopped part-way. */
  completed: boolean;
}

interface Elements {
  title: HTMLElement;
  progress: HTMLElement;
  feedback: HTMLElement;
  /** The scoreboard: ogres still to come, stopped, and the wall's strength. */
  coming: HTMLElement;
  stopped: HTMLElement;
  wall: HTMLElement;
}

/** Runs one defence on the battlefield: ogres walk every frame, keys stop them. */
export class SiegeRun {
  private session: TargetSession | null = null;
  private stopping = false;
  private onNear: (() => void) | null = null;
  private readonly near = new Set<number>();

  constructor(
    private readonly field: Battlefield,
    private readonly strip: KeyStrip,
    private readonly inputs: Inputs,
    private readonly el: Elements,
  ) {
    const frame = () => {
      const s = this.session;
      if (s?.running) {
        const t = now();
        s.tick(t);
        for (const target of s.live) {
          const at = s.progress(target, t);
          this.field.place(target, at);
          // Close to the tower: four fifths of the way there.
          if (at >= NEAR && this.onNear && !this.near.has(target.id)) {
            this.near.add(target.id);
            this.onNear();
          }
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** The live ogres' notes, nearest the wall first (for automated tests). */
  get liveNotes(): number[] {
    const s = this.session;
    return s ? [...s.live].sort((a, b) => a.deadline - b.deadline).map((t) => t.note.pitch.midi) : [];
  }

  get active(): boolean {
    return !!this.session?.running;
  }

  heard(note: PlayedKey): void {
    this.session?.heard(note);
  }

  /** Potions: mend a breach; hold the raiders still; light the landmark lines for a while. */
  mend(): boolean {
    const ok = !!this.session?.mend();
    if (ok) {
      this.field.mend();
      this.refresh?.();
      this.say('The tower is mended!', 'good');
    }
    return ok;
  }
  hold(seconds: number): void {
    this.session?.holdAll(seconds, now());
    this.say(`The raiders stand still for ${seconds} seconds. Read carefully!`, 'good');
  }
  lightLandmarks(seconds: number): void {
    this.field.setClarity(true, this.landmarks);
    clearTimeout(this.lightTimer);
    this.lightTimer = setTimeout(() => this.field.setClarity(false, this.landmarks), seconds * 1000);
    this.say(`Every landmark is lit, the Cs too, for ${seconds} seconds.`, 'good');
  }
  private refresh: (() => void) | null = null;
  private lightTimer: ReturnType<typeof setTimeout> | undefined;
  private landmarks = false;

  stop(): void {
    this.stopping = true;
    this.session?.finish(now());
  }

  private say(text: string, tone: 'good' | 'bad' | 'plain' = 'plain') {
    this.el.feedback.textContent = text;
    this.el.feedback.dataset.tone = tone;
  }

  run(opts: {
    title: string;
    waveNumber: number;
    walls: number;
    settings: TargetSettings;
    landmarks: boolean;
    /** The raiders' key: its signature by the tower. */
    key?: number;
    onFinished(outcome: SiegeOutcome): void;
    /** For potions used when needed: a wrong key; a breach (before the wall is counted down); a raider close to the tower. */
    onWrong?(): void;
    onBreach?(): void;
    onNear?(): void;
  }): void {
    this.onNear = opts.onNear ?? null;
    this.near.clear();
    this.stopping = false;
    this.landmarks = opts.landmarks;
    clearTimeout(this.lightTimer);
    this.field.reset(opts.landmarks, opts.key ?? 0);
    this.strip.fit(opts.settings.pool.map((n) => n.pitch.midi));
    this.strip.clear();
    const s = new TargetSession(opts.settings);
    this.session = s;
    const defeatedKinds: OgreKind[] = [];
    this.el.title.textContent = opts.title;
    // Only the notes showing: an ogre picking its boulder up again isn't showing its new note yet.
    const expectLive = () => this.inputs.expect(s.live.filter((t) => now() >= t.recoveringUntil).map((t) => t.note.pitch.midi));
    const progress = () => {
      this.el.progress.textContent = `Wave ${opts.waveNumber}`;
      this.el.coming.textContent = `${opts.settings.count - s.defeated - s.breaches}`;
      this.el.stopped.textContent = `${s.defeated}`;
      const down = s.breaches - s.mended;
      this.el.wall.textContent = '■'.repeat(Math.max(0, opts.walls - down)) + '□'.repeat(Math.min(opts.walls, down));
      this.el.wall.setAttribute('aria-label', `${Math.max(0, opts.walls - down)} of ${opts.walls}`);
    };
    this.refresh = progress;
    const flash = (midi: number, mark: 'right' | 'wrong') => {
      this.strip.mark(midi, mark);
      setTimeout(() => this.strip.mark(midi, null), mark === 'right' ? 350 : 700);
    };

    s.on('spawn', (target) => {
      this.field.spawn(target);
      expectLive();
      if (target.index === 0) this.say(`Here they come! Play each boulder's note, and don't let ${opts.walls} reach the tower.`);
    });
    s.on('hit', ({ target, note, defeated }) => {
      flash(note.pitch.midi, 'right');
      this.field.shoot(note, { target, progress: s.progress(target, now()) });
      if (defeated) {
        this.field.defeat(target);
        defeatedKinds.push((target.tag ?? 'grunt') as OgreKind);
        const who =
          target.side === 'right'
            ? 'Snip! The last rope goes, and down drops the boulder!'
            : target.tag === 'chieftain'
              ? 'The chieftain is beaten!'
              : target.tag === 'brute'
                ? 'The brute falls!'
                : 'Down it goes!';
        this.say(who, 'good');
      } else {
        this.field.stagger(target);
        setTimeout(() => this.session === s && expectLive(), OGRE_RECOVERY * 1000 + 30);
        const more = `${target.hitsLeft} more ${target.hitsLeft === 1 ? 'hit' : 'hits'}`;
        this.say(
          target.side === 'right'
            ? `Snip! One vulture flaps off, and the rest haul the boulder to a new note: ${more}.`
            : `Hit! Its armour flies off, and it picks its boulder up again: ${more}.`,
          'good',
        );
      }
      expectLive();
      progress();
    });
    s.on('wrong', (w) => {
      flash(w.midi, 'wrong');
      const played = parseNote(w.played);
      this.field.shoot(played, null);
      this.field.miss(played);
      this.say(`That was ${w.played}: missed!`, 'bad');
      opts.onWrong?.();
    });
    s.on('fizzle', () => this.say('Too much bashing! Steady: read the boulder first.', 'bad'));
    s.on('breach', (target) => {
      this.field.breach(target, s.breaches);
      expectLive();
      this.say(target.side === 'right' ? 'Crash! The vultures swung their boulder into the tower.' : 'Crash! An ogre smashed its boulder into the tower.', 'bad');
      opts.onBreach?.();
      progress();
    });
    s.on('finished', (finished) => {
      if (this.session !== s) return;
      // Let the last knock-out, or the last smash into the tower, play out before the results.
      const stopped = this.stopping;
      setTimeout(() => {
        if (this.session !== s) return;
        this.field.clear();
        opts.onFinished({ finished, defeatedKinds, session: s, completed: !stopped });
      }, stopped ? 0 : 2500);
    });

    progress();
    s.start(now());
  }
}
