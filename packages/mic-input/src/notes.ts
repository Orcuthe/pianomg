/** Finding which piano notes are in a spectrum, by adding up the energy at each note's harmonics. */

export interface DetectOptions {
  sampleRate: number;
  /** The FFT size the spectrum came from. */
  size: number;
  /** Lowest and highest MIDI notes to look for. Default C2 to C7 (36 to 96). */
  range?: readonly [number, number];
  /** The most notes to report at once. Default 4. */
  maxNotes?: number;
  /** Notes the learner is expected to play now. They are found more readily, other notes less so. */
  expected?: Iterable<number>;
  /** Notes the app itself is playing out loud now. They are taken out and never reported. */
  suppressed?: Iterable<number>;
  /** How clear a note must stand out from the background, about 4 to 20. Default 9. Lower hears softer notes but guesses more. */
  sensitivity?: number;
}

export interface DetectedNote {
  midi: number;
  /** 0 to 1. */
  confidence: number;
  /** The note's harmonic energy, in the spectrum's units. */
  strength: number;
}

const HARMONICS = 8;
const WEIGHT = 0.85;

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * The strongest spectral peak within a third of a semitone of `freq` (allowing for piano tuning and
 * stretch), or 0 if there is none. Peak positions are interpolated between bins, so a strong note a
 * semitone away doesn't count just because its peak spills into these bins.
 */
export function peakNear(spectrum: Float32Array, freq: number, sampleRate: number, size: number): number {
  const binHz = sampleRate / size;
  const lo = Math.max(1, Math.floor((freq * 0.97) / binHz));
  const hi = Math.min(spectrum.length - 2, Math.ceil((freq * 1.03) / binHz));
  let best = 0;
  for (let k = lo; k <= hi; k++) {
    const m = spectrum[k]!;
    if (m <= best || m < spectrum[k - 1]! || m < spectrum[k + 1]!) continue;
    // Parabolic interpolation on log magnitudes finds the true peak between bins.
    const a = Math.log(spectrum[k - 1]! + 1e-12);
    const b = Math.log(m + 1e-12);
    const c = Math.log(spectrum[k + 1]! + 1e-12);
    const denom = a - 2 * b + c;
    const shift = denom < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    const f = (k + shift) * binHz;
    if (Math.abs(f / freq - 1) <= 0.019 + 0.6 * binHz / freq) best = m;
  }
  return best;
}

/**
 * The exact frequency of the strongest peak within a third of a semitone of `freq`, from
 * interpolating between bins, or null if there is no peak. Used to check that a note holds its pitch.
 */
export function peakFrequency(spectrum: Float32Array, freq: number, sampleRate: number, size: number): number | null {
  const binHz = sampleRate / size;
  const lo = Math.max(1, Math.floor((freq * 0.97) / binHz));
  const hi = Math.min(spectrum.length - 2, Math.ceil((freq * 1.03) / binHz));
  let best = 0;
  let at: number | null = null;
  for (let k = lo; k <= hi; k++) {
    const m = spectrum[k]!;
    if (m <= best || m < spectrum[k - 1]! || m < spectrum[k + 1]!) continue;
    const a = Math.log(spectrum[k - 1]! + 1e-12);
    const b = Math.log(m + 1e-12);
    const c = Math.log(spectrum[k + 1]! + 1e-12);
    const denom = a - 2 * b + c;
    const shift = denom < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    best = m;
    at = (k + shift) * binHz;
  }
  return at;
}

/** The largest bin near `freq`, peak or not. Looser than `peakNear`, for checking a note that is expected. */
function binNear(spectrum: Float32Array, freq: number, sampleRate: number, size: number): number {
  const binHz = sampleRate / size;
  const lo = Math.max(1, Math.floor((freq * 0.97) / binHz));
  const hi = Math.min(spectrum.length - 1, Math.ceil((freq * 1.03) / binHz));
  let best = 0;
  for (let k = lo; k <= hi; k++) best = Math.max(best, spectrum[k]!);
  return best;
}

