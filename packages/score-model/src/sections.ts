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
}

export interface SectionOptions {
  /** Bars per section when the score gives no other guide. Default 4, the usual phrase length. */
  phraseBars?: number;
  /** A section with a rehearsal mark longer than this is split into phrases. Default 8. */
  maxBars?: number;
}

/**
 * Split a score into sections for practising and scoring: at rehearsal marks and at double bar
 * lines or repeat signs where the score has them, and otherwise into four-bar phrases. Long
 * marked sections are split into phrases too, and a pickup bar joins the first section.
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

  return pieces.map((p, index) => ({
    index,
    label: p.mark ? (p.parts > 1 ? `${p.mark}${p.part + 1}` : p.mark) : String(index + 1),
    from: p.from,
    to: p.to,
    firstNumber: ms[p.from]!.number,
    lastNumber: ms[p.to]!.number,
  }));
}

/** The section a bar belongs to. */
export function sectionOf(sections: readonly Section[], measureIndex: number): Section | undefined {
  return sections.find((s) => measureIndex >= s.from && measureIndex <= s.to);
}
