import type { NoteResult } from '@pianomg/performance-matcher';
import type { Hand, NoteEvent, Score, Section } from '@pianomg/score-model';

/**
 * After playing: why a section went wrong, and the one or two things to practise about it. Each rule reads
 * what the playing shows, as a teacher would; nothing here guesses at fingering, phrasing, touch or style.
 */

export type ProblemKind = 'notes' | 'weakHand' | 'rhythm' | 'join' | 'recovery' | 'coordination' | 'speed';

/** What to practise for each problem. */
export type FixKind = 'copyMe' | 'tapRhythm' | 'handAlone' | 'joinTheJoins' | 'coldStarts' | 'blockedChords' | 'speedLadder';

export const FIX_FOR: Record<ProblemKind, FixKind> = {
  notes: 'copyMe',
  weakHand: 'handAlone',
  rhythm: 'tapRhythm',
  join: 'joinTheJoins',
  recovery: 'coldStarts',
  coordination: 'blockedChords',
  speed: 'speedLadder',
};

export interface Problem {
  kind: ProblemKind;
  fix: FixKind;
  /** The bars it's about (0-based, played order, inclusive). */
  bars: [number, number];
  /** For a weak hand: which. */
  hand?: Hand;
  /** `sure` when it showed in more than one run, `likely` from one run alone. */
  confidence: 'sure' | 'likely';
  /** What the playing showed, in words for the pupil: "Bars 9 to 12 had wrong notes". */
  found: string;
  /** What to do about it: "let's tidy them with Copy me". */
  todo: string;
}

/** One run of a section (or of the whole piece) to learn from. */
export interface Run {
  results: readonly NoteResult[];
  /** Speed played at, 1 = full. */
  speed: number;
  /** Which hands the pupil played. */
  hands: readonly Hand[];
  /** The input: chords can only be judged for togetherness on a digital piano. */
  source?: 'midi' | 'mic' | 'keys';
}

export interface SectionDiagnosis {
  section: number;
  /** The latest run's score for the section, 0 to 100. */
  score: number;
  /** Most important first, at most two. Empty when nothing stands out. */
  problems: Problem[];
}

const ORDER: ProblemKind[] = ['notes', 'weakHand', 'rhythm', 'join', 'recovery', 'coordination', 'speed'];

/** A bar is "wrong notes" when a quarter or more of its notes were missed or wrong. */
const BAD_BAR = 0.25;

const isRightKey = (r: NoteResult) => r.grade === 'perfect' || r.grade === 'good' || r.grade === 'early' || r.grade === 'late';
const isOnTime = (r: NoteResult) => r.grade === 'perfect' || r.grade === 'good';
/** A wrong key that was really the right key a little early or late costs nothing. */
const isWrong = (r: NoteResult) => r.grade === 'wrong' && !r.rightKey;

/** How well a run went, 0 to 100: on time counts in full, early or late half; wrong keys take a little off. */
export function runScore(results: readonly NoteResult[]): number {
  const expected = results.filter((r) => r.grade !== 'wrong');
  if (!expected.length) return 0;
  const got = expected.reduce((s, r) => s + (isOnTime(r) ? 1 : isRightKey(r) ? 0.5 : 0), 0);
  const wrong = results.filter(isWrong).length;
  return Math.max(0, Math.round(((got - wrong * 0.25) / expected.length) * 100));
}

