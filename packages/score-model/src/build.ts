import { holdPauses, normalizeTempos } from './tempo.js';
import type {
  Articulation,
  DynamicMark,
  Hand,
  Measure,
  NoteEvent,
  Part,
  Pitch,
  Score,
  TimeSignature,
  ValidationIssue,
} from './types.js';

const EPSILON = 1e-6;
/** Bar lengths within this many quarter notes count as right: odd tuplets don't divide exactly. */
const BAR_TOLERANCE = 0.01;

/** A note as read from a file, positioned by bar and beat, before ties are joined. */
export interface RawNote {
  partId: string;
  pitch: Pitch;
  measureIndex: number;
  beatInMeasure: number;
  duration: number;
  staff: number;
  clef?: 'treble' | 'bass';
  voice: string;
  hand: Hand;
  fingering: number[];
  articulations: Articulation[];
  slurs: Array<'start' | 'stop' | 'continue'>;
  grace: boolean;
  velocity: number;
  tieStart: boolean;
  tieStop: boolean;
  /** An unpitched note (see `NoteEvent.tap`). */
  tap?: boolean;
}

/** A bar as read from one part, with how many beats each voice filled. */
export interface RawMeasure {
  number: string;
  implicit: boolean;
  duration: number;
  timeSignature: TimeSignature;
  keyFifths: number;
  voiceTotals: Array<{ staff: number; voice: string; total: number }>;
  handForStaff?: (staff: number) => Hand;
  mark?: string;
  sectionEnd?: boolean;
  /** Under a 1st- or 2nd-time bracket. */
  ending?: boolean;
}

export interface BuildInput {
  title?: string | undefined;
  composer?: string | undefined;
  source: Score['source'];
  parts: Part[];
  /** Bars for each part, in part order. The first part sets the bar layout. */
  measuresByPart: RawMeasure[][];
  notes: RawNote[];
  tempos: Array<{ bpm: number; measureIndex: number; beatInMeasure: number }>;
  dynamics: Array<Omit<DynamicMark, 'start'> & { beatInMeasure: number }>;
  issues: ValidationIssue[];
  /** Skip the bar-length check, for formats such as MIDI that have no written bars. */
  skipBarCheck?: boolean;
  /**
   * The written bars (0-based) in the order they are played, when repeats or jumps change it. The score's bars,
   * notes and marks then follow that order, each bar knowing which written bar it is.
   */
  order?: number[];
}

/** Lay out bars, place notes in time, join tied notes, check bar lengths and sort. */
export function buildScore(input: BuildInput): Score {
  const layout = input.measuresByPart[0] ?? [];
  const lay = (order: readonly number[], unrolled: boolean): Measure[] => {
    const out: Measure[] = [];
    const passes = new Map<number, number>();
    let cursor = 0;
    order.forEach((w, index) => {
      const m = layout[w]!;
      const pass = (passes.get(w) ?? 0) + 1;
      passes.set(w, pass);
      out.push({
        index,
        number: m.number,
        start: cursor,
        duration: m.duration,
        timeSignature: m.timeSignature,
        keyFifths: m.keyFifths,
        implicit: m.implicit,
        ...(m.mark ? { mark: m.mark } : {}),
        // Where the music jumps, a section ends too; but not a jump over a 1st-time ending to the 2nd, which
        // only changes the section's last bars.
        ...(m.sectionEnd || (unrolled && order[index + 1] !== undefined && order[index + 1] !== w + 1 && !(order[index + 1]! > w && layout[order[index + 1]!]?.ending))
          ? { sectionEnd: true }
          : {}),
        ...(unrolled ? { written: w, pass } : {}),
      });
      cursor += m.duration;
    });
    return out;
  };
  const identity = layout.map((_, i) => i);
  const order = input.order?.filter((w) => w >= 0 && w < layout.length) ?? identity;
  const unrolled = order.length !== identity.length || order.some((w, i) => w !== i);
  const measures = lay(unrolled ? order : identity, unrolled);
  const writtenMeasures = unrolled ? lay(identity, false) : measures;
  const duration = measures.reduce((sum, m) => sum + m.duration, 0);
  const startOf = (measureIndex: number, beat: number) => (measures[measureIndex]?.start ?? duration) + beat;
  /** Each played bar's copy of whatever was read for its written bar. */
  const unroll = <T extends { measureIndex: number }>(items: readonly T[]): T[] => {
    if (!unrolled) return [...items];
    const byBar = new Map<number, T[]>();
    for (const item of items) byBar.set(item.measureIndex, [...(byBar.get(item.measureIndex) ?? []), item]);
    return order.flatMap((w, index) => (byBar.get(w) ?? []).map((item) => ({ ...item, measureIndex: index })));
  };

  const notes = joinTies(
    unroll(input.notes)
      .map((n) => ({ ...n, start: startOf(n.measureIndex, n.beatInMeasure) }))
      .sort((a, b) => a.start - b.start || a.pitch.midi - b.pitch.midi),
  )
    .sort((a, b) => a.start - b.start || a.pitch.midi - b.pitch.midi)
    .map<NoteEvent>((n, i) => ({
      id: `n${i}`,
      pitch: n.pitch,
      start: n.start,
      duration: n.duration,
      measureIndex: n.measureIndex,
      measureNumber: measures[n.measureIndex]?.number ?? String(n.measureIndex + 1),
      beatInMeasure: n.beatInMeasure,
      hand: n.hand,
      staff: n.staff,
      ...(n.clef ? { clef: n.clef } : {}),
      voice: n.voice,
      partId: n.partId,
      fingering: n.fingering,
      articulations: n.articulations,
      slurs: n.slurs,
      grace: n.grace,
      velocity: n.velocity,
      ...(n.tap ? { tap: true } : {}),
    }));

  // Pauses (fermatas) slow the music while the held notes sound.
  const timed = holdPauses(
    normalizeTempos(unroll(input.tempos).map((t) => ({ start: startOf(t.measureIndex, t.beatInMeasure), bpm: t.bpm }))),
    notes,
  );
  const paced = { tempos: timed.tempos, ...(timed.holds.length ? { holds: timed.holds } : {}) };

  const issues = [...input.issues];
  // Bars are checked as written: the issues point at the printed bars.
  if (!input.skipBarCheck) issues.push(...checkBars(writtenMeasures, input.measuresByPart, input.parts));
  if (notes.length === 0) {
    issues.push({ severity: 'error', code: 'no-notes', message: 'No playable notes were found in this file.' });
  }

  return {
    ...(input.title ? { title: input.title } : {}),
    ...(input.composer ? { composer: input.composer } : {}),
    source: input.source,
    parts: input.parts,
    measures,
    ...(unrolled ? { writtenMeasures } : {}),
    notes,
    ...paced,
    dynamics: unroll(input.dynamics)
      .map((d) => ({
        start: startOf(d.measureIndex, d.beatInMeasure),
        measureIndex: d.measureIndex,
        mark: d.mark,
        partId: d.partId,
      }))
      .sort((a, b) => a.start - b.start),
    issues: issues.sort((a, b) => (a.measureIndex ?? -1) - (b.measureIndex ?? -1)),
    duration,
  };
}

