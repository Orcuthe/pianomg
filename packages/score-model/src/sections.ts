import type { Score } from './types.js';

/** A run of bars to learn and score as one, like a verse or a four-bar phrase. */
export interface Section {
  /** 0-based, in order. */
  index: number;
  /** A short name: the score's rehearsal mark if it has one ("A", "Verse"), otherwise "1", "2", ... */
  label: string;
  /** First and last bar, as 0-based indices into `Score.measures` (inclusive). */
  from: number;
  to: number;
  /** The first and last bar numbers as printed, for "bars 5–8". */
  firstNumber: string;
  lastNumber: string;
  /**
   * When this section is a repeat of the same printed bars as an earlier one (a repeat sign, a D.C.), that section's
   * index: it is the same music, so it is learnt once.
   */
  repeatOf?: number;
}

export interface SectionOptions {
  /** Bars per section when the score gives no other guide. Default 4, the usual phrase length. */
  phraseBars?: number;
  /** A section with a rehearsal mark longer than this is split into phrases. Default 8. */
  maxBars?: number;
  /**
   * Start a new section where earlier music comes back written out (three bars or more the same as the start
   * of an earlier section), so the return lines up with it. Default true.
   */
  returns?: boolean;
}

/**
 * Split a score into sections for practising and scoring: at rehearsal marks and at double bar
 * lines or repeat signs where the score has them, and otherwise into four-bar phrases. Long
 * marked sections are split into phrases too, and a pickup bar joins the first section. Where
 * earlier music comes back written out, a section starts there too. A section with exactly the
 * same notes as an earlier one (a repeat, played again or written out) is marked as its repeat.
 */
export function findSections(score: Score, options: SectionOptions = {}): Section[] {
  const phrase = Math.max(1, Math.round(options.phraseBars ?? 4));
  const max = Math.max(phrase, Math.round(options.maxBars ?? 8));
  const ms = score.measures;
  if (!ms.length) return [];

  // Where the score itself starts a new section.
  const starts = new Set<number>([0]);
  ms.forEach((m, i) => {
    if (i > 0 && m.mark) starts.add(i);
    if (m.sectionEnd && i + 1 < ms.length) starts.add(i + 1);
  });
  // A pickup bar is part of the first phrase, not a section of its own.
  const pickup = ms[0]!.implicit || (ms.length > 1 && ms[0]!.duration < ms[1]!.duration - 1e-6) ? 1 : 0;
  if (pickup) starts.delete(1);

  let pieces = splitIntoPieces(ms, starts, pickup, phrase, max);

  // Music that comes back written out: a section starts where it returns, so it lines up with the first time.
  const notesIn = barContents(score);
  if (options.returns ?? true) {
    const pieceStarts = new Set(pieces.map((p) => p.from));
    let added = false;
    for (let b = 1; b < ms.length; b++) {
      if (pieceStarts.has(b) || starts.has(b)) continue;
      for (const a of pieceStarts) {
        if (a + RETURN_BARS > b) continue;
        if (sameBars(notesIn, a, b, RETURN_BARS)) {
          starts.add(b);
          added = true;
          break;
        }
      }
    }
    if (added) pieces = splitIntoPieces(ms, starts, pickup, phrase, max);
  }

  // The notes each section plays, to spot a repeat of an earlier one (played again, or written out).
  const key = (p: { from: number; to: number }) => {
    const content = notesIn.slice(p.from, p.to + 1);
    return content.some(Boolean) ? content.join('|') : `printed:${ms.slice(p.from, p.to + 1).map((m) => m.written ?? m.index).join(',')}`;
  };
  const firstWith = new Map<string, number>();
  const labels: string[] = [];
  let count = 0;
  return pieces.map((p, index) => {
    const earlier = firstWith.get(key(p));
    if (earlier === undefined) {
      firstWith.set(key(p), index);
      count++;
    }
    // A repeat keeps the name of the section it repeats.
    const label = p.mark ? (p.parts > 1 ? `${p.mark}${p.part + 1}` : p.mark) : earlier === undefined ? String(count) : labels[earlier]!;
    labels.push(label);
    return {
      index,
      label,
      from: p.from,
      to: p.to,
      firstNumber: ms[p.from]!.number,
      lastNumber: ms[p.to]!.number,
      ...(earlier !== undefined ? { repeatOf: earlier } : {}),
    };
  });
}

/** Bars the same as the start of an earlier section, in a row, for the music to count as coming back. */
const RETURN_BARS = 3;

/** Each bar's notes, as text that is the same for the same music: hand, key, beat in the bar and length. */
function barContents(score: Score): string[] {
  const out: string[][] = score.measures.map(() => []);
  for (const n of score.notes) {
    const m = score.measures[n.measureIndex];
    if (!m || n.grace) continue;
    out[n.measureIndex]!.push(`${n.hand[0]}${n.pitch.midi}@${Math.round((n.start - m.start) * 48)}:${Math.round(n.duration * 48)}`);
  }
  return out.map((notes) => notes.sort().join(' '));
}

/** True when `count` bars from `b` are the same as from `a`, have notes, and aren't all one bar over and over. */
function sameBars(bars: readonly string[], a: number, b: number, count: number): boolean {
  if (b + count > bars.length) return false;
  for (let i = 0; i < count; i++) if (!bars[a + i] || bars[a + i] !== bars[b + i]) return false;
  return new Set(bars.slice(a, a + count)).size > 1;
}

function splitIntoPieces(ms: Score['measures'], starts: Set<number>, pickup: number, phrase: number, max: number) {
  const marked = [...starts].sort((a, b) => a - b);
  const blocks: Array<{ from: number; to: number; mark?: string }> = marked.map((from, i) => ({
    from,
    to: (marked[i + 1] ?? ms.length) - 1,
    ...(ms[from]!.mark ? { mark: ms[from]!.mark } : {}),
  }));

  // Split anything long into phrases; a short leftover joins the phrase before it.
  const pieces: Array<{ from: number; to: number; mark?: string; part: number; parts: number }> = [];
  for (const b of blocks) {
    const lead = b.from === 0 ? pickup : 0;
    const length = b.to - b.from + 1 - lead;
    // Marked sections stay whole up to `maxBars`; unmarked stretches become phrases sooner.
    if (length <= (b.mark ? max : phrase + Math.floor(phrase / 2))) {
      pieces.push({ ...b, part: 0, parts: 1 });
      continue;
    }
    const cuts: number[] = [];
    for (let at = b.from + lead; at <= b.to; at += phrase) cuts.push(at);
    if (cuts.length > 1 && b.to - cuts.at(-1)! + 1 < Math.ceil(phrase / 2)) cuts.pop();
    cuts[0] = b.from;
    cuts.forEach((from, i) => pieces.push({ from, to: (cuts[i + 1] ?? b.to + 1) - 1, ...(b.mark ? { mark: b.mark } : {}), part: i, parts: cuts.length }));
  }

  return pieces;
}

/** The section a bar belongs to. */
export function sectionOf(sections: readonly Section[], measureIndex: number): Section | undefined {
  return sections.find((s) => measureIndex >= s.from && measureIndex <= s.to);
}
