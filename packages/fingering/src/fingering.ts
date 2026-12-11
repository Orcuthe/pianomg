import type { Hand, NoteEvent, Score } from '@pianomg/score-model';

/** 1 = thumb, 2 = index, 3 = middle, 4 = ring, 5 = little finger. */
export type Finger = 1 | 2 | 3 | 4 | 5;

export interface FingeringResult {
  /** A finger for every note that can have one: the score's own where it has one, otherwise a suggestion. */
  fingers: Map<string, Finger>;
  /** Only the suggestions: notes the score left without a finger number. Keyed by note id. */
  suggested: Map<string, Finger>;
  /**
   * The suggestions worth writing on sheet music, as a printed edition would: where a hand starts,
   * where it moves to a new place on the keyboard, and in chords. Between them the hand keeps
   * one finger per key, so the other numbers follow on their own.
   */
  marked: Set<string>;
}

export interface FingeringOptions {
  /**
   * Keep the score's own finger numbers and only fill gaps. Default true.
   * Set false to suggest a finger for every note, ignoring what is written.
   */
  keepWritten?: boolean;
}

/** The notes one hand plays at one moment, low to high, with notes on the same key merged. */
interface Moment {
  start: number;
  end: number;
  measureIndex: number;
  keys: Array<{ midi: number; /** in the hand's direction: up the keyboard for the right hand, down for the left */ pos: number; step: number; black: boolean; ids: string[]; written?: Finger }>;
}

/** Fingers for a moment's keys, in the same order as the keys. */
type State = Finger[];

const FINGERS: Finger[] = [1, 2, 3, 4, 5];
const BLACK = new Set([1, 3, 6, 8, 10]);
const STEP_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 } as const;
const EPS = 1e-6;

/**
 * Comfortable distances between two fingers of one hand, in semitones from the lower-numbered finger's
 * key to the higher one's, measured up the keyboard for the right hand (down for the left).
 * [shortest possible, shortest comfortable, shortest relaxed, longest relaxed, longest comfortable, longest possible].
 * After Parncutt, Sloboda, Clarke, Raekallio and Desain (1997), "An ergonomic model of keyboard fingering".
 * Negative numbers are crossings, which only the thumb can do: thumb under, or a finger over the thumb.
 */
const SPANS: Record<string, readonly [number, number, number, number, number, number]> = {
  '1-2': [-5, -3, 1, 5, 8, 10],
  '1-3': [-4, -2, 3, 7, 10, 12],
  '1-4': [-3, -1, 5, 9, 12, 14],
  '1-5': [-1, 1, 7, 10, 13, 15],
  '2-3': [1, 1, 1, 2, 3, 5],
  '2-4': [1, 1, 3, 4, 5, 7],
  '2-5': [2, 2, 5, 6, 8, 10],
  '3-4': [1, 1, 1, 2, 2, 4],
  '3-5': [1, 1, 3, 4, 5, 7],
  '4-5': [1, 1, 1, 2, 3, 5],
};

/**
 * Suggest finger numbers for the notes of a score that have none, hand by hand.
 *
 * Each hand's notes are fingered as a whole, choosing the cheapest path through every
 * possible finger for every note (a Viterbi search). The costs favour what a beginner is taught:
 * one finger per key while the hand can stay in one place, comfortable stretches,
 * no thumb or little finger on black keys where it can be helped, thumb-under and finger-over
 * moves instead of awkward jumps, and fresh hand positions after rests. Fingers written in the score are kept
 * and the suggestions fit around them.
 */
export function suggestFingering(score: Pick<Score, 'notes'>, options: FingeringOptions = {}): FingeringResult {
  const keepWritten = options.keepWritten ?? true;
  const fingers = new Map<string, Finger>();
  const suggested = new Map<string, Finger>();
  const marked = new Set<string>();

  const byHand = new Map<string, NoteEvent[]>();
  for (const n of score.notes) {
    if (n.tap) continue; // a tap (a click, a knock) is any key: no finger to suggest
    const key = `${n.partId}|${n.hand}`;
    const list = byHand.get(key) ?? [];
    list.push(n);
    byHand.set(key, list);
  }

  for (const notes of byHand.values()) {
    const hand = notes[0]!.hand;
    for (const run of runs(moments(notes, hand, keepWritten))) {
      const states = solve(run);
      run.forEach((m, i) => {
        const state = states[i]!;
        m.keys.forEach((k, j) => {
          const f = state[j]!;
          for (const id of k.ids) {
            fingers.set(id, f);
            if (k.written === undefined) suggested.set(id, f);
          }
        });
      });
      markPositions(run, states, marked);
    }
  }
  for (const id of marked) if (!suggested.has(id)) marked.delete(id);
  return { fingers, suggested, marked };
}

