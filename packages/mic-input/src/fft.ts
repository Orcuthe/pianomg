/** A small radix-2 FFT for real input, with tables cached per size. No dependencies. */

interface Tables {
  reverse: Uint32Array;
  cos: Float64Array;
  sin: Float64Array;
  window: Float32Array;
}

const cache = new Map<number, Tables>();

function tables(n: number): Tables {
  let t = cache.get(n);
  if (t) return t;
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error(`FFT size must be a power of two, not ${n}.`);
  const bits = Math.log2(n);
  const reverse = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    reverse[i] = r;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((-2 * Math.PI * i) / n);
    sin[i] = Math.sin((-2 * Math.PI * i) / n);
  }
  // A Hann window, which keeps a strong note from smearing into its neighbours' bins.
  const window = new Float32Array(n);
  for (let i = 0; i < n; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  t = { reverse, cos, sin, window };
  cache.set(n, t);
  return t;
}

/**
 * The magnitude spectrum of `samples` (length a power of two) after a Hann window.
 * Returns `n / 2` bins; bin `k` is the frequency `k * sampleRate / n`. Magnitudes are scaled so a
 * full-scale sine reads about 1.
 */
export function magnitudeSpectrum(samples: ArrayLike<number>, out?: Float32Array): Float32Array {
  const n = samples.length;
  const { reverse, cos, sin, window } = tables(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[reverse[i]!] = samples[i]! * window[i]!;
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let j = 0; j < half; j++) {
        const c = cos[j * step]!;
        const s = sin[j * step]!;
        const a = start + j;
        const b = a + half;
        const tr = re[b]! * c - im[b]! * s;
        const ti = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
      }
    }
  }
  const result = out ?? new Float32Array(n / 2);
  // A Hann window halves the amplitude; a real sine splits over two halves of the spectrum.
  const scale = 4 / n;
  for (let k = 0; k < n / 2; k++) result[k] = Math.hypot(re[k]!, im[k]!) * scale;
  return result;
}
