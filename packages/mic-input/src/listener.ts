import { magnitudeSpectrum } from './fft.js';
import { detectNotes, midiToFrequency, peakFrequency, peakNear, salience } from './notes.js';
import { gainsPerBin, type EchoProfile } from './echo.js';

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
  /** How the app's own sound reaches the microphone, from `measureEcho`, so it can be taken out. Pass the app's sound to `push()` too. */
  echo?: EchoProfile | null;
  /**
   * Check each note again this many seconds later before reporting it (`true` is 0.1 s), and drop it
   * unless it is still ringing, and then at a steady pitch over a further 0.05 s, as a piano string does. Knocks, claps and thuds
   * die away too fast, and voices waver in pitch, so they aren't taken for notes. Notes keep the
   * time they were struck; they are only reported a little later. Default off.
   */
  confirm?: boolean | number;
}

/** In a confirmed note, how much of its strength must remain at the second look. */
const SUSTAIN = 0.3;
/** In a confirmed note, how far its pitch may drift between the two looks, in cents. */
const STEADY_CENTS = 25;
/**
 * A confirmed note's pitch is compared between the second look and a third, this many seconds
 * later. The first look can't be used for pitch: it starts at the strike, so it often catches the
 * note half-arrived and measures it flat or sharp, which threw away good notes. (Found replaying a
 * real check-up: a loud E4 and B3 were lost this way, and the child, unheard, moved on.)
 */
const THIRD_LOOK = 0.05;

