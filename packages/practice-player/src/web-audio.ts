import type { Instrument, Metronome, ScheduledNote } from './types.js';

/**
 * Salamander Grand Piano samples (Alexander Holm, CC BY 3.0), as hosted by the Tone.js project.
 * Fine for trying things out. For an app, copy the samples to your own server or bundle them,
 * and credit "Salamander Grand Piano by Alexander Holm, CC BY 3.0".
 */
export const SALAMANDER_BASE_URL = 'https://tonejs.github.io/audio/salamander/';

/** Salamander sample names (every minor third from A0 to C8) and their MIDI numbers. */
export const SALAMANDER_SAMPLES: Record<string, number> = (() => {
  const names = ['C', 'Ds', 'Fs', 'A'];
  const out: Record<string, number> = { A0: 21 };
  for (let octave = 1; octave <= 7; octave++) {
    names.forEach((n, i) => (out[`${n}${octave}`] = 12 * (octave + 1) + i * 3));
  }
  out.C8 = 108;
  return out;
})();

export interface PianoSamplerOptions {
  /** Where the samples live. Defaults to the Tone.js-hosted Salamander set. */
  baseUrl?: string;
  /** Sample file name (without extension) to MIDI number. Defaults to the Salamander set. */
  samples?: Record<string, number>;
  /** File extension. Default "mp3". */
  extension?: string;
  /** Where to send the sound. Defaults to the context's speakers. */
  destination?: AudioNode;
  /** Overall volume, 0 to 1. Default 0.8. */
  volume?: number;
  /** Fade-out after a note's length, in seconds. Default 0.25. */
  release?: number;
  /** Replace `fetch`, for example to read bundled files in an Android app. */
  fetchSample?: (url: string) => Promise<ArrayBuffer>;
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** When it starts (audio clock). */
  at: number;
}

/**
 * A sampled piano on the Web Audio API. Each note plays the nearest recorded
 * sample, re-pitched by at most a semitone and a half, so it stays natural.
 */
export class PianoSampler implements Instrument {
  private readonly ctx: BaseAudioContext;
  private readonly options: Required<Omit<PianoSamplerOptions, 'destination' | 'fetchSample'>> &
    Pick<PianoSamplerOptions, 'fetchSample'>;
  private readonly output: GainNode;
  private buffers: Array<{ midi: number; buffer: AudioBuffer }> = [];
  private readonly voices = new Set<Voice>();

  constructor(ctx: BaseAudioContext, options: PianoSamplerOptions = {}) {
    this.ctx = ctx;
    this.options = {
      baseUrl: options.baseUrl ?? SALAMANDER_BASE_URL,
      samples: options.samples ?? SALAMANDER_SAMPLES,
      extension: options.extension ?? 'mp3',
      volume: options.volume ?? 0.8,
      release: options.release ?? 0.25,
      fetchSample: options.fetchSample,
    };
    this.output = ctx.createGain();
    this.output.gain.value = this.options.volume;
    this.output.connect(options.destination ?? ctx.destination);
  }

  get loaded(): boolean {
    return this.buffers.length > 0;
  }

