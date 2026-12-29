import { MetronomeClick } from '@pianomg/practice-player';
import { BackingSynth, type ScheduledBacking } from '@pianomg/accompaniment';
import { lowBoostWeight } from './speakers.js';

/** A note for the synth: times in audio-context seconds. */
export interface SynthNote {
  midi: number;
  velocity: number;
  time: number;
  duration: number;
}

/** A simple synthesised piano, so the app works offline with no sample files to download. */
export class SynthPiano {
  private readonly out: GainNode;
  private readonly voices = new Set<{ oscs: OscillatorNode[]; env: GainNode; at: number }>();
  /** Small speakers: make very low notes heard (louder upper partials, a little louder overall). */
  lowBoost = false;

  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode = ctx.destination,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.32;
    const comp = ctx.createDynamicsCompressor();
    this.out.connect(comp).connect(destination);
  }

  playNote(note: SynthNote): void {
    const ctx = this.ctx;
    const t = Math.max(note.time, ctx.currentTime);
    const f = 440 * 2 ** ((note.midi - 69) / 12);
    const boost = this.lowBoost ? lowBoostWeight(f) : 0;
    const level = (0.15 + 0.85 * note.velocity ** 1.5) * (1 + 0.35 * boost);
    const decay = 0.6 + 2.4 * (1 - (note.midi - 21) / 87); // low notes ring longer
    const end = t + note.duration;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, f * 9), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(f * 2, 400), t + decay);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.006);
    env.gain.setTargetAtTime(level * 0.25, t + 0.006, decay / 2.5);
    env.gain.setTargetAtTime(0, end, 0.09);
    filter.connect(env).connect(this.out);
    // Boosted, the 2nd to 4th partials are louder: small speakers can play them, and the ear hears the low note in them.
    const partials: Array<[number, number, OscillatorType]> = [
      [1, 1, 'triangle'],
      [2, 0.35 + 0.55 * boost, 'sine'],
      [3, 0.12 + 0.4 * boost, 'sine'],
      [4.01, 0.06 + 0.25 * boost, 'sine'],
    ];
    const oscs = partials.map(([mult, gain, type]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      g.gain.value = gain;
      o.connect(g).connect(filter);
      o.start(t);
      o.stop(end + 0.6);
      return o;
    });
    const voice = { oscs, env, at: t };
    this.voices.add(voice);
    oscs[0]!.onended = () => {
      this.voices.delete(voice);
      env.disconnect();
    };
  }

  /** Take back the notes due to start at or after `time` (not yet sounding), so they can be played again. */
  cancelFrom(time: number): void {
    for (const v of this.voices) {
      if (v.at < time - 1e-4) continue;
      for (const o of v.oscs) {
        try {
          o.stop(0);
        } catch {
          // already stopped
        }
      }
      this.voices.delete(v);
      v.env.disconnect();
    }
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      v.env.gain.cancelScheduledValues(now);
      v.env.gain.setTargetAtTime(0, now, 0.015);
      for (const o of v.oscs) {
        try {
          o.stop(now + 0.1);
        } catch {
          // already stopped
        }
      }
    }
  }
}

/**
 * The app's one audio context, made on the first tap because browsers only allow sound after one.
 * `onPlay` hears every note the app plays out loud, so the microphone can ignore them.
 */
export class Audio {
  ctx: AudioContext | null = null;
  /** Everything the app plays passes through here on its way to the speakers, so the microphone can tell it from the piano. */
  master: GainNode | null = null;
  piano: SynthPiano | null = null;
  private boostLow = false;
  metronome: MetronomeClick | null = null;
  backing: BackingSynth | null = null;
  private backingLevel = 0.6;
  onPlay: ((note: SynthNote) => void) | null = null;
  /**
   * This tablet's sound delay, set by lining up the sound and the picture (Settings), in seconds; null to use the
   * figure the device reports.
   */
  soundDelaySet: number | null = null;