export function diagnoseSection(score: Score, section: Section, runs: readonly Run[]): SectionDiagnosis {
  const inSection = (r: NoteResult) => r.measureIndex >= section.from && r.measureIndex <= section.to;
  const mine = runs.map((run) => ({ ...run, results: run.results.filter(inSection) })).filter((run) => run.results.length);
  const latest = mine.at(-1);
  if (!latest) return { section: section.index, score: 0, problems: [] };
  const byId = new Map(score.notes.map((n) => [n.id, n]));
  const handOf = (r: NoteResult): Hand => handFor(r, byId, score);
  const words = barWords(score);
  const found: Problem[] = [];
  const add = (p: Omit<Problem, 'fix'>) => found.push({ ...p, fix: FIX_FOR[p.kind] });

  // Wrong pitches, in the same bars: notes not learnt.
  const bad = badBars(latest.results, section);
  if (bad.length) {
    const before = mine.length > 1 ? new Set(badBars(mine.at(-2)!.results, section)) : null;
    const again = before ? bad.filter((b) => before.has(b)) : [];
    const bars = spanOf(again.length ? again : bad);
    const inBars = latest.results.filter((r) => r.measureIndex >= bars[0] && r.measureIndex <= bars[1]);
    const what = inBars.some(isWrong) ? 'wrong notes' : 'notes missed out';
    add({ kind: 'notes', bars, confidence: again.length ? 'sure' : 'likely', found: `${words(bars)} had ${what}`, todo: 'let’s tidy them with Copy me' });
  }

  // One hand clean, the other not: the weak hand on its own.
  if (latest.hands.length > 1) {
    const acc = (hand: Hand) => accuracy(latest.results.filter((r) => handOf(r) === hand));
    const right = acc('right');
    const left = acc('left');
    if (right !== null && left !== null) {
      const weak: Hand | null = right >= 0.85 && left <= 0.7 ? 'left' : left >= 0.85 && right <= 0.7 ? 'right' : null;
      if (weak) {
        const bars: [number, number] = [section.from, section.to];
        add({ kind: 'weakHand', hand: weak, bars, confidence: 'likely', found: `The ${weak} hand found ${words(bars).toLowerCase()} harder`, todo: `practise the ${weak} hand on its own` });
      }
    }
  }

  // Right notes, uneven timing: rhythm.
  const expected = latest.results.filter((r) => r.grade !== 'wrong');
  const rightKey = expected.filter(isRightKey);
  if (expected.length >= 4 && rightKey.length / expected.length >= 0.8) {
    const off = rightKey.filter((r) => r.grade === 'early' || r.grade === 'late').length / rightKey.length;
    if (off >= 0.35) {
      const bars: [number, number] = [section.from, section.to];
      add({ kind: 'rhythm', bars, confidence: 'likely', found: `The notes were right, but the timing was uneven`, todo: 'tap the rhythm first, then play to a slow beat' });
    }
  }

  // A hold-up at a barline: the joins.
  const joins = holdUps(score, latest.results, section);
  if (joins.length) {
    const before = mine.length > 1 ? new Set(holdUps(score, mine.at(-2)!.results, section)) : null;
    const again = before ? joins.filter((b) => before.has(b)) : [];
    const at = (again.length ? again : joins)[0]!;
    const bars: [number, number] = [at - 1, at];
    add({ kind: 'join', bars, confidence: again.length ? 'sure' : 'likely', found: `There was a hold-up going into bar ${score.measures[at]?.number ?? at + 1}`, todo: 'join the joins: the end of one bar onto the start of the next' });
  }

  // After a slip, the music fell apart: recovery.
  const collapse = collapseAfterSlip(latest.results);
  if (collapse !== null) {
    const bars: [number, number] = [collapse, section.to];
    add({ kind: 'recovery', bars, confidence: 'likely', found: `After a slip in bar ${score.measures[collapse]?.number ?? collapse + 1}, it was hard to get going again`, todo: 'practise starting from different places' });
  }

  // Chords split between the hands, not together (only a digital piano times this well enough).
  if (latest.source === 'midi' && latest.hands.length > 1 && apartChords(latest.results, handOf)) {
    const bars: [number, number] = [section.from, section.to];
    add({ kind: 'coordination', bars, confidence: 'likely', found: 'The hands weren’t quite together on the chords', todo: 'play the chords as blocks, both hands at once' });
  }

  // Fine slowly, falls apart near full speed.
  const slow = mine.filter((r) => r.speed <= 0.8).map((r) => runScore(r.results));
  if (latest.speed >= 0.9 && slow.length && Math.max(...slow) >= 85 && runScore(latest.results) < 70) {
    // The notes and the rhythm were fine slowly, so what went wrong at speed is the speed.
    for (let i = found.length - 1; i >= 0; i--) if (found[i]!.kind === 'notes' || found[i]!.kind === 'rhythm') found.splice(i, 1);
    const bars: [number, number] = [section.from, section.to];
    add({ kind: 'speed', bars, confidence: 'sure', found: 'It went well slowly but not yet at full speed', todo: 'climb the speed ladder, with short bursts at full speed' });
  }

  found.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.confidence === 'sure' ? -1 : 1));
  return { section: section.index, score: runScore(latest.results), problems: found.slice(0, 2) };
}