  /** Download and decode the samples. Call once before playing. */
  async load(): Promise<void> {
    const { baseUrl, samples, extension, fetchSample } = this.options;
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const get =
      fetchSample ??
      (async (url: string) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Could not load piano sample ${url} (${res.status})`);
        return res.arrayBuffer();
      });
    const entries = await Promise.all(
      Object.entries(samples).map(async ([name, midi]) => ({
        midi,
        buffer: await this.ctx.decodeAudioData(await get(`${base}${encodeURIComponent(name)}.${extension}`)),
      })),
    );
    this.buffers = entries.sort((a, b) => a.midi - b.midi);
  }

  set volume(value: number) {
    this.output.gain.value = Math.max(0, Math.min(1, value));
  }

  get volume(): number {
    return this.output.gain.value;
  }

  playNote(note: ScheduledNote): void {
    const sample = nearest(this.buffers, note.midi);
    if (!sample) return;
    const source = this.ctx.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.value = 2 ** ((note.midi - sample.midi) / 12);

    const gain = this.ctx.createGain();
    const level = velocityToGain(note.velocity);
    const start = Math.max(note.time, this.ctx.currentTime);
    const releaseAt = start + note.duration;
    gain.gain.setValueAtTime(level, start);
    gain.gain.setValueAtTime(level, releaseAt);
    gain.gain.setTargetAtTime(0, releaseAt, this.options.release / 3);

    source.connect(gain).connect(this.output);
    source.start(start);
    source.stop(releaseAt + this.options.release * 2);
    const voice = { source, gain, at: start };
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      gain.disconnect();
    };
  }

  /** Take back the notes due to start at or after `time` (not yet sounding), so they can be scheduled again. */
  cancelFrom(time: number): void {
    for (const v of this.voices) {
      if (v.at < time - 1e-4) continue;
      try {
        v.source.stop(0);
      } catch {
        // already stopped
      }
      this.voices.delete(v);
      v.gain.disconnect();
    }
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(0, now, 0.015);
      try {
        v.source.stop(now + 0.08);
      } catch {
        // already stopped
      }
    }
  }
}

/** A short synthesised metronome click: higher and louder on the first beat of a bar. */
export class MetronomeClick implements Metronome {
  private readonly ctx: BaseAudioContext;
  private readonly output: GainNode;
  private readonly oscillators = new Set<OscillatorNode>();
  /** When each click or tap starts (audio clock). */
  private readonly starts = new WeakMap<OscillatorNode, number>();

  constructor(ctx: BaseAudioContext, options: { destination?: AudioNode; volume?: number } = {}) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = options.volume ?? 0.5;
    this.output.connect(options.destination ?? ctx.destination);
  }

  set volume(value: number) {
    this.output.gain.value = Math.max(0, Math.min(1, value));
  }

  click(time: number, accent: boolean): void {
    const start = Math.max(time, this.ctx.currentTime);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(accent ? 1 : 0.6, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.05);
    osc.connect(gain).connect(this.output);
    osc.start(start);
    osc.stop(start + 0.06);
    this.oscillators.add(osc);
    this.starts.set(osc, start);
    osc.onended = () => {
      this.oscillators.delete(osc);
      gain.disconnect();
    };
  }

  /** A finger click or knock in the music: a short, low, dry knock, unlike the beat's high tick. */
  tap(time: number, velocity: number): void {
    const start = Math.max(time, this.ctx.currentTime);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, start);
    osc.frequency.exponentialRampToValueAtTime(180, start + 0.04);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.4 + 0.6 * Math.max(0, Math.min(1, velocity)), start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.07);
    osc.connect(gain).connect(this.output);
    osc.start(start);
    osc.stop(start + 0.08);
    this.oscillators.add(osc);
    this.starts.set(osc, start);
    osc.onended = () => {
      this.oscillators.delete(osc);
      gain.disconnect();
    };
  }

  /** Take back the notes due to start at or after `time` (not yet sounding), so they can be scheduled again. */
  cancelFrom(time: number): void {
    for (const osc of this.oscillators) {
      if ((this.starts.get(osc) ?? 0) < time - 1e-4) continue;
      try {
        osc.stop(0);
      } catch {
        // already stopped
      }
      this.oscillators.delete(osc);
    }
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const osc of this.oscillators) {
      try {
        osc.stop(now);
      } catch {
        // already stopped
      }
    }
  }
}

function nearest<T extends { midi: number }>(list: T[], midi: number): T | undefined {
  let best: T | undefined;
  for (const item of list) {
    if (!best || Math.abs(item.midi - midi) < Math.abs(best.midi - midi)) best = item;
  }
  return best;
}

/** Map velocity (0–1) to gain with a gentle curve, so quiet notes stay audible. */
export function velocityToGain(velocity: number): number {
  const v = Math.max(0, Math.min(1, velocity));
  return 0.15 + 0.85 * v ** 1.5;
}