  /** The delay the device reports between sending a sound and it leaving the speaker, in seconds. */
  /**
   * The delay the device reports, held steady: Android (Bluetooth especially) reports a figure that wobbles from
   * moment to moment, and the place marker and the judging both follow it. It only moves when it changes by more
   * than 30 milliseconds, such as when headphones are connected.
   */
  get reportedDelay(): number {
    const c = this.ctx;
    const now = c ? c.outputLatency || c.baseLatency || 0 : 0;
    if (this.steadyDelay === null || Math.abs(now - this.steadyDelay) > 0.03) this.steadyDelay = now;
    return this.steadyDelay;
  }
  private steadyDelay: number | null = null;

  /** How long a sound takes to be heard: as lined up on this tablet, else as the device reports. */
  get soundDelay(): number {
    return this.soundDelaySet ?? this.reportedDelay;
  }

  /**
   * Whether the sound engine must keep running though silent: the music playing (it may be waiting for the pupil),
   * or the microphone listening, which hears through it. Set by the app.
   */
  keepRunning: () => boolean = () => false;
  /** When a sound was last played (page clock, seconds). */
  private lastSound = 0;

  /**
   * Pause the sound engine after a minute of silence, or when the app is out of sight, to save battery: a running
   * engine keeps the tablet's audio hardware busy even when silent. The next sound starts it again.
   */
  private watchIdle(): void {
    const rest = () => {
      const ctx = this.ctx;
      if (ctx && ctx.state === 'running' && !this.keepRunning()) void ctx.suspend();
    };
    window.setInterval(() => {
      if (performance.now() / 1000 - this.lastSound > 60) rest();
    }, 15_000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) rest();
    });
  }

  /** A sound is about to play: note it, and wake the engine if it was resting. */
  private sounding(): void {
    this.lastSound = performance.now() / 1000;
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  /** Hands played softly, as a guide under the learner's own playing. */
  quietHands: readonly string[] = [];

  readonly clock = { get currentTime(): number { return audio.ctx?.currentTime ?? 0; } };
  readonly instrument = {
    playNote: (n: SynthNote & { hand?: string }) => {
      this.sounding();
      if (n.hand && this.quietHands.includes(n.hand)) n = { ...n, velocity: n.velocity * 0.3 };
      this.piano?.playNote(n);
      this.onPlay?.(n);
    },
    stopAll: () => this.piano?.stopAll(),
    cancelFrom: (time: number) => this.piano?.cancelFrom(time),
  };
  readonly click = {
    click: (time: number, accent: boolean) => {
      this.sounding();
      this.metronome?.click(time, accent);
    },
    // An unpitched note in the music (a finger click, a knock).
    tap: (time: number, velocity: number) => {
      this.sounding();
      this.metronome?.tap(time, velocity);
    },
    stopAll: () => (this.metronome as { stopAll?: () => void } | null)?.stopAll?.(),
    cancelFrom: (time: number) => this.metronome?.cancelFrom(time),
  };
  /** The backing band. Its bass and chord notes go to `onPlay` too, so the microphone ignores them. */
  readonly band = {
    play: (s: ScheduledBacking) => {
      this.sounding();
      this.backing?.play(s);
      for (const midi of s.midi) this.onPlay?.({ midi, velocity: s.velocity, time: s.time, duration: s.duration });
    },
    stopAll: () => this.backing?.stopAll(),
    cancelFrom: (time: number) => this.backing?.cancelFrom(time),
  };

  /** Boost very low notes, for small speakers. */
  set lowBoost(on: boolean) {
    this.boostLow = on;
    if (this.piano) this.piano.lowBoost = on;
  }

  /** Backing band volume, 0 to 1. */
  setBackingVolume(volume: number): void {
    this.backingLevel = volume;
    if (this.backing) this.backing.volume = volume;
  }

  ensure(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.piano = new SynthPiano(this.ctx, this.master);
      this.piano.lowBoost = this.boostLow;
      this.metronome = new MetronomeClick(this.ctx, { volume: 0.35, destination: this.master });
      this.backing = new BackingSynth(this.ctx, { volume: this.backingLevel, destination: this.master });
      this.watchIdle();
    }
    this.lastSound = performance.now() / 1000;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** Sound a key the learner pressed on the screen or computer keyboard, which make no sound of their own. */
  sound(midi: number): void {
    if (!this.ctx || !this.piano) return;
    this.sounding();
    this.piano.playNote({ midi, velocity: 0.7, time: this.ctx.currentTime, duration: 0.5 });
  }
}

export const audio = new Audio();
