import { TargetSession, parseNote, type TargetEvents, type TargetSettings } from '@pianomg/drill-engine';
import type { OgreKind } from '@pianomg/keyquest-core';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { Battlefield } from './siegeart.js';

const now = () => performance.now() / 1000;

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
}

/** Runs one defence on the battlefield: ogres walk every frame, keys stop them. */
export class SiegeRun {
  private session: TargetSession | null = null;
  private stopping = false;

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
        for (const target of s.live) this.field.place(target, s.progress(target, t));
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

  stop(): void {
    this.stopping = true;
    this.session?.finish(now());
  }

  private say(text: string, tone: 'good' | 'bad' | 'plain' = 'plain') {
    this.el.feedback.textContent = text;
    this.el.feedback.dataset.tone = tone;
  }

  run(opts: { title: string; waveNumber: number; walls: number; settings: TargetSettings; landmarks: boolean; onFinished(outcome: SiegeOutcome): void }): void {
    this.stopping = false;
    this.field.reset(opts.landmarks);
    this.strip.fit(opts.settings.pool.map((n) => n.pitch.midi));
    this.strip.clear();
    const s = new TargetSession(opts.settings);
    this.session = s;
    const defeatedKinds: OgreKind[] = [];
    this.el.title.textContent = opts.title;
    const expectLive = () => this.inputs.expect(s.live.map((t) => t.note.pitch.midi));
    const progress = () => {
      const walls = '■'.repeat(Math.max(0, opts.walls - s.breaches)) + '□'.repeat(Math.min(opts.walls, s.breaches));
      this.el.progress.innerHTML = '';
      this.el.progress.append(`Wave ${opts.waveNumber} · ${s.defeated} of ${opts.settings.count} stopped · Wall `);
      const w = document.createElement('span');
      w.className = 'walls';
      w.textContent = walls;
      this.el.progress.append(w);
    };
    const flash = (midi: number, mark: 'right' | 'wrong') => {
      this.strip.mark(midi, mark);
      setTimeout(() => this.strip.mark(midi, null), mark === 'right' ? 350 : 700);
    };

    s.on('spawn', (target) => {
      this.field.spawn(target);
      expectLive();
      if (target.index === 0) this.say('Here they come! Read each boulder and play its note.');
    });
    s.on('hit', ({ target, note, defeated }) => {
      flash(note.pitch.midi, 'right');
      if (defeated) {
        this.field.defeat(target);
        defeatedKinds.push((target.tag ?? 'grunt') as OgreKind);
        const who = target.tag === 'chieftain' ? 'The chieftain is beaten!' : target.tag === 'brute' ? 'The brute falls!' : 'Down it goes!';
        this.say(who, 'good');
      } else {
        this.field.stagger(target);
        this.say(`Hit! It staggers and lifts its boulder to a new note: ${target.hitsLeft} more ${target.hitsLeft === 1 ? 'hit' : 'hits'}.`, 'good');
      }
      expectLive();
      progress();
    });
    s.on('wrong', (w) => {
      flash(w.midi, 'wrong');
      if (w.target) this.field.miss(w.target, parseNote(w.played), s.progress(w.target, now()));
      this.say(`That was ${w.played}: missed!`, 'bad');
    });
    s.on('fizzle', () => this.say('Too much bashing! Steady: read the boulder first.', 'bad'));
    s.on('breach', (target) => {
      this.field.breach(target, s.breaches);
      expectLive();
      this.say('Crash! An ogre reached the wall.', 'bad');
      progress();
    });
    s.on('finished', (finished) => {
      if (this.session !== s) return;
      this.field.clear();
      opts.onFinished({ finished, defeatedKinds, session: s, completed: !this.stopping });
    });

    progress();
    s.start(now());
  }
}
