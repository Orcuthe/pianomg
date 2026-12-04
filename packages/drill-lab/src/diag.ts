import { naturalsBetween, staffPosition, type DrillNote } from '@pianomg/drill-engine';
import { keyName } from './text.js';

/**
 * The microphone check-up: a diagnostic, not a game. It asks for every white note in a range, up
 * then down, on a steady beat that doesn't depend on what the microphone hears: the key lights up,
 * a count of three, "Play!", hold, "Let go", a quiet gap, the next key. So every note is struck at
 * a known moment, and the report can say what the microphone heard for each, how quickly, and
 * whether it heard anything in the quiet gaps, where there should be nothing. The sound is
 * recorded too, so a mishearing can be traced to its cause.
 */

/** The beats of one note: three to count in, two to play and hold, one quiet. */
export const BEATS = { ready: 3, hold: 2, gap: 1 } as const;
/** Seconds per beat, by pace. */
export const PACES = { steady: 0.6, relaxed: 0.8 } as const;
export type PaceId = keyof typeof PACES;
/** A note struck this long before "Play!" still counts as the answer (keen players jump the gun). */
export const EARLY = 0.3;

export interface HeardNote {
  midi: number;
  /** Seconds after "Play!" (negative: before it). */
  at: number;
  confidence: number;
  velocity: number;
}

export interface CheckupEntry {
  index: number;
  expected: DrillNote;
  /** Page-clock times, in seconds: the key lit, "Play!", "Let go", and the end of the quiet gap. */
  readyAt: number;
  cueAt: number;
  letGoAt: number;
  endAt: number;
  /** Every note the microphone reported in this note's time, before choosing one per strike. */
  raw: HeardNote[];
  /** The notes the games would have judged (one per strike). */
  picked: HeardNote[];
}

export type Verdict = 'right' | 'octave' | 'near' | 'wrong' | 'nothing';

/** When each note's beats fall, from `start` (page clock). */
export function schedule(count: number, start: number, beat: number): Array<Pick<CheckupEntry, 'readyAt' | 'cueAt' | 'letGoAt' | 'endAt'>> {
  const per = (BEATS.ready + BEATS.hold + BEATS.gap) * beat;
  return Array.from({ length: count }, (_, i) => {
    const readyAt = start + i * per;
    const cueAt = readyAt + BEATS.ready * beat;
    const letGoAt = cueAt + BEATS.hold * beat;
    return { readyAt, cueAt, letGoAt, endAt: readyAt + per };
  });
}

/** Whether a heard note falls where an answer belongs: from just before "Play!" until "Let go". */
export function inAnswerTime(entry: Pick<CheckupEntry, 'cueAt' | 'letGoAt'>, note: HeardNote): boolean {
  return note.at >= -EARLY && note.at <= entry.letGoAt - entry.cueAt;
}

/** The answer: the first note judged in answer time. */
export function answer(entry: Pick<CheckupEntry, 'cueAt' | 'letGoAt' | 'picked'>): HeardNote | null {
  return entry.picked.find((p) => inAnswerTime(entry, p)) ?? null;
}

/** Notes judged outside answer time: while counting in, or in the quiet gap. There should be none. */
export function strays(entry: Pick<CheckupEntry, 'cueAt' | 'letGoAt' | 'picked'>): HeardNote[] {
  return entry.picked.filter((p) => !inAnswerTime(entry, p));
}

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

const pct = (n: number, of: number) => (of === 0 ? '0%' : `${Math.round((n / of) * 100)}%`);

/** What the answer says about this note. */
export function verdict(entry: Pick<CheckupEntry, 'expected' | 'cueAt' | 'letGoAt' | 'picked'>): Verdict {
  const first = answer(entry);
  if (!first) return 'nothing';
  const want = entry.expected.pitch.midi;
  if (first.midi === want) return 'right';
  if ((first.midi - want) % 12 === 0) return 'octave';
  return Math.abs(first.midi - want) <= 2 ? 'near' : 'wrong';
}

