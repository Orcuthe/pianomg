import type { Hand, NoteEvent, Score, ValidationIssue } from '@pianomg/score-model';

/**
 * How serious a finding is:
 * - `problem`: practice will be wrong here until it is fixed (a bar with too many beats).
 * - `check`: probably a scanning mistake; worth a look against the printed music.
 * - `note`: good to know, nothing to fix.
 */
export type Severity = 'problem' | 'check' | 'note';

export type FindingCode =
  | 'bar-too-long'
  | 'bar-too-short'
  | 'no-notes'
  | 'repeats'
  | 'clef-jump'
  | 'out-of-range'
  | 'very-short-notes'
  | 'doubled-notes'
  | 'big-leap'
  | 'one-hand'
  | 'from-midi'
  | 'no-fingering';

export interface Finding {
  severity: Severity;
  code: FindingCode;
  /** A short heading, such as "Bar 5 has too many beats". */
  title: string;
  /** What was found, in plain words. */
  detail: string;
  /** What to do about it. */
  fix: string;
  measureIndex?: number;
  measureNumber?: string;
  hand?: Hand;
}

export interface BarFindings {
  measureIndex: number;
  measureNumber: string;
  findings: Finding[];
  /** The most serious finding in the bar. */
  worst: Severity;
}

export interface Diagnosis {
  /** `ready` to practise, worth a `check`, or has `problems` to fix first. */
  verdict: 'ready' | 'check' | 'problems';
  /** One sentence for the top of the screen. */
  headline: string;
  /** Every finding, most serious first, then in bar order. */
  findings: Finding[];
  /** Findings grouped by bar, in bar order (only bars with something to say). */
  bars: BarFindings[];
  /** Facts about the piece, for a summary card. */
  facts: {
    title: string;
    composer?: string;
    bars: number;
    /** Every bar's number as printed, in order. */
    barNumbers: string[];
    notes: number;
    hands: Hand[];
    /** Lowest and highest notes, such as ["C3", "G5"]. */
    range: [string, string] | null;
    timeSignature: string;
    hasFingering: boolean;
  };
}

export interface DiagnoseOptions {
  /** Notes outside this MIDI range are flagged as unusual for the learner's level. Default C2 to C7 (36 to 96). */
  comfortableRange?: readonly [number, number];
}

const RANK: Record<Severity, number> = { problem: 0, check: 1, note: 2 };
const HAND_NAME: Record<Hand, string> = { right: 'right hand', left: 'left hand' };

