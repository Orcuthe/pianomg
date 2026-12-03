/**
 * Hearing past the app's own sound. When the app plays through a speaker (the backing band, the
 * metronome, the other hand), the microphone hears it as well as the piano. The app knows exactly
 * what it is playing, so if it also knows how that sound reaches the microphone (how late, and how
 * loud at each pitch), it can take that out of what the microphone hears and judge only the piano.
 *
 * `measureEcho` learns that from a short recording of a test pattern, `PitchListener.setEcho` uses it.
 */
import { magnitudeSpectrum } from './fft.js';

/** How the app's sound reaches the microphone, learnt by `measureEcho`. Plain data, safe to save as JSON. */
export interface EchoProfile {
  /** Seconds from the app's sound being made to it reaching the microphone (speaker, air and microphone delays together). */
  delay: number;
  /** How loud the app's sound is at the microphone, per frequency band (see `ECHO_BANDS`), as a share of how loud it was made. */
  gains: number[];
  /** How generously to take the app's sound out: 1 takes out just the measured amount. Default 2. */
  strength?: number;
}

/** Band edges in Hz for `EchoProfile.gains`: 30 bands, a third of an octave or so each, 30 Hz to 16 kHz. */
export const ECHO_BANDS: readonly number[] = Array.from({ length: 31 }, (_, i) => 30 * (16000 / 30) ** (i / 30));

/** The profile's gain for each bin of an FFT of `size` samples. */
export function gainsPerBin(profile: EchoProfile, sampleRate: number, size: number): Float32Array {
  const out = new Float32Array(size / 2);
  const binHz = sampleRate / size;
  let band = 0;
  for (let k = 0; k < out.length; k++) {
    const f = k * binHz;
    while (band < profile.gains.length - 1 && f >= ECHO_BANDS[band + 1]!) band++;
    out[k] = profile.gains[band] ?? 0;
  }
  return out;
}

export interface EchoMeasurement {
  /** False when the microphone didn't hear the app at all, as with headphones. */
  heard: boolean;
  /** How the app's sound reaches the microphone, when it was heard. */
  profile: EchoProfile | null;
  /** How sure the delay is, 0 to 1. */
  certainty: number;
  /** How loud the app was at the microphone, 0 to 1, against the room's own noise. */
  loudness: number;
}

export interface MeasureEchoOptions {
  /** The longest delay to look for, in seconds. Default 0.6 (Bluetooth speakers can be this slow). */
  maxDelay?: number;
}

const BLOCK = 128;

/**
 * Learn how the app's sound reaches the microphone. `mic` is what the microphone recorded while the
 * app played a test pattern; `reference` is exactly what the app played, sample for sample on the same
 * clock. The pattern should have clear starts (drums, clicks, notes) and cover low and high sounds.
 */