/** Which hand a result belongs to: its score note's, or for a wrong note the hand whose notes it's nearest. */
function handFor(r: NoteResult, byId: Map<string, NoteEvent>, score: Score): Hand {
  const note = r.noteId ? byId.get(r.noteId) : undefined;
  if (note) return note.hand;
  let best: NoteEvent | null = null;
  for (const n of score.notes) {
    if (n.measureIndex !== r.measureIndex) continue;
    if (!best || Math.abs(n.pitch.midi - r.midi) < Math.abs(best.pitch.midi - r.midi)) best = n;
  }
  return best?.hand ?? (r.midi >= 60 ? 'right' : 'left');
}

function accuracy(results: readonly NoteResult[]): number | null {
  const expected = results.filter((r) => r.grade !== 'wrong');
  if (expected.length < 3) return null;
  return expected.filter(isRightKey).length / expected.length;
}

function badBars(results: readonly NoteResult[], section: Section): number[] {
  const out: number[] = [];
  for (let bar = section.from; bar <= section.to; bar++) {
    const here = results.filter((r) => r.measureIndex === bar);
    const expected = here.filter((r) => r.grade !== 'wrong').length;
    if (!expected) continue;
    const bad = here.filter((r) => r.grade === 'missed').length + here.filter(isWrong).length;
    if (bad >= Math.max(1, expected * BAD_BAR)) out.push(bar);
  }
  return out;
}

const spanOf = (bars: readonly number[]): [number, number] => [Math.min(...bars), Math.max(...bars)];

function barWords(score: Score) {
  return ([from, to]: [number, number]) => {
    const a = score.measures[from]?.number ?? String(from + 1);
    const b = score.measures[to]?.number ?? String(to + 1);
    return from === to ? `Bar ${a}` : `Bars ${a} to ${b}`;
  };
}

/**
 * Bars (within the section, after its first) whose first notes came late or not at all while the end of the bar
 * before was fine and the rest of the bar was mostly fine: a hold-up at the barline.
 */
function holdUps(score: Score, results: readonly NoteResult[], section: Section): number[] {
  const out: number[] = [];
  for (let bar = section.from + 1; bar <= section.to; bar++) {
    const m = score.measures[bar];
    if (!m) continue;
    const here = results.filter((r) => r.measureIndex === bar && r.grade !== 'wrong').sort((a, b) => a.beat - b.beat);
    const before = results.filter((r) => r.measureIndex === bar - 1 && r.grade !== 'wrong').sort((a, b) => a.beat - b.beat);
    if (!here.length || !before.length) continue;
    const firstBeat = here[0]!.beat;
    const first = here.filter((r) => Math.abs(r.beat - firstBeat) < 1e-6);
    const lastBeat = before.at(-1)!.beat;
    const last = before.filter((r) => Math.abs(r.beat - lastBeat) < 1e-6);
    const rest = here.filter((r) => r.beat > firstBeat + 1e-6);
    const restOk = !rest.length || rest.filter(isRightKey).length / rest.length >= 0.7;
    if (first.every((r) => r.grade === 'late' || r.grade === 'missed') && last.every(isOnTime) && restOk) out.push(bar);
  }
  return out;
}

/** The bar of a slip after which four or more notes in a row went missing, or null. */
function collapseAfterSlip(results: readonly NoteResult[]): number | null {
  const expected = results.filter((r) => r.grade !== 'wrong').sort((a, b) => a.beat - b.beat);
  let run = 0;
  let start: NoteResult | null = null;
  let hadGood = false;
  for (const r of expected) {
    if (r.grade === 'missed') {
      if (!run) start = r;
      run++;
      if (run >= 4 && hadGood && start) return start.measureIndex;
    } else {
      run = 0;
      if (isRightKey(r)) hadGood = true;
    }
  }
  return null;
}

/** True when, on moments both hands play, the hands were 60 ms or more apart in at least 40% of them (three or more moments). */
function apartChords(results: readonly NoteResult[], handOf: (r: NoteResult) => Hand): boolean {
  const moments = new Map<number, { right: number[]; left: number[] }>();
  for (const r of results) {
    if (!isRightKey(r) || r.offset === undefined) continue;
    const m = moments.get(r.beat) ?? { right: [], left: [] };
    m[handOf(r)].push(r.offset);
    moments.set(r.beat, m);
  }
  const both = [...moments.values()].filter((m) => m.right.length && m.left.length);
  if (both.length < 3) return false;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const apart = both.filter((m) => Math.abs(mean(m.right) - mean(m.left)) >= 0.06).length;
  return apart / both.length >= 0.4;
}