/** A note's weighted harmonic sum, and how strong its fundamental is next to its strongest harmonic. */
export function salience(spectrum: Float32Array, midi: number, sampleRate: number, size: number): { sum: number; fundamental: number; strongest: number } {
  const f0 = midiToFrequency(midi);
  let sum = 0;
  let strongest = 0;
  let fundamental = 0;
  let w = 1;
  for (let h = 1; h <= HARMONICS; h++) {
    const f = f0 * h;
    if (f > sampleRate * 0.45) break;
    const p = peakNear(spectrum, f, sampleRate, size);
    if (h === 1) fundamental = p;
    if (p > strongest) strongest = p;
    sum += w * p;
    w *= WEIGHT;
  }
  return { sum, fundamental, strongest };
}

/**
 * Take a found note's harmonics out of the spectrum, so they aren't counted again for another note.
 * Where a harmonic is much stronger than the note's smooth harmonic envelope, another note shares
 * that frequency, so only the note's own share is taken and the rest stays for the other note.
 */
function removeHarmonics(spectrum: Float32Array, midi: number, sampleRate: number, size: number) {
  const binHz = sampleRate / size;
  const f0 = midiToFrequency(midi);
  const peaks: number[] = [];
  for (let h = 1; h <= HARMONICS && f0 * h <= sampleRate * 0.45; h++) peaks.push(peakNear(spectrum, f0 * h, sampleRate, size));
  peaks.forEach((peak, i) => {
    if (peak <= 0) return;
    // The note's own share: no more than 1.5 times its quieter neighbouring harmonic.
    const neighbours = [peaks[i - 1], peaks[i + 1]].filter((p): p is number => p !== undefined);
    const own = Math.min(peak, 1.5 * Math.min(...neighbours, peak));
    const keep = Math.max(0, 1 - own / peak);
    const f = f0 * (i + 1);
    const lo = Math.max(0, Math.floor((f * 0.975) / binHz) - 1);
    const hi = Math.min(spectrum.length - 1, Math.ceil((f * 1.025) / binHz) + 1);
    for (let k = lo; k <= hi; k++) spectrum[k] = spectrum[k]! * keep;
  });
}

/**
 * The background level the notes must stand out from: the average of the quieter 80% of bins
 * over the piano's range, so the notes' own peaks (many in a chord) don't raise it.
 */
function background(spectrum: Float32Array, sampleRate: number, size: number): number {
  const binHz = sampleRate / size;
  const lo = Math.max(1, Math.floor(50 / binHz));
  const hi = Math.min(spectrum.length - 1, Math.ceil(5000 / binHz));
  const bins = Array.from(spectrum.subarray(lo, hi + 1)).sort((a, b) => a - b);
  const quiet = bins.slice(0, Math.max(1, Math.floor(bins.length * 0.8)));
  return quiet.reduce((a, b) => a + b, 0) / quiet.length;
}

/**
 * The notes in a spectrum, strongest first. Pass the spectrum of what is *new* (after an onset,
 * minus what was already ringing) so notes still sounding from before are not heard again.
 *
 * Each round takes the note whose harmonics add up highest, then removes those harmonics and looks
 * again, which stops a note's octave or twelfth being mistaken for another note.
 */
