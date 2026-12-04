/**
 * A rough synthetic piano, for testing listeners without a microphone. Each note is a stack of
 * slightly stretched harmonics that fade, higher ones faster, like a struck string.
 */

export interface TestNote {
  midi: number;
  /** Start in seconds. */
  start: number;
  /** Length in seconds before the key is let go. Default 1. */
  duration?: number;
  /** 0 to 1. Default 0.7. */
  velocity?: number;
  /** Seconds for the note to reach full strength. Default 0.003 (a crisp strike). */
  attack?: number;
  /** A faint knock this many seconds before the strike, as a finger landing on the key makes. */
  touch?: number;
}

export interface RenderOptions {
  sampleRate?: number;
  /** Total length in seconds. Default: until the last note ends, plus half a second. */
  length?: number;
  /** Background hiss, as a fraction of full scale. Default 0.002. */
  noise?: number;
  /** Seed for the hiss, so runs repeat. */
  seed?: number;
}

/** Render notes to mono samples between -1 and 1. */
export function renderNotes(notes: readonly TestNote[], options: RenderOptions = {}): Float32Array {
  const sr = options.sampleRate ?? 48000;
  const end = options.length ?? Math.max(0, ...notes.map((n) => n.start + (n.duration ?? 1))) + 0.5;
  const out = new Float32Array(Math.ceil(end * sr));
  for (const n of notes) {
    const f0 = 440 * 2 ** ((n.midi - 69) / 12);
    const v = n.velocity ?? 0.7;
    const first = Math.floor(n.start * sr);
    const held = (n.duration ?? 1) * sr;
    const last = Math.min(out.length, first + Math.ceil(held + 0.3 * sr));
    for (let h = 1; h <= 12; h++) {
      const f = f0 * h * Math.sqrt(1 + 0.0004 * h * h);
      if (f > sr * 0.45) break;
      // Low notes have a weak fundamental; brighter when struck harder.
      const amp = (v * 0.25 * (h === 1 && n.midi < 48 ? 0.4 : 1)) / h ** (1.6 - 0.6 * v);
      const decay = 1.2 + 0.5 * h;
      const w = (2 * Math.PI * f) / sr;
      for (let i = first; i < last; i++) {
        const t = (i - first) / sr;
        const attack = Math.min(1, t / (n.attack ?? 0.003));
        const release = i - first > held ? Math.exp(-(i - first - held) / (0.05 * sr)) : 1;
        out[i] = out[i]! + amp * attack * release * Math.exp(-decay * t) * Math.sin(w * (i - first));
      }
    }
  }
  for (const n of notes) {
    if (!n.touch) continue;
    // A short thud: a few milliseconds of low, fast-fading noise.
    let s = Math.floor(n.midi * 7919 + n.start * 1e4);
    const at = Math.floor((n.start - n.touch) * sr);
    for (let i = 0; i < 0.012 * sr && at + i < out.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      if (at + i >= 0) out[at + i] = out[at + i]! + 0.06 * (n.velocity ?? 0.7) * Math.exp(-i / (0.003 * sr)) * (s / 2 ** 31 - 1);
    }
  }
  const noise = options.noise ?? 0.002;
  let seed = options.seed ?? 1;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    out[i] = Math.max(-1, Math.min(1, out[i]! + noise * (seed / 2 ** 31 - 1)));
  }
  return out;
}