/** Check a score before practice. Pure: give it a `@pianomg/score-model` Score, get findings back. */
export function diagnose(score: Score, options: DiagnoseOptions = {}): Diagnosis {
  const findings: Finding[] = [];
  const bar = (i: number) => score.measures[i]?.number ?? String(i + 1);
  const notes = score.notes.filter((n) => !n.grace);

  // 1. What score-model found while reading: bars that don't add up, repeats, no notes.
  for (const issue of score.issues) findings.push(fromIssue(score, issue));

  // 2. A bar far above or below its neighbours in the same hand: the usual sign of a misread clef.
  for (const hand of ['right', 'left'] as const) {
    const medians = new Map<number, number>();
    for (const m of score.measures) {
      const pitches = notes.filter((n) => n.hand === hand && n.measureIndex === m.index).map((n) => n.pitch.midi);
      if (pitches.length) medians.set(m.index, median(pitches));
    }
    for (const [i, mid] of medians) {
      const around = [medians.get(i - 1), medians.get(i + 1)].filter((v): v is number => v !== undefined);
      if (around.length === 0 || !around.every((v) => Math.abs(mid - v) >= 15)) continue;
      if (around.length === 1) {
        // A first or last bar: only if its neighbour agrees with the bar beyond, so the odd one out is this bar.
        const step = medians.has(i - 1) ? -1 : 1;
        const beyond = medians.get(i + 2 * step);
        if (beyond === undefined || Math.abs(around[0]! - beyond) >= 15) continue;
      }
      const higher = around.every((v) => mid > v);
      findings.push({
        severity: 'check',
        code: 'clef-jump',
        title: `Bar ${bar(i)} jumps ${higher ? 'up' : 'down'} in the ${HAND_NAME[hand]}`,
        detail: `The ${HAND_NAME[hand]}'s notes in bar ${bar(i)} sit more than an octave ${higher ? 'above' : 'below'} the bars around it.`,
        fix: `Compare bar ${bar(i)} with the printed music. If the notes are in the wrong place, a clef (or an 8va sign) was probably misread.`,
        measureIndex: i,
        measureNumber: bar(i),
        hand,
      });
    }
  }

  // 3. Notes off the keyboard, or unusually far out for a learner.
  const [low, high] = options.comfortableRange ?? [36, 96];
  for (const m of score.measures) {
    const inBar = notes.filter((n) => n.measureIndex === m.index);
    const off = inBar.filter((n) => n.pitch.midi < 21 || n.pitch.midi > 108);
    const far = inBar.filter((n) => (n.pitch.midi < low || n.pitch.midi > high) && !off.includes(n));
    if (off.length) {
      findings.push({
        severity: 'problem',
        code: 'out-of-range',
        title: `Bar ${m.number} has notes off the piano`,
        detail: `${names(off)} ${off.length === 1 ? 'is' : 'are'} beyond the 88 keys.`,
        fix: 'These notes must have been misread. Fix them in a score editor, or rescan the page.',
        measureIndex: m.index,
        measureNumber: m.number,
      });
    } else if (far.length) {
      findings.push({
        severity: 'check',
        code: 'out-of-range',
        title: `Bar ${m.number} has very ${far[0]!.pitch.midi < low ? 'low' : 'high'} notes`,
        detail: `${names(far)} ${far.length === 1 ? 'is' : 'are'} unusually far out for early grades.`,
        fix: 'Check these against the printed music. An octave sign or clef may have been misread.',
        measureIndex: m.index,
        measureNumber: m.number,
      });
    }
  }

  // 4. Very short notes (shorter than a 32nd) are rare in early pieces; a stray beam or flag is likely.
  for (const m of score.measures) {
    const tiny = notes.filter((n) => n.measureIndex === m.index && n.duration > 0 && n.duration < 0.125 - 1e-9);
    if (!tiny.length) continue;
    findings.push({
      severity: 'check',
      code: 'very-short-notes',
      title: `Bar ${m.number} has very short notes`,
      detail: `${names(tiny)} ${tiny.length === 1 ? 'is' : 'are'} shorter than a 32nd note.`,
      fix: 'A scan sometimes adds an extra beam or flag. Check the rhythm against the printed music.',
      measureIndex: m.index,
      measureNumber: m.number,
    });
  }

  // 5. The same key twice at the same moment in one voice: a scan read one note twice. (Two voices
  // sharing a note is normal notation, so that isn't flagged.)
  const seen = new Map<string, NoteEvent>();
  const doubled = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    const key = `${n.hand}:${n.staff}:${n.voice}:${n.pitch.midi}:${n.start.toFixed(4)}`;
    if (seen.has(key)) doubled.set(n.measureIndex, [...(doubled.get(n.measureIndex) ?? []), n]);
    else seen.set(key, n);
  }
  for (const [i, list] of doubled) {
    findings.push({
      severity: 'check',
      code: 'doubled-notes',
      title: `Bar ${bar(i)} has a note written twice`,
      detail: `${names(list)} appear${list.length === 1 ? 's' : ''} twice at the same moment in the same hand.`,
      fix: 'It plays fine, but it may hide a misread note. Compare the bar with the printed music.',
      measureIndex: i,
      measureNumber: bar(i),
    });
  }

  // 6. A leap of more than two octaves within a beat in one hand is unlikely in early pieces.
  for (const hand of ['right', 'left'] as const) {
    const line = notes.filter((n) => n.hand === hand);
    const flagged = new Set<number>();
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      if (b.start - a.start > 1 + 1e-9 || b.start === a.start) continue;
      if (Math.abs(b.pitch.midi - a.pitch.midi) <= 24 || flagged.has(b.measureIndex)) continue;
      flagged.add(b.measureIndex);
      findings.push({
        severity: 'check',
        code: 'big-leap',
        title: `Bar ${b.measureNumber} has a very big leap`,
        detail: `The ${HAND_NAME[hand]} jumps from ${a.pitch.name} to ${b.pitch.name} within a beat.`,
        fix: 'Check these notes against the printed music. One of them may be in the wrong octave.',
        measureIndex: b.measureIndex,
        measureNumber: b.measureNumber,
        hand,
      });
    }
  }

  // 7. Notes about the whole piece.
  const hands = (['right', 'left'] as const).filter((h) => notes.some((n) => n.hand === h));
  if (notes.length && hands.length === 1) {
    findings.push({
      severity: 'note',
      code: 'one-hand',
      title: `Only the ${HAND_NAME[hands[0]!]} has notes`,
      detail: `Every note is in the ${HAND_NAME[hands[0]!]}.`,
      fix: 'If the piece is for both hands, a whole staff may be missing from the scan.',
    });
  }
  if (score.source === 'midi') {
    findings.push({
      severity: 'note',
      code: 'from-midi',
      title: 'This is a MIDI file',
      detail: 'MIDI files have no printed layout or finger numbers, so the hands were split at middle C and the sheet music is a best guess.',
      fix: 'For the best results use MusicXML (.musicxml or .mxl), which most score apps can export.',
    });
  }
  const hasFingering = notes.some((n) => n.fingering.length > 0);
  if (notes.length && !hasFingering && score.source !== 'midi') {
    findings.push({
      severity: 'note',
      code: 'no-fingering',
      title: 'No finger numbers',
      detail: 'The score has no finger numbers. Many printed pieces only show a few, and scans often miss them.',
      fix: 'Nothing to fix. Suggested finger numbers can fill the gaps, and your teacher may suggest others.',
    });
  }

  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity] || (a.measureIndex ?? -1) - (b.measureIndex ?? -1));

  const byBar = new Map<number, Finding[]>();
  for (const f of findings) if (f.measureIndex !== undefined) byBar.set(f.measureIndex, [...(byBar.get(f.measureIndex) ?? []), f]);
  const bars: BarFindings[] = [...byBar.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([i, list]) => ({
      measureIndex: i,
      measureNumber: bar(i),
      findings: list,
      worst: list.reduce<Severity>((w, f) => (RANK[f.severity] < RANK[w] ? f.severity : w), 'note'),
    }));

  const problems = findings.filter((f) => f.severity === 'problem');
  const checks = findings.filter((f) => f.severity === 'check');
  const verdict = problems.length ? 'problems' : checks.length ? 'check' : 'ready';
  const pitches = notes.map((n) => n.pitch);
  const lowest = pitches.reduce<(typeof pitches)[number] | undefined>((a, p) => (!a || p.midi < a.midi ? p : a), undefined);
  const highest = pitches.reduce<(typeof pitches)[number] | undefined>((a, p) => (!a || p.midi > a.midi ? p : a), undefined);
  const first = score.measures[0]?.timeSignature;

  return {
    verdict,
    headline: headline(verdict, problems, checks, bars),
    findings,
    bars,
    facts: {
      title: score.title?.trim() || 'Untitled piece',
      composer: score.composer?.trim() || undefined,
      bars: score.measures.length,
      barNumbers: score.measures.map((m) => m.number),
      notes: notes.length,
      hands,
      range: lowest && highest ? [lowest.name, highest.name] : null,
      timeSignature: first ? `${first.beats}/${first.beatType}` : '',
      hasFingering,
    },
  };
}