export function detectNotes(spectrum: Float32Array, options: DetectOptions): DetectedNote[] {
  const { sampleRate, size } = options;
  const [low, high] = options.range ?? [36, 96];
  const maxNotes = options.maxNotes ?? 4;
  const expected = new Set(options.expected ?? []);
  const suppressed = new Set(options.suppressed ?? []);
  const sensitivity = options.sensitivity ?? 9;
  const floor = background(spectrum, sampleRate, size) || 1e-12;
  const work = Float32Array.from(spectrum);
  const found: DetectedNote[] = [];
  let first = 0;

  const score = (midi: number, s: { sum: number; fundamental: number; strongest: number }) => {
    // Low piano notes have weak fundamentals; higher ones need a clear one, or it is probably a harmonic.
    const needed = midi < 48 ? 0.05 : midi < 60 ? 0.12 : 0.2;
    if (s.fundamental < needed * s.strongest) return 0;
    let ratio = s.sum / (floor * 4);
    if (expected.size && expected.has(midi)) ratio *= 1.6;
    else if (expected.size) ratio *= 0.8;
    return ratio;
  };

  const skipped: number[] = [];
  while (found.length < maxNotes && skipped.length < 8) {
    let best = -1;
    let bestRatio = 0;
    let bestSum = 0;
    for (let m = low; m <= high; m++) {
      if (found.some((n) => n.midi === m) || skipped.includes(m)) continue;
      const s = salience(work, m, sampleRate, size);
      const r = score(m, s);
      if (r > bestRatio) {
        bestRatio = r;
        best = m;
        bestSum = s.sum;
      }
    }
    if (best < 0 || bestRatio < sensitivity) break;
    // A note's harmonics include all of its octave's, so a low note can be mistaken for the octave above.
    // If the octave below has its own odd harmonics too, it was that note.
    const below = best - 12;
    if (below >= low && !found.some((n) => n.midi === below)) {
      const s = salience(work, best, sampleRate, size);
      const f = midiToFrequency(below);
      const h1 = peakNear(work, f, sampleRate, size);
      const h3 = peakNear(work, f * 3, sampleRate, size);
      // Low notes sit only a few bins apart, so when the lower one is the expected note, a looser check will do.
      const wanted = expected.has(below) && !expected.has(best) && binNear(work, f, sampleRate, size) >= 0.03 * s.strongest;
      if (wanted || (h1 >= 0.05 * s.strongest && h3 >= 0.1 * s.strongest)) {
        best = below;
        bestSum = salience(work, below, sampleRate, size).sum;
      }
    }
    if (suppressed.has(best)) {
      // The app's own sound: take it out so its harmonics aren't mistaken for notes, but don't report it.
      skipped.push(best);
      removeHarmonics(work, best, sampleRate, size);
      continue;
    }
    if (found.length === 0) first = bestSum;
    // Later notes in a chord must be a fair share of the loudest, or they are leftovers of it.
    else if (bestSum < first * (expected.has(best) ? 0.12 : 0.25)) break;
    found.push({ midi: best, strength: bestSum, confidence: confidenceFor(bestRatio, sensitivity) });
    removeHarmonics(work, best, sampleRate, size);
  }

  // An expected note an octave above a found note shares all its harmonics, so removal hid it.
  // It is there if the shared fundamental is much stronger than the lower note's own harmonic would be.
  for (const midi of expected) {
    if (found.some((n) => n.midi === midi)) continue;
    const lower = found.find((n) => n.midi === midi - 12);
    if (!lower) continue;
    const own = peakNear(spectrum, midiToFrequency(lower.midi), sampleRate, size);
    const shared = peakNear(spectrum, midiToFrequency(midi), sampleRate, size);
    if (shared > own * 0.85) found.push({ midi, strength: shared, confidence: 0.6 });
  }

  // Last chance for expected notes in a chord: what is left once the found notes' harmonics are gone.
  if (expected.size && found.length) {
    for (const midi of expected) {
      if (found.length >= maxNotes || found.some((n) => n.midi === midi) || midi < low || midi > high) continue;
      const s = salience(work, midi, sampleRate, size);
      const ratio = s.sum / (floor * 4);
      if (binNear(work, midiToFrequency(midi), sampleRate, size) >= 0.1 * s.strongest && ratio >= sensitivity * 0.7 && s.sum >= first * 0.1) {
        found.push({ midi, strength: s.sum, confidence: 0.55 });
      }
    }
  }
  return found;
}

function confidenceFor(ratio: number, sensitivity: number): number {
  // Just over the threshold is a fair guess (0.5); three times over is near certain.
  return Math.min(0.99, 0.5 + 0.25 * Math.log2(ratio / sensitivity));
}
