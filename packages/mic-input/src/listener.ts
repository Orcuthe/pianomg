import { magnitudeSpectrum } from './fft.js';
import { detectNotes } from './notes.js';

/** A note heard by the microphone. The same shape as `@pianomg/midi-input` note-ons, so matchers take either. */
export interface MicNote {
  type: 'on';
  midi: number;
  /** A rough guess from how sudden the sound was, 0 to 1. */
  velocity: number;
  /** When the note was struck, in seconds on the clock passed to `push()` (moved to the page clock by `MicInput`). */
  time: number;
  source: 'mic';
  /** How sure the listener is, 0 to 1. */
  confidence: number;
}

export interface ListenerOptions {
  sampleRate: number;
  /** Samples analysed to name the notes, a power of two. Default 4096 (about 85 ms). Bigger is surer for low notes but slower. */
  windowSize?: number;
  /** Lowest and highest MIDI notes to listen for. Default C2 to C7 (36 to 96). */
  range?: readonly [number, number];
  /** The most notes heard at once. Default 4. */
  maxNotes?: number;
  /** How clearly a note must stand out, about 4 to 20. Default 9. */
  sensitivity?: number;
  /** How sudden a new sound must be to count as a key being struck. Default 1. Raise it in a noisy room. */
  onsetThreshold?: number;
}

const HOP = 256;
const ONSET_SIZE = 1024;
/** Onsets closer than this, in seconds, are one onset. */
const MIN_GAP = 0.05;

/**
 * Turns a stream of audio samples into notes. It waits for something to be struck (a sudden rise
 * in sound, which also catches a key played again while it rings), then names the notes that the
 * strike added.
 *
 * Pure and synchronous, so it runs the same in a browser, an audio worklet, Node or a test.
 * `MicInput` wires it to the microphone.
 */
export class PitchListener {
  readonly sampleRate: number;
  private readonly size: number;
  private readonly options: ListenerOptions;
  private readonly buffer: Float32Array;
  /** Samples received so far; also the absolute index of the next sample. */
  private total = 0;
  /** Clock time of sample 0. */
  private origin: number | undefined;
  private lastOnsetSpectrum: Float32Array | undefined;
  private nextHop = ONSET_SIZE;
  private flux: number[] = [];
  private rising = false;
  private lastOnset = -Infinity;
  private pending: Array<{ at: number; readyAt: number; before: Float32Array; strength: number }> = [];
  private expected: number[] = [];
  private suppressed = new Map<number, number>();
  private _level = 0;

  constructor(options: ListenerOptions) {
    this.options = options;
    this.sampleRate = options.sampleRate;
    this.size = options.windowSize ?? 4096;
    this.buffer = new Float32Array(this.size * 4);
  }

  /** The loudness of the last moment, 0 to 1, for a level meter. */
  get level(): number {
    return this._level;
  }

  /** Tell the listener what the learner should play next, so those notes are heard more readily. */
  expect(midis: Iterable<number>): void {
    this.expected = [...midis];
  }

  /** Notes the app is playing out loud until `until` (clock seconds), so the speaker isn't mistaken for the learner. */
  suppress(midis: Iterable<number>, until: number): void {
    for (const m of midis) this.suppressed.set(m, Math.max(until, this.suppressed.get(m) ?? 0));
  }

  /**
   * Add samples. `time` is the clock time of the first one, in seconds. Returns the notes found,
   * each timed to when it was struck. Calls may be any length.
   */
  push(samples: Float32Array, time?: number): MicNote[] {
    if (this.origin === undefined) this.origin = (time ?? 0) - this.total / this.sampleRate;
    else if (time !== undefined) {
      // Follow the clock if it drifts from the sample count (or samples were dropped).
      const expected = this.origin + this.total / this.sampleRate;
      if (Math.abs(time - expected) > 0.05) this.origin = time - this.total / this.sampleRate;
    }
    const found: MicNote[] = [];
    let offset = 0;
    while (offset < samples.length) {
      const take = Math.min(samples.length - offset, this.nextHop - this.total);
      for (let i = 0; i < take; i++) this.buffer[(this.total + i) % this.buffer.length] = samples[offset + i]!;
      this.total += take;
      offset += take;
      while (this.total >= this.nextHop) {
        this.hop(this.nextHop);
        this.nextHop += HOP;
      }
      found.push(...this.analyseReady());
    }
    return found;
  }