/** Gather one hand's notes into moments, notes starting together, low to high in the hand's direction. */
function moments(notes: NoteEvent[], hand: Hand, keepWritten: boolean): Moment[] {
  const dir = hand === 'left' ? -1 : 1;
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.pitch.midi - b.pitch.midi);
  const result: Moment[] = [];
  for (const n of sorted) {
    let m = result[result.length - 1];
    if (!m || n.start > m.start + EPS) {
      m = { start: n.start, end: n.start, measureIndex: n.measureIndex, keys: [] };
      result.push(m);
    }
    m.end = Math.max(m.end, n.start + n.duration);
    const written = keepWritten ? (n.fingering[0] as Finger | undefined) : undefined;
    const same = m.keys.find((k) => k.midi === n.pitch.midi);
    if (same) {
      same.ids.push(n.id);
      if (same.written === undefined && written !== undefined) same.written = written;
      continue;
    }
    m.keys.push({
      midi: n.pitch.midi,
      pos: dir * n.pitch.midi,
      step: dir * (n.pitch.octave * 7 + STEP_INDEX[n.pitch.step]),
      black: BLACK.has(((n.pitch.midi % 12) + 12) % 12),
      ids: [n.id],
      ...(written !== undefined && written >= 1 && written <= 5 ? { written } : {}),
    });
  }
  for (const m of result) m.keys.sort((a, b) => a.pos - b.pos);
  return result;
}

/** Split a hand's moments where it plays more keys at once than it has fingers; those moments get no suggestion. */
function runs(all: Moment[]): Moment[][] {
  const out: Moment[][] = [];
  let current: Moment[] = [];
  for (const m of all) {
    if (m.keys.length > 5) {
      if (current.length) out.push(current);
      current = [];
      continue;
    }
    current.push(m);
  }
  if (current.length) out.push(current);
  return out;
}

/** The cheapest fingering for a run of moments. */
function solve(run: Moment[]): State[] {
  const options = run.map(candidates);
  let costs = options[0]!.map((s) => shapeCost(run[0]!, s));
  const back: number[][] = [];
  for (let i = 1; i < run.length; i++) {
    const prev = run[i - 1]!;
    const next = run[i]!;
    const nextCosts: number[] = [];
    const from: number[] = [];
    for (const s of options[i]!) {
      const own = shapeCost(next, s);
      let best = Infinity;
      let bestFrom = 0;
      options[i - 1]!.forEach((p, k) => {
        const c = costs[k]! + moveCost(prev, p, next, s);
        if (c < best - EPS) {
          best = c;
          bestFrom = k;
        }
      });
      nextCosts.push(best + own);
      from.push(bestFrom);
    }
    costs = nextCosts;
    back.push(from);
  }
  let k = costs.indexOf(Math.min(...costs));
  const path: State[] = new Array(run.length);
  for (let i = run.length - 1; i >= 0; i--) {
    path[i] = options[i]![k]!;
    if (i > 0) k = back[i - 1]![k]!;
  }
  return path;
}

/** Every way to finger a moment that keeps its written fingers. Fingers rise with the keys where possible. */
function candidates(m: Moment): State[] {
  const all = arrangements(m.keys.length);
  const fits = (s: State) => m.keys.every((k, i) => k.written === undefined || k.written === s[i]);
  const ordered = all.filter((s) => s.every((f, i) => i === 0 || f > s[i - 1]!));
  const good = ordered.filter(fits);
  if (good.length) return good;
  // Written fingers that cross over within a chord: keep them, in any order.
  const crossed = all.filter(fits);
  return crossed.length ? crossed : ordered;
}

const arrangementCache = new Map<number, State[]>();
function arrangements(n: number): State[] {
  const cached = arrangementCache.get(n);
  if (cached) return cached;
  const out: State[] = [];
  const walk = (prefix: Finger[]) => {
    if (prefix.length === n) return void out.push(prefix);
    for (const f of FINGERS) if (!prefix.includes(f)) walk([...prefix, f]);
  };
  walk([]);
  arrangementCache.set(n, out);
  return out;
}