export function measureEcho(mic: Float32Array, reference: Float32Array, sampleRate: number, options: MeasureEchoOptions = {}): EchoMeasurement {
  const length = Math.min(mic.length, reference.length);
  const maxLag = Math.ceil(((options.maxDelay ?? 0.6) * sampleRate) / BLOCK);
  const blocks = Math.floor(length / BLOCK);
  const none: EchoMeasurement = { heard: false, profile: null, certainty: 0, loudness: 0 };
  if (blocks < maxLag * 2) return none;

  // 1. The delay: line up the moments the sound suddenly gets louder.
  const rises = (x: Float32Array) => {
    const out = new Float64Array(blocks);
    let prev = 0;
    for (let b = 0; b < blocks; b++) {
      let sq = 0;
      for (let i = b * BLOCK; i < (b + 1) * BLOCK; i++) sq += x[i]! * x[i]!;
      const amp = Math.sqrt(sq / BLOCK);
      out[b] = Math.max(0, amp - prev);
      prev = amp;
    }
    return standardise(out);
  };
  const r = rises(reference);
  const m = rises(mic);
  let bestLag = 0;
  let best = -Infinity;
  const corr = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (let b = 0; b + lag < blocks; b++) sum += r[b]! * m[b + lag]!;
    corr[lag] = sum / (blocks - lag);
    if (corr[lag]! > best) {
      best = corr[lag]!;
      bestLag = lag;
    }
  }
  // Between blocks: a parabola through the peak and its neighbours.
  let lag = bestLag;
  if (bestLag > 0 && bestLag < maxLag) {
    const a = corr[bestLag - 1]!;
    const c = corr[bestLag + 1]!;
    const denom = a - 2 * best + c;
    if (denom < 0) lag += Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom));
  }
  const delay = (lag * BLOCK) / sampleRate;
  const shift = Math.round(delay * sampleRate);

  // How loud the app was at the microphone: the louder half of the test against the quieter tenth.
  const levels: number[] = [];
  for (let b = 0; b < blocks; b++) {
    let sq = 0;
    for (let i = b * BLOCK; i < (b + 1) * BLOCK; i++) sq += mic[i]! * mic[i]!;
    levels.push(Math.sqrt(sq / BLOCK));
  }
  levels.sort((a, b) => a - b);
  const quiet = levels[Math.floor(levels.length * 0.1)]! + 1e-6;
  const loud = levels[Math.floor(levels.length * 0.75)]!;
  const loudness = Math.max(0, Math.min(1, Math.log10(loud / quiet) / 2));
  const certainty = Math.max(0, Math.min(1, best));
  if (certainty < 0.25 || loud < quiet * 2) return { heard: false, profile: null, certainty, loudness };

  // 2. How loud at each pitch: compare the two spectra, lined up by the delay, band by band.
  const size = 2048;
  const num = new Float64Array(ECHO_BANDS.length - 1);
  const den = new Float64Array(ECHO_BANDS.length - 1);
  const binBand = bandOfBins(sampleRate, size);
  for (let start = shift; start + size <= length; start += size / 2) {
    const M = magnitudeSpectrum(mic.subarray(start, start + size));
    const R = magnitudeSpectrum(reference.subarray(start - shift, start - shift + size));
    for (let k = 1; k < R.length; k++) {
      const band = binBand[k]!;
      if (band < 0) continue;
      num[band] = num[band]! + M[k]! * R[k]!;
      den[band] = den[band]! + R[k]! * R[k]!;
    }
  }
  const peak = Math.max(...den);
  const gains: Array<number | null> = Array.from(num, (n, i) => (den[i]! > peak * 1e-6 ? n / den[i]! : null));
  // Bands the test pattern hardly reached borrow from their neighbours, generously.
  const known = gains.filter((g): g is number => g !== null);
  const fallback = known.length ? Math.max(...known) : 0;
  const filled = gains.map((g, i) => g ?? Math.max(gains[i - 1] ?? 0, gains[i + 1] ?? 0, fallback * 0.5));
  return { heard: true, profile: { delay, gains: filled.map((g) => round(g)), strength: 2 }, certainty, loudness };
}

function bandOfBins(sampleRate: number, size: number): Int16Array {
  const out = new Int16Array(size / 2).fill(-1);
  const binHz = sampleRate / size;
  for (let k = 0; k < out.length; k++) {
    const f = k * binHz;
    for (let b = 0; b < ECHO_BANDS.length - 1; b++) {
      if (f >= ECHO_BANDS[b]! && f < ECHO_BANDS[b + 1]!) {
        out[k] = b;
        break;
      }
    }
  }
  return out;
}

function standardise(x: Float64Array): Float64Array {
  let mean = 0;
  for (const v of x) mean += v;
  mean /= x.length || 1;
  let sq = 0;
  for (const v of x) sq += (v - mean) ** 2;
  const sd = Math.sqrt(sq / (x.length || 1)) || 1;
  return x.map((v) => (v - mean) / sd);
}

const round = (x: number) => Math.round(x * 1e5) / 1e5;