export interface CheckupMeta {
  started: Date;
  device: string;
  microphone: string;
  sampleRate: number;
  roomThreshold: number | null;
  range: RangeId;
  rounds: number;
  pace: PaceId;
}

/** The report as plain text, short enough to paste into a message. */
export function checkupReport(entries: readonly CheckupEntry[], meta: CheckupMeta): string {
  const counts: Record<Verdict, number> = { right: 0, octave: 0, near: 0, wrong: 0, nothing: 0 };
  const byNote = new Map<string, { asked: number; right: number; slips: string[] }>();
  const delays: number[] = [];
  let gapNotes = 0;
  let gapPrompts = 0;
  for (const e of entries) {
    const v = verdict(e);
    counts[v]++;
    const a = answer(e);
    if (a) delays.push(a.at);
    const stray = strays(e).length;
    gapNotes += stray;
    if (stray) gapPrompts++;
    const name = e.expected.pitch.name;
    const row = byNote.get(name) ?? { asked: 0, right: 0, slips: [] };
    row.asked++;
    if (v === 'right') row.right++;
    else row.slips.push(a ? keyName(a.midi) : 'nothing');
    byNote.set(name, row);
  }
  const n = entries.length;
  const notes = [...byNote.entries()].sort((a, b) => staffPositionOf(a[0]) - staffPositionOf(b[0]));
  delays.sort((a, b) => a - b);
  const lines = [
    `KeyQuest microphone check-up (guided), ${meta.started.toLocaleString('en-GB')}`,
    `Device: ${meta.device}`,
    `Microphone: ${meta.microphone || 'default'}, ${meta.sampleRate} Hz, room setting ${meta.roomThreshold ?? 'not checked'}, confirm on`,
    `Range ${RANGES[meta.range].name}, ${meta.rounds} ${meta.rounds === 1 ? 'time' : 'times'} up and down, ${n} notes, ${PACES[meta.pace]} s a beat`,
    '',
    `Right: ${counts.right} of ${n} (${pct(counts.right, n)})`,
    `Octave out: ${counts.octave}. Next-door note: ${counts.near}. Other wrong note: ${counts.wrong}. Nothing heard: ${counts.nothing}.`,
    `Heard in the quiet gaps, where there should be nothing: ${gapNotes} ${gapNotes === 1 ? 'note' : 'notes'} (around ${gapPrompts} of ${n} notes)`,
    delays.length
      ? `From "Play!" to the note heard: typically ${median(delays).toFixed(2)} s (quickest ${delays[0]!.toFixed(2)}, slowest ${delays.at(-1)!.toFixed(2)})`
      : 'From "Play!" to the note heard: nothing heard',
    '',
    'By note (right / asked, then what was heard instead):',
    ...notes.map(([name, r]) => `  ${name.padEnd(4)} ${r.right}/${r.asked}${r.slips.length ? `  heard ${r.slips.join(', ')}` : ''}`),
    '',
    'Every note (asked: everything reported, with confidence and seconds after "Play!"; * = judged; (gap) = outside answer time):',
    ...entries.map((e) => {
      const heard = e.raw.length
        ? e.raw
            .map((h) => {
              const judged = e.picked.some((p) => p.at === h.at && p.midi === h.midi);
              const gap = !inAnswerTime(e, h) ? ' (gap)' : '';
              return `${keyName(h.midi)}${judged ? '*' : ''} ${h.confidence.toFixed(2)} @${h.at.toFixed(2)}s${gap}`;
            })
            .join(' | ')
        : 'nothing';
      return `${String(e.index + 1).padStart(3)} ${e.expected.pitch.name.padEnd(4)} ${verdict(e).padEnd(7)} ${heard}`;
    }),
  ];
  return lines.join('\n');
}

function median(sorted: readonly number[]): number {
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m]! : (sorted[m - 1]! + sorted[m]!) / 2;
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