/** How awkward two fingers are on two keys, from the comfortable spans. */
function spanCost(fa: Finger, pa: number, fb: Finger, pb: number, melodic: boolean): number {
  if (fa === fb) return pa === pb ? 0 : melodic ? 8 : 50;
  const [lo, hi] = fa < fb ? [fa, fb] : [fb, fa];
  const d = fa < fb ? pb - pa : pa - pb;
  const [minPrac, minComf, minRel, maxRel, maxComf, maxPrac] = SPANS[`${lo}-${hi}`]!;
  if (melodic && lo === 1 && d < 0) {
    // Thumb under, or a finger over the thumb, as in a scale: normal, with finger 3 easiest.
    const cross = [0, 0, 2.5, 1.5, 3, 20][hi]!;
    return cross + Math.max(0, -d - 2) + (d < minComf ? 2 * (minComf - d) : 0) + (d < minPrac ? 10 * (minPrac - d) : 0);
  }
  const thumb = lo === 1 ? 2 : 1;
  let cost = 0;
  if (d > maxRel) cost += thumb * (d - maxRel);
  if (d < minRel) cost += thumb * (minRel - d);
  if (d > maxComf) cost += 2 * (d - maxComf);
  if (d < minComf) cost += 2 * (minComf - d);
  if (d > maxPrac) cost += 10 * (d - maxPrac);
  if (d < minPrac) cost += 10 * (minPrac - d);
  return cost;
}

/** The cost of a chord shape (or a single key) on its own. */
function shapeCost(m: Moment, s: State): number {
  let cost = 0;
  m.keys.forEach((k, i) => {
    const f = s[i]!;
    if (k.black && f === 1) cost += 2.5;
    if (k.black && f === 5) cost += 1;
    if (f >= 4) cost += 0.15;
    if (i > 0) {
      const p = m.keys[i - 1]!;
      cost += spanCost(s[i - 1]!, p.pos, f, k.pos, false);
      if (f < s[i - 1]!) cost += 20;
      // One finger per key here too: a chord a fifth wide (C and G) takes fingers 1 and 5, and so do wider ones.
      const steps = k.step - p.step;
      if (steps <= 7) cost += Math.min(3, Math.abs(f - s[i - 1]! - Math.min(4, steps)));
    }
  });
  return cost;
}

/** The cost of moving the hand from one moment to the next. */
function moveCost(a: Moment, sa: State, b: Moment, sb: State): number {
  let cost = 0;
  let pairs = 0;
  let same = 0;
  const long = a.end - a.start >= 2 - EPS;
  a.keys.forEach((ka, i) => {
    b.keys.forEach((kb, j) => {
      const fa = sa[i]!;
      const fb = sb[j]!;
      pairs++;
      if (ka.midi === kb.midi) {
        // The same key again: beginners keep the same finger.
        if (fa !== fb) cost += 4;
        return;
      }
      if (fa === fb) {
        // One finger, two keys: a jump, and impossible if the first is still held down.
        const dist = Math.abs(kb.pos - ka.pos);
        // Easier after a long note, which leaves time to move the hand.
        same += a.end > b.start + EPS ? 30 : long ? 1 + 0.25 * dist : 4 + 0.5 * dist;
        return;
      }
      cost += spanCost(fa, ka.pos, fb, kb.pos, true);
      // Beginners keep one finger per key: two keys apart wants fingers two apart.
      const steps = kb.step - ka.step;
      if (Math.abs(steps) <= 4) cost += 0.5 * Math.min(3, Math.abs(fb - fa - steps));
    });
  });
  const total = (pairs ? cost / pairs : 0) + same;
  // After a rest the hand has time to move, so a new position costs much less.
  // A long note gives it a little time too.
  const gap = b.start - a.end;
  // A rest of a beat or more lets it lift and land anywhere.
  if (gap > EPS) return gap >= 1 - EPS ? Math.min(total, 1) : Math.min(total * 0.5, 3);
  return long ? total * 0.7 : total;
}

/**
 * Pick the suggestions worth printing: every note of the first moment, then each note whose finger isn't
 * the one a hand left in place would use, counting one finger per key from the nearest note just before.
 */
function markPositions(run: Moment[], states: State[], marked: Set<string>): void {
  run.forEach((m, i) => {
    const s = states[i]!;
    const prev = run[i - 1];
    const ps = states[i - 1];
    m.keys.forEach((k, j) => {
      let show = !prev || !ps;
      if (prev && ps) {
        let nearest = 0;
        prev.keys.forEach((p, n) => {
          if (Math.abs(p.pos - k.pos) < Math.abs(prev.keys[nearest]!.pos - k.pos)) nearest = n;
        });
        show = ps[nearest]! + (k.step - prev.keys[nearest]!.step) !== s[j];
      }
      if (show) for (const id of k.ids) marked.add(id);
    });
  });
}