  private timeOf(sample: number): number {
    return (this.origin ?? 0) + sample / this.sampleRate;
  }

  /** The `length` samples ending at absolute index `end`. */
  private slice(end: number, length: number): Float32Array {
    const out = new Float32Array(length);
    const start = end - length;
    for (let i = 0; i < length; i++) {
      const at = start + i;
      out[i] = at < 0 ? 0 : this.buffer[at % this.buffer.length]!;
    }
    return out;
  }

  /** Every hop: watch for a sudden rise in sound (spectral flux on log magnitudes). */
  private hop(end: number) {
    const frame = this.slice(end, ONSET_SIZE);
    let sq = 0;
    for (let i = ONSET_SIZE - HOP; i < ONSET_SIZE; i++) sq += frame[i]! * frame[i]!;
    this._level = Math.min(1, Math.sqrt(sq / HOP) * 4);
    const spectrum = magnitudeSpectrum(frame);
    const binHz = this.sampleRate / ONSET_SIZE;
    const lo = Math.max(1, Math.floor(40 / binHz));
    const hi = Math.min(spectrum.length - 1, Math.ceil(6000 / binHz));
    let flux = 0;
    const prev = this.lastOnsetSpectrum;
    for (let k = lo; k <= hi; k++) {
      const now = Math.log1p(1000 * spectrum[k]!);
      const then = prev ? Math.log1p(1000 * prev[k]!) : now;
      if (now > then) flux += now - then;
    }
    flux /= hi - lo + 1;
    this.lastOnsetSpectrum = spectrum;

    // A peak above the recent typical level, and above an absolute floor so silence stays silent.
    const recent = this.flux.slice(-24);
    const typical = recent.length ? median(recent) : 0;
    const threshold = Math.max(0.12, typical * 1.8 + 0.06) * (this.options.onsetThreshold ?? 1);
    this.flux.push(flux);
    if (this.flux.length > 64) this.flux.shift();
    const before = this.flux.at(-2) ?? 0;
    if (flux > threshold && flux >= before) {
      this.rising = true;
    } else if (this.rising && flux < before) {
      // The previous hop was the peak. The attack sits near the middle of its window.
      this.rising = false;
      const at = end - HOP - ONSET_SIZE / 2;
      const time = this.timeOf(at);
      if (time - this.lastOnset >= MIN_GAP) {
        this.lastOnset = time;
        // What was ringing just before, to subtract, and when enough after the strike has arrived.
        const start = Math.max(0, at - HOP);
        this.pending.push({ at, readyAt: start + this.size, before: magnitudeSpectrum(this.slice(start, this.size)), strength: before });
      }
    } else if (flux <= threshold) {
      this.rising = false;
    }
  }

  private analyseReady(): MicNote[] {
    const out: MicNote[] = [];
    while (this.pending.length && this.pending[0]!.readyAt <= this.total) {
      const p = this.pending.shift()!;
      const after = magnitudeSpectrum(this.slice(p.readyAt, this.size));
      // Only what the strike added: notes still ringing from before are mostly gone from the difference.
      const added = new Float32Array(after.length);
      for (let k = 0; k < after.length; k++) added[k] = Math.max(0, after[k]! - p.before[k]! * 1.1);
      const time = this.timeOf(p.at);
      for (const [m, until] of this.suppressed) if (until < time) this.suppressed.delete(m);
      const notes = detectNotes(added, {
        sampleRate: this.sampleRate,
        size: this.size,
        range: this.options.range,
        maxNotes: this.options.maxNotes,
        sensitivity: this.options.sensitivity,
        expected: this.expected,
        suppressed: this.suppressed.keys(),
      });
      const velocity = Math.min(1, 0.2 + p.strength);
      for (const n of notes) out.push({ type: 'on', midi: n.midi, velocity, time, source: 'mic', confidence: n.confidence });
    }
    return out;
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}
