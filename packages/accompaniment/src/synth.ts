import type { BackingInstrument, ScheduledBacking } from './track.js';

export interface BackingSynthOptions {
  /** Where to send the sound. Defaults to the context's speakers. */
  destination?: AudioNode;
  /** Overall volume, 0 to 1. Default 0.6. */
  volume?: number;
}

interface Voice {
  sources: AudioScheduledSourceNode[];
  env: GainNode;
  /** When it starts (audio clock). */
  at?: number;
}

/**
 * A small synthesised band on the Web Audio API: a round bass, a soft string-like pad for the
 * chords, and kick, snare and hi-hat made from noise. No sample files, so it works offline and
 * starts instantly. Kept gentle and in the background, so the piano stays in front.
 */
export class BackingSynth implements BackingInstrument {
  private readonly ctx: BaseAudioContext;
  private readonly output: GainNode;
  private readonly voices = new Set<Voice>();
  private noise: AudioBuffer | null = null;

  constructor(ctx: BaseAudioContext, options: BackingSynthOptions = {}) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = clamp01(options.volume ?? 0.6);
    this.output.connect(options.destination ?? ctx.destination);
  }

  set volume(value: number) {
    this.output.gain.setTargetAtTime(clamp01(value), this.ctx.currentTime, 0.02);
  }

  get volume(): number {
    return this.output.gain.value;
  }

  play(s: ScheduledBacking): void {
    const t = Math.max(s.time, this.ctx.currentTime);
    switch (s.sound) {
      case 'bass':
        for (const midi of s.midi) this.bass(midi, s.velocity, t, s.duration);
        return;
      case 'chord':
        this.pad(s.midi, s.velocity, t, s.duration);
        return;
      case 'kick':
        return this.kick(s.velocity, t);
      case 'snare':
        return this.snare(s.velocity, t);
      case 'hat':
        return this.hat(s.velocity, t);
    }
  }

  /** Take back the notes due to start at or after `time` (not yet sounding), so they can be scheduled again. */
  cancelFrom(time: number): void {
    for (const v of this.voices) {
      if (v.at === undefined || v.at < time - 1e-4) continue;
      for (const s of v.sources) {
        try {
          s.stop(0);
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
      v.env.gain.setTargetAtTime(0, now, 0.02);
      for (const s of v.sources) {
        try {
          s.stop(now + 0.12);
        } catch {
          // already stopped
        }
      }
    }
  }

  // ---- instruments ---------------------------------------------------------------

  private bass(midi: number, velocity: number, t: number, duration: number) {
    const ctx = this.ctx;
    const f = hz(midi);
    const env = ctx.createGain();
    const level = 0.55 * velocity;
    const end = t + duration;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.01);
    env.gain.setTargetAtTime(level * 0.6, t + 0.01, 0.25);
    env.gain.setTargetAtTime(0, end, 0.06);
    // A filtered saw adds the overtones that let a bass line be heard on small phone speakers.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(f * 6, t);
    filter.frequency.exponentialRampToValueAtTime(f * 2.5, t + 0.3);
    filter.Q.value = 2;
    filter.connect(env).connect(this.output);
    const saw = osc(ctx, 'sawtooth', f, 0.35, filter);
    const sub = osc(ctx, 'sine', f, 0.9, filter);
    this.start([saw, sub], env, t, end + 0.4);
  }

  private pad(midis: number[], velocity: number, t: number, duration: number) {
    if (!midis.length) return;
    const ctx = this.ctx;
    const env = ctx.createGain();
    const level = (0.22 * velocity) / Math.sqrt(midis.length);
    const end = t + duration;
    const attack = Math.min(0.12, duration / 3);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + attack);
    env.gain.setValueAtTime(level, Math.max(t + attack, end - 0.02));
    env.gain.setTargetAtTime(0, Math.max(t + attack, end - 0.02), 0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    filter.connect(env).connect(this.output);
    const sources: OscillatorNode[] = [];
    for (const midi of midis) {
      const f = hz(midi);
      sources.push(osc(ctx, 'sawtooth', f * 0.998, 0.4, filter), osc(ctx, 'sawtooth', f * 1.002, 0.4, filter), osc(ctx, 'sine', f, 0.6, filter));
    }
    this.start(sources, env, t, end + 0.5);
  }

  private kick(velocity: number, t: number) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.9 * velocity, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    env.connect(this.output);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    o.connect(env);
    this.start([o], env, t, t + 0.3);
  }

  private snare(velocity: number, t: number) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.45 * velocity, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    env.connect(this.output);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.7;
    filter.connect(env);
    const noise = this.noiseSource();
    noise.connect(filter);
    const body = osc(ctx, 'triangle', 190, 0.5, env);
    this.start([noise, body], env, t, t + 0.18);
  }

  private hat(velocity: number, t: number) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.22 * velocity, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    env.connect(this.output);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    filter.connect(env);
    const noise = this.noiseSource();
    noise.connect(filter);
    this.start([noise], env, t, t + 0.06);
  }

  // ---- helpers ---------------------------------------------------------------------

  private start(sources: AudioScheduledSourceNode[], env: GainNode, t: number, stop: number) {
    const voice = { sources, env, at: t };
    for (const s of sources) {
      s.start(t);
      s.stop(stop);
    }
    this.voices.add(voice);
    sources[0]!.onended = () => {
      this.voices.delete(voice);
      env.disconnect();
    };
  }

  private noiseSource(): AudioBufferSourceNode {
    if (!this.noise) {
      const length = Math.floor(this.ctx.sampleRate * 0.5);
      this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      // A fixed pseudo-random sequence, so every hit sounds the same.
      let x = 12345;
      for (let i = 0; i < length; i++) {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        data[i] = (x / 0x3fffffff) - 1;
      }
    }
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    return source;
  }
}

function osc(ctx: BaseAudioContext, type: OscillatorType, frequency: number, gain: number, to: AudioNode): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = frequency;
  const g = ctx.createGain();
  g.gain.value = gain;
  o.connect(g).connect(to);
  return o;
}

function hz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