const HOP = 256;
const ONSET_SIZE = 1024;
/** Onsets closer than this, in seconds, are one onset. */
const MIN_GAP = 0.05;
/** The longest speaker delay the listener can allow for, in seconds. */
const MAX_ECHO_DELAY = 0.7;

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
  private lastEcho: Float32Array | undefined;
  private nextHop = ONSET_SIZE;
  private flux: number[] = [];
  private rising = false;
  private lastOnset = -Infinity;
  private pending: Array<{ at: number; readyAt: number; before: Float32Array; echoBefore: Float32Array | null; strength: number }> = [];
  private expected: number[] = [];
  /** Notes the app is playing out loud: key → the stretches of clock time [from, until] it sounds. */
  private suppressed = new Map<number, Array<[number, number]>>();
  private _level = 0;
  /** What the app played, sample for sample with the microphone, when it is passed to `push()`. */
  private reference: Float32Array | null = null;
  private echo: { delay: number; strength: number; short: Float32Array; long: Float32Array } | null = null;

  constructor(options: ListenerOptions) {
    this.options = { ...options };
    this.sampleRate = options.sampleRate;
    this.size = options.windowSize ?? 4096;
    this.buffer = new Float32Array(this.size * 4);
    this.setEcho(options.echo ?? null);
  }

  /** How sudden a new sound must be to count as a key being struck. 1 is normal; raise it in a noisy room. */
  get onsetThreshold(): number {
    return this.options.onsetThreshold ?? 1;
  }

  set onsetThreshold(value: number) {
    this.options.onsetThreshold = value;
  }

  /**
   * Take the app's own sound out of what is heard, using a profile from `measureEcho`. Then pass what
   * the app plays to `push()` as `reference`. `null` stops.
   */
  setEcho(profile: EchoProfile | null): void {
    this.lastEcho = undefined;
    if (!profile) {
      this.echo = null;
      return;
    }
    const delay = Math.max(0, Math.min(MAX_ECHO_DELAY, profile.delay));
    this.echo = {
      delay: Math.round(delay * this.sampleRate),
      strength: profile.strength ?? 2,
      short: gainsPerBin(profile, this.sampleRate, ONSET_SIZE),
      long: gainsPerBin(profile, this.sampleRate, this.size),
    };
  }

  /** Whether the app's own sound is being taken out. */
  get removingEcho(): boolean {
    return this.echo !== null;
  }

  /** The loudness of the last moment, 0 to 1, for a level meter. */
  get level(): number {
    return this._level;
  }

  /** Tell the listener what the learner should play next, so those notes are heard more readily. */
  expect(midis: Iterable<number>): void {
    this.expected = [...midis];
  }

  /**
   * Notes the app is playing out loud until `until` (clock seconds), so the speaker isn't mistaken for the learner;
   * from `from`, if they start later (the app plans its notes ahead), so the learner's own notes before then count.
   */
  suppress(midis: Iterable<number>, until: number, from = -Infinity): void {
    for (const m of midis) {
      const spans = this.suppressed.get(m) ?? [];
      const overlap = spans.find(([a, b]) => from <= b && until >= a);
      if (overlap) {
        overlap[0] = Math.min(overlap[0], from);
        overlap[1] = Math.max(overlap[1], until);
      } else spans.push([from, until]);
      this.suppressed.set(m, spans);
    }
  }

  /**
   * Add samples. `time` is the clock time of the first one, in seconds. Returns the notes found,
   * each timed to when it was struck. Calls may be any length.
   *
   * `reference` is what the app played out loud over the same moments, sample for sample, so that
   * with `setEcho()` its sound can be taken out.
   */
  push(samples: Float32Array, time?: number, reference?: Float32Array): MicNote[] {
    if (reference && !this.reference) {
      let n = 1;
      while (n < this.size * 4 + MAX_ECHO_DELAY * this.sampleRate) n *= 2;
      this.reference = new Float32Array(n);
    }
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
      if (this.reference) {
        const ref = this.reference;
        for (let i = 0; i < take; i++) ref[(this.total + i) % ref.length] = reference ? reference[offset + i] ?? 0 : 0;
      }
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
  private slice(end: number, length: number, from: Float32Array = this.buffer): Float32Array {
    const out = new Float32Array(length);
    const start = end - length;
    for (let i = 0; i < length; i++) {
      const at = start + i;
      out[i] = at < 0 ? 0 : from[at % from.length]!;
    }
    return out;
  }

  /**
   * The app's own sound as the microphone should hear it over the `length` samples ending at `end`:
   * what the app played, delayed and at the measured loudness, smeared over neighbouring bins as a
   * room does. Null when the app's sound isn't being taken out.
   */
  private echoSpectrum(end: number, length: number): Float32Array | null {
    const echo = this.echo;
    if (!echo || !this.reference) return null;
    const gains = length === ONSET_SIZE ? echo.short : echo.long;
    const at = end - echo.delay;
    const app = magnitudeSpectrum(this.slice(at, length, this.reference));
    if (length !== ONSET_SIZE) {
      // A long window: allow for the sound from just before it still ringing in the room.
      const earlier = magnitudeSpectrum(this.slice(at - length / 2, length, this.reference));
      for (let k = 0; k < app.length; k++) app[k] = Math.max(app[k]!, 0.5 * earlier[k]!);
    }
    const out = new Float32Array(app.length);
    for (let k = 0; k < app.length; k++) out[k] = gains[k]! * Math.max(app[k]!, app[k - 1] ?? 0, app[k + 1] ?? 0);
    return out;
  }

  /** Every hop: watch for a sudden rise in sound (spectral flux on log magnitudes). */
  private hop(end: number) {
    let sq = 0;
    for (let i = end - HOP; i < end; i++) {
      const v = this.buffer[(i + this.buffer.length) % this.buffer.length]!;
      sq += v * v;
    }
    this._level = Math.min(1, Math.sqrt(sq / HOP) * 4);
    const spectrum = magnitudeSpectrum(this.slice(end, ONSET_SIZE));
    // The app's own sound, to tell its rises from the piano's.
    const echo = this.echoSpectrum(end, ONSET_SIZE);
    const strength = this.echo?.strength ?? 1;
    const binHz = this.sampleRate / ONSET_SIZE;
    const lo = Math.max(1, Math.floor(40 / binHz));
    const hi = Math.min(spectrum.length - 1, Math.ceil(6000 / binHz));
    let flux = 0;
    const prev = this.lastOnsetSpectrum;
    const prevEcho = this.lastEcho;
    for (let k = lo; k <= hi; k++) {
      const now = Math.log1p(1000 * spectrum[k]!);
      const then = prev ? Math.log1p(1000 * prev[k]!) : now;
      let rise = now - then;
      if (echo && prevEcho && rise > 0) {
        // How much the app's sound rose here, counted as far as it is what the microphone hears.
        const appRise = Math.log1p(1000 * echo[k]!) - Math.log1p(1000 * prevEcho[k]!);
        if (appRise > 0) rise -= strength * appRise * Math.min(1, echo[k]! / (spectrum[k]! + 1e-9));
      }
      if (rise > 0) flux += rise;
    }
    flux /= hi - lo + 1;
    this.lastEcho = echo ?? undefined;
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
        this.pending.push({ at, readyAt: start + this.size, before: magnitudeSpectrum(this.slice(start, this.size)), echoBefore: this.echoSpectrum(start, this.size), strength: before });
      }
    } else if (flux <= threshold) {
      this.rising = false;
    }
  }

  private analyseReady(): MicNote[] {
    const out: MicNote[] = [];
    const confirm = this.options.confirm === true ? 0.1 : this.options.confirm || 0;
    const extra = Math.round(confirm * this.sampleRate);
    const third = extra > 0 ? Math.round(THIRD_LOOK * this.sampleRate) : 0;
    while (this.pending.length && this.pending[0]!.readyAt + extra + third <= this.total) {
      const p = this.pending.shift()!;
      const after = magnitudeSpectrum(this.slice(p.readyAt, this.size));
      // Only what the strike added: notes still ringing from before are mostly gone from the difference.
      // And less whatever the app's own sound added over the same moments.
      const echoAfter = this.echoSpectrum(p.readyAt, this.size);
      const strength = this.echo?.strength ?? 1;
      const added = new Float32Array(after.length);
      for (let k = 0; k < after.length; k++) {
        const app = echoAfter && p.echoBefore ? strength * Math.max(0, echoAfter[k]! - p.echoBefore[k]!) : 0;
        added[k] = Math.max(0, after[k]! - p.before[k]! * 1.1 - app);
      }
      const time = this.timeOf(p.at);
      const quiet: number[] = [];
      for (const [m, spans] of this.suppressed) {
        const left = spans.filter(([, until]) => until >= time);
        if (!left.length) this.suppressed.delete(m);
        else {
          this.suppressed.set(m, left);
          if (left.some(([from]) => from <= time)) quiet.push(m);
        }
      }
      const notes = detectNotes(added, {
        sampleRate: this.sampleRate,
        size: this.size,
        range: this.options.range,
        maxNotes: this.options.maxNotes,
        sensitivity: this.options.sensitivity,
        expected: this.expected,
        suppressed: quiet,
      });
      const velocity = Math.min(1, 0.2 + p.strength);
      const kept = extra > 0 ? this.confirmed(notes.map((n) => n.midi), after, p.before, p.readyAt + extra, p.readyAt + extra + third) : null;
      for (const n of notes) if (!kept || kept.has(n.midi)) out.push({ type: 'on', midi: n.midi, velocity, time, source: 'mic', confidence: n.confidence });
    }
    return out;
  }

  /**
   * Of the notes found in the window `first` (with `before`, what was ringing before the strike),
   * those still there in the window ending at sample `end`: still ringing, with at least `SUSTAIN`
   * of their strength, and at the same pitch there and in the window ending at `thirdEnd`, within
   * `STEADY_CENTS`.
   */
  private confirmed(midis: readonly number[], first: Float32Array, before: Float32Array, end: number, thirdEnd: number): Set<number> {
    const later = magnitudeSpectrum(this.slice(end, this.size));
    let third: Float32Array | null = null;
    const kept = new Set<number>();
    const { sampleRate, size } = this;
    for (const midi of midis) {
      const then = salience(first, midi, sampleRate, size).sum - salience(before, midi, sampleRate, size).sum;
      const now = salience(later, midi, sampleRate, size).sum;
      if (now < SUSTAIN * Math.max(0, then)) continue;
      // Still ringing: now check it holds a steady pitch, as a string does and a voice doesn't.
      third ??= magnitudeSpectrum(this.slice(thirdEnd, size));
      const [x, y] = [later, third];
      // Compare the pitch on the note's strongest harmonic, where it is measured most precisely.
      const f0 = midiToFrequency(midi);
      let harmonic = 1;
      let strongest = 0;
      for (let h = 1; h <= 8 && f0 * h <= sampleRate * 0.45; h++) {
        const p = peakNear(x, f0 * h, sampleRate, size);
        if (p > strongest) {
          strongest = p;
          harmonic = h;
        }
      }
      const a = peakFrequency(x, f0 * harmonic, sampleRate, size);
      const b = peakFrequency(y, f0 * harmonic, sampleRate, size);
      if (a === null || b === null || Math.abs(1200 * Math.log2(b / a)) > STEADY_CENTS) continue;
      kept.add(midi);
    }
    return kept;
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}