type Placed = RawNote & { start: number };

/** Join notes tied across beats or bars into one longer note. Input must be sorted by start. */
function joinTies(notes: Placed[]): Placed[] {
  const out: Placed[] = [];
  const open = new Map<string, Placed>();
  for (const note of notes) {
    const key = `${note.partId}|${note.staff}|${note.pitch.midi}`;
    const held = note.grace ? undefined : open.get(key);
    if (note.tieStop && held && Math.abs(held.start + held.duration - note.start) < EPSILON) {
      held.duration = note.start + note.duration - held.start;
      if (!note.tieStart) open.delete(key);
      continue;
    }
    const copy = { ...note };
    out.push(copy);
    if (note.tieStart && !note.grace) open.set(key, copy);
    else open.delete(key);
  }
  return out;
}

const HAND_LABEL: Record<Hand, string> = { right: 'Right hand', left: 'Left hand' };

/**
 * Flag bars whose notes and rests don't add up to the time signature.
 * This is the most common sign of a scanning (OMR) mistake, such as a missed dot or rest.
 */
export function checkBars(measures: Measure[], measuresByPart: RawMeasure[][], parts: Part[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const firstIsPickup = !!measures[0] && measures[0].duration < nominalLength(measures[0].timeSignature) - EPSILON;
  measuresByPart.forEach((partMeasures, partIndex) => {
    const partId = parts[partIndex]?.id ?? '';
    partMeasures.forEach((m, index) => {
      const expected = nominalLength(m.timeSignature);
      const isFirst = index === 0;
      const isLast = index === partMeasures.length - 1;
      // Extra voices may stop early (score editors allow it), so a staff is only short when even its
      // fullest voice is short.
      const fullest = new Map<number, number>();
      for (const v of m.voiceTotals) fullest.set(v.staff, Math.max(fullest.get(v.staff) ?? 0, v.total));
      const shortStaves = new Set<number>();
      for (const v of m.voiceTotals) {
        const where = m.handForStaff ? HAND_LABEL[m.handForStaff(v.staff)] : `Staff ${v.staff}`;
        const label = `${where} (staff ${v.staff}, voice ${v.voice})`;
        const base = {
          measureIndex: index,
          measureNumber: m.number,
          partId,
          staff: v.staff,
          voice: v.voice,
          expected,
          actual: v.total,
        };
        const sig = `${m.timeSignature.beats}/${m.timeSignature.beatType}`;
        if (v.total > expected + BAR_TOLERANCE) {
          issues.push({
            ...base,
            severity: 'error',
            code: 'measure-too-long',
            message: `Bar ${m.number}: ${label} has ${fmt(v.total)} beats, but ${sig} allows ${fmt(expected)}. Check for an extra note or a misread rhythm.`,
          });
        } else if (v.total < expected - BAR_TOLERANCE && v.total === fullest.get(v.staff) && !shortStaves.has(v.staff)) {
          shortStaves.add(v.staff);
          const pickup = m.implicit || (isFirst && v.total > 0) || (isLast && firstIsPickup);
          if (pickup) continue;
          issues.push({
            ...base,
            severity: 'warning',
            code: 'measure-too-short',
            message: `Bar ${m.number}: ${label} has ${fmt(v.total)} beats, but ${sig} needs ${fmt(expected)}. A rest or dot may be missing.`,
          });
        }
      }
    });
  });
  return issues;
}

function nominalLength(t: TimeSignature): number {
  return (t.beats * 4) / t.beatType;
}

function fmt(beats: number): string {
  return Number.isInteger(beats) ? String(beats) : String(Math.round(beats * 1000) / 1000);
}