function fromIssue(score: Score, issue: ValidationIssue): Finding {
  const measure = issue.measureIndex !== undefined ? score.measures[issue.measureIndex] : undefined;
  const number = issue.measureNumber ?? measure?.number;
  const twoStaves = (score.parts.find((p) => p.id === issue.partId)?.staves ?? 1) >= 2;
  const hand: Hand | undefined = !twoStaves ? undefined : issue.staff === 1 ? 'right' : issue.staff === 2 ? 'left' : undefined;
  const who = hand ? `the ${HAND_NAME[hand]}` : 'one part';
  const ts = measure?.timeSignature;
  // score-model counts in quarter notes; say it in the time signature's own beats.
  const inBeats = (q: number | undefined) => (q === undefined || !ts ? '?' : fmt((q * ts.beatType) / 4));
  const where = { measureIndex: issue.measureIndex, measureNumber: number, hand };
  switch (issue.code) {
    case 'measure-too-long':
      return {
        ...where,
        severity: 'problem',
        code: 'bar-too-long',
        title: `Bar ${number} has too many beats`,
        detail: `In ${who}, bar ${number} adds up to ${inBeats(issue.actual)} beats, but the time signature has ${inBeats(issue.expected)}.`,
        fix: 'A note value, dot or rest was probably misread. Compare the bar with the printed music and fix it in a score editor such as MuseScore, then import again.',
      };
    case 'measure-too-short':
      return {
        ...where,
        severity: 'check',
        code: 'bar-too-short',
        title: `Bar ${number} is missing a beat`,
        detail: `In ${who}, bar ${number} adds up to ${inBeats(issue.actual)} beats, but the time signature has ${inBeats(issue.expected)}.`,
        fix: 'A rest or a dot may have been missed. It still plays, but the timing after it may feel wrong.',
      };
    case 'no-notes':
      return {
        severity: 'problem',
        code: 'no-notes',
        title: 'No notes found',
        detail: 'This file has no notes to play.',
        fix: 'Check you chose the right file. If it came from a scan, try scanning again.',
      };
    case 'unsupported-repeat':
      return {
        severity: 'note',
        code: 'repeats',
        title: 'Repeats are played once',
        detail: 'This piece has repeat signs. For now the music is played straight through without repeating.',
        fix: 'Nothing to fix. Practise the repeated section with a loop instead.',
      };
  }
}

function headline(verdict: Diagnosis['verdict'], problems: Finding[], checks: Finding[], bars: BarFindings[]): string {
  const barsWith = (list: Finding[]) => new Set(list.map((f) => f.measureNumber).filter(Boolean)).size;
  if (verdict === 'ready') return 'This piece looks good. Ready to practise!';
  if (verdict === 'check') {
    const n = barsWith(checks);
    return n
      ? `This piece looks mostly fine. ${n === 1 ? 'One bar is' : `${n} bars are`} worth checking against the printed music.`
      : 'This piece looks mostly fine. There is one thing worth checking.';
  }
  const n = barsWith(problems);
  if (!bars.length) return 'This file has a problem that needs fixing before you practise.';
  return `${n === 1 ? 'One bar needs' : `${n} bars need`} fixing before this will play correctly.`;
}

function names(list: readonly NoteEvent[]): string {
  const unique = [...new Set(list.map((n) => n.pitch.name))];
  if (unique.length <= 1) return unique[0] ?? '';
  return `${unique.slice(0, -1).join(', ')} and ${unique.at(-1)}`;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}
