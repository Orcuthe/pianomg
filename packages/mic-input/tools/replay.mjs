// Replays a KeyQuest microphone check-up recording (.json + .wav) through the listener, so changes
// to the microphone code can be scored against real playing. Usage:
//   node tools/replay.mjs checkup.json checkup.wav [--verbose]
// Build first (pnpm build). Recordings stay on your computer: don't commit children's playing.
import { readFileSync } from 'node:fs';
import { PitchListener } from '../dist/index.js';

export function readWav(path) {
  const buf = readFileSync(path);
  let p = 12, rate = 48000, channels = 1, bits = 16, data = null;
  while (p < buf.length) {
    const id = buf.toString('ascii', p, p + 4), size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') { channels = buf.readUInt16LE(p + 10); rate = buf.readUInt32LE(p + 12); bits = buf.readUInt16LE(p + 22); }
    if (id === 'data') data = buf.subarray(p + 8, p + 8 + size);
    p += 8 + size + (size % 2);
  }
  if (bits !== 16) throw new Error('16-bit WAV only');
  const n = data.length / 2 / channels, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = data.readInt16LE(i * 2 * channels) / 32768;
  return { rate, samples: out };
}

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midiOf = (s) => { const n = s.split(':').pop(); return LETTERS[n[0]] + 12 * (Number(n.at(-1)) + 1); };

/** Run the recording through a listener; returns each prompt with the notes heard while it showed. */
export function replay(checkup, wav, options = {}) {
  const listener = new PitchListener({ sampleRate: wav.rate, confirm: true, onsetThreshold: checkup.meta.roomThreshold || 1, ...options });
  // Guided check-ups also give when "Play!" and "Let go" came: an answer belongs between them.
  const prompts = checkup.entries.map((e) => ({
    index: e.index,
    expected: midiOf(e.expected),
    at: e.audioAt,
    answer: e.cueAt === undefined ? null : [e.cueAt - e.audioAt - 0.3, e.letGoAt - e.audioAt],
    heard: [],
  }));
  const CHUNK = 512;
  let k = -1;
  for (let i = 0; i < wav.samples.length; i += CHUNK) {
    const t = i / wav.rate;
    while (k + 1 < prompts.length && prompts[k + 1].at <= t) listener.expect([prompts[++k].expected]);
    for (const note of listener.push(wav.samples.subarray(i, i + CHUNK), i === 0 ? 0 : undefined)) {
      // The prompt showing when the key was struck.
      let j = prompts.length - 1;
      while (j > 0 && prompts[j].at > note.time) j--;
      prompts[j].heard.push({ midi: note.midi, at: note.time - prompts[j].at, confidence: note.confidence });
    }
  }
  return prompts;
}

const name = (m) => ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][m % 12] + (Math.floor(m / 12) - 1);

/** The note the app would judge for a prompt: the first strike, one note picked from it (as pickOne). */
export function judgeFirst(p) {
  const heard = p.answer ? p.heard.filter((h) => h.at >= p.answer[0] && h.at <= p.answer[1]) : p.heard;
  if (!heard.length) return null;
  const t0 = heard[0].at;
  const strike = heard.filter((h) => Math.abs(h.at - t0) < 0.03);
  return (strike.find((h) => h.midi === p.expected) ?? strike.find((h) => (h.midi - p.expected) % 12 === 0) ?? strike.sort((a, b) => Math.abs(a.midi - p.expected) - Math.abs(b.midi - p.expected))[0]).midi;
}

export function score(prompts, judge = judgeFirst) {
  let right = 0;
  const wrong = [];
  for (const p of prompts) {
    const got = judge(p);
    if (got === p.expected) right++;
    else wrong.push(`#${p.index} ${name(p.expected)}→${got == null ? '–' : name(got)}`);
  }
  return { right, of: prompts.length, wrong };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [json, wavPath] = process.argv.slice(2);
  const prompts = replay(JSON.parse(readFileSync(json, 'utf8')), readWav(wavPath));
  const s = score(prompts);
  console.log(`Right first time: ${s.right} of ${s.of}`);
  const gaps = prompts.filter((p) => p.answer).reduce((n, p) => n + p.heard.filter((h) => h.at < p.answer[0] || h.at > p.answer[1]).length, 0);
  if (prompts.some((p) => p.answer)) console.log(`Reported in the quiet gaps: ${gaps}`);
  console.log(`Wrong: ${s.wrong.join(', ')}`);
  if (process.argv.includes('--verbose'))
    for (const p of prompts) console.log(`${String(p.index).padStart(2)} ${name(p.expected).padEnd(4)} ${p.heard.map((h) => `${name(h.midi)} ${h.confidence.toFixed(2)} @${h.at.toFixed(2)}`).join(' | ')}`);
}
