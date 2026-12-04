import { naturalsBetween, staffPosition, type DrillNote } from '@pianomg/drill-engine';
import { keyName } from './text.js';

/**
 * The microphone check-up: a diagnostic, not a game. It asks for every white note in a range, up
 * then down, a few times over, and records everything the microphone reported for each one, with
 * the audio, so a mishearing can be traced to its cause.
 */

export interface HeardNote {
  midi: number;
  /** Seconds after the prompt appeared. */
  at: number;
  confidence: number;
  velocity: number;
}

export interface CheckupEntry {
  index: number;
  expected: DrillNote;
  /** Page-clock time the prompt appeared, in seconds. */
  shownAt: number;
  /** Every note the microphone reported while this prompt was up, before choosing one per strike. */
  raw: HeardNote[];
  /** The notes the games would have judged (one per strike). */
  picked: HeardNote[];
}

export type Verdict = 'right' | 'octave' | 'near' | 'wrong' | 'nothing';

export const RANGES = {
  middle: { name: 'Middle: C3 to C5', low: 'C3', high: 'C5' },
  wide: { name: 'Wide: C2 to C6', low: 'C2', high: 'C6' },
} as const;
export type RangeId = keyof typeof RANGES;

/** White notes from low to high, then back down, `rounds` times (the top and bottom not repeated at the turns). */
export function checkupPrompts(range: RangeId, rounds: number): DrillNote[] {
  const up = naturalsBetween(RANGES[range].low, RANGES[range].high);
  const one = [...up, ...up.slice(0, -1).reverse()];
  const out: DrillNote[] = [];
  for (let r = 0; r < rounds; r++) out.push(...(r === 0 ? one : one.slice(1)));
  return out;
}

/** What the first note the games would have judged says about this prompt. */
export function verdict(entry: Pick<CheckupEntry, 'expected' | 'picked'>): Verdict {
  const first = entry.picked[0];
  if (!first) return 'nothing';
  const want = entry.expected.pitch.midi;
  if (first.midi === want) return 'right';
  if ((first.midi - want) % 12 === 0) return 'octave';
  return Math.abs(first.midi - want) <= 2 ? 'near' : 'wrong';
}

const pct = (n: number, of: number) => (of === 0 ? '0%' : `${Math.round((n / of) * 100)}%`);

export interface CheckupMeta {
  started: Date;
  device: string;
  microphone: string;
  sampleRate: number;
  roomThreshold: number | null;
  range: RangeId;
  rounds: number;
}

/** The report as plain text, short enough to paste into a message. */
export function checkupReport(entries: readonly CheckupEntry[], meta: CheckupMeta): string {
  const counts: Record<Verdict, number> = { right: 0, octave: 0, near: 0, wrong: 0, nothing: 0 };
  const byNote = new Map<string, { asked: number; right: number; slips: string[] }>();
  let extras = 0;
  for (const e of entries) {
    const v = verdict(e);
    counts[v]++;
    extras += Math.max(0, e.raw.length - 1);
    const name = e.expected.pitch.name;
    const row = byNote.get(name) ?? { asked: 0, right: 0, slips: [] };
    row.asked++;
    if (v === 'right') row.right++;
    else row.slips.push(v === 'nothing' ? 'nothing' : keyName(e.picked[0]!.midi));
    byNote.set(name, row);
  }
  const n = entries.length;
  const notes = [...byNote.entries()].sort((a, b) => staffPositionOf(a[0]) - staffPositionOf(b[0]));
  const lines = [
    `KeyQuest microphone check-up, ${meta.started.toLocaleString('en-GB')}`,
    `Device: ${meta.device}`,
    `Microphone: ${meta.microphone}, ${meta.sampleRate} Hz, room setting ${meta.roomThreshold ?? 'not checked'}, confirm on`,
    `Range ${RANGES[meta.range].name}, ${meta.rounds} ${meta.rounds === 1 ? 'time' : 'times'} up and down, ${n} notes asked`,
    '',
    `Right first time: ${counts.right} of ${n} (${pct(counts.right, n)})`,
    `Octave out: ${counts.octave}. Next-door note: ${counts.near}. Other wrong note: ${counts.wrong}. Nothing heard: ${counts.nothing}.`,
    `Extra notes reported alongside: ${extras} (in ${entries.filter((e) => e.raw.length > 1).length} of ${n} prompts)`,
    '',
    'By note (right / asked, then what was heard instead):',
    ...notes.map(([name, r]) => `  ${name.padEnd(4)} ${r.right}/${r.asked}${r.slips.length ? `  heard ${r.slips.join(', ')}` : ''}`),
    '',
    'Every prompt (asked: everything reported, with confidence and seconds after the prompt; * = judged):',
    ...entries.map((e) => {
      const heard = e.raw.length
        ? e.raw.map((h) => `${keyName(h.midi)}${e.picked.some((p) => p.at === h.at && p.midi === h.midi) ? '*' : ''} ${h.confidence.toFixed(2)} @${h.at.toFixed(2)}s`).join(' | ')
        : 'nothing';
      return `${String(e.index + 1).padStart(3)} ${e.expected.pitch.name.padEnd(4)} ${verdict(e).padEnd(7)} ${heard}`;
    }),
  ];
  return lines.join('\n');
}

function staffPositionOf(name: string): number {
  const m = /^([A-G])[#b]*(-?\d)$/.exec(name);
  return m ? staffPosition({ step: m[1] as 'C', octave: Number(m[2]) }) : 0;
}

/** 16-bit mono WAV of a recording, for sharing. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, s: string) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), true);
  return bytes;
}
