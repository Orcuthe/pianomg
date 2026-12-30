import { NOTE_SETS, type DrillNote } from '@pianomg/drill-engine';
import type { Random } from '@pianomg/drill-engine';
import { raiderMetal } from './siege.js';
import type { MetalId } from './forge.js';
import type { Player } from './players.js';

/**
 * Journeys: made-up tunes to play along to, the notes and scoring behind the Tavern and the Mine Rails (and, later, quest crossings). The app plays a made-up tune with a backing
 * track; in each bar the child's note is marked in gold on the stave, and they play it in time.
 * An on-time note is a sure step, early or late a wobble, a wrong key first a stumble, and none at
 * all a splash. Nothing is lost by a slip: the journey just scores lower.
 *
 * Tunes are made from the child's notes, one hand at a time: treble journeys for the right hand,
 * bass journeys for the left. Each journey goes through four stages: the last note of each bar,
 * any one note of the bar, two notes a bar, then whole bars. The tempo creeps up as the child gets
 * steadier.
 */

export type Hand = 'right' | 'left';
export type RouteId = 'fields' | 'valley' | 'hills';

export interface Route {
  id: RouteId;
  name: string;
  /** Where the journey goes, for the picture and the words. */
  crossing: string;
  notes: () => DrillNote[];
}

export const ROUTES: readonly Route[] = [
  { id: 'fields', name: 'Across the stream', crossing: 'stepping stones across the stream', notes: NOTE_SETS.landmarksAndNeighbours },
  { id: 'valley', name: 'Through the valley', crossing: 'the path through the valley', notes: NOTE_SETS.middle },
  { id: 'hills', name: 'Over the hills', crossing: 'the track over the hills', notes: NOTE_SETS.grandStaff },
];
export const route = (id: RouteId): Route => ROUTES.find((r) => r.id === id)!;

/** The notes a journey's tune uses: the route's notes on the hand's own stave. */
export function journeyNotes(routeId: RouteId, hand: Hand): DrillNote[] {
  const clef = hand === 'right' ? 'treble' : 'bass';
  const own = route(routeId).notes().filter((n) => n.clef === clef);
  return [...new Map(own.map((n) => [n.pitch.midi, n])).values()].sort((a, b) => a.pitch.midi - b.pitch.midi);
}

export type Stage = 1 | 2 | 3 | 4;
export const STAGES: Record<Stage, string> = {
  1: 'The last note of each bar',
  2: 'One note in each bar',
  3: 'Two notes in each bar',
  4: 'Whole bars',
};

/** Bars in a journey's tune, and beats in a bar (4/4). */
export const TUNE_BARS = 8;
export const BEATS = 4;

export interface TuneNote {
  /** Bar number from 0, beat in the bar from 0, and length, in crotchet beats. */
  bar: number;
  beat: number;
  length: number;
  note: DrillNote;
  /** The child's note: marked in gold, not played by the app. */
  child: boolean;
  /** A rest (the Golem Yard's rhythms): nothing sounds, nothing to play. */
  rest?: boolean;
}

export interface Tune {
  notes: TuneNote[];
  /** A chord for each bar, as MIDI pitch classes from the root: for the backing. */
  chords: Array<{ root: number; name: string; tones: number[] }>;
}

/** Rhythms for a bar, in beats: plain, and short enough to read at sight. The last bar holds. */
const RHYTHMS: readonly number[][] = [
  [1, 1, 1, 1],
  [2, 1, 1],
  [1, 1, 2],
  [2, 2],
  [1, 2, 1],
];

const CHORDS = [
  { root: 0, name: 'C', tones: [0, 4, 7] },
  { root: 5, name: 'F', tones: [5, 9, 0] },
  { root: 7, name: 'G', tones: [7, 11, 2] },
  { root: 9, name: 'Am', tones: [9, 0, 4] },
];

/**
 * Make up a tune from `pool` (one stave's notes, low to high), mostly by step with the odd skip,
 * starting near the middle and ending at home (the C, or the note nearest it). The child's notes
 * are chosen for the stage.
 */
export function makeTune(pool: readonly DrillNote[], stage: Stage, random: Random): Tune {
  if (pool.length < 2) throw new Error('A tune needs at least two notes.');
  const pc = (n: DrillNote) => ((n.pitch.midi % 12) + 12) % 12;
  const homeIndex = (() => {
    let best = 0;
    pool.forEach((n, i) => {
      const d = Math.min(pc(n), 12 - pc(n));
      const bestD = Math.min(pc(pool[best]!), 12 - pc(pool[best]!));
      if (d < bestD || (d === bestD && Math.abs(i - pool.length / 2) < Math.abs(best - pool.length / 2))) best = i;
    });
    return best;
  })();
  let at = Math.floor(pool.length / 2);
  const notes: TuneNote[] = [];
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;
  for (let bar = 0; bar < TUNE_BARS; bar++) {
    const last = bar === TUNE_BARS - 1;
    // The first stages are four crotchets a bar throughout, so the child's note is every fourth,
    // always the same length. Later stages mix the rhythms, and end on a held note.
    const steady = stage <= 2;
    const rhythm = steady ? [1, 1, 1, 1] : last ? [4] : bar === TUNE_BARS - 2 ? pick([[2, 2], [1, 1, 2]]) : pick(RHYTHMS);
    let beat = 0;
    rhythm.forEach((length, i) => {
      if (last && i === rhythm.length - 1) at = homeIndex;
      else if (last && steady && i === rhythm.length - 2) {
        // Lead home by step.
        at = homeIndex + (at >= homeIndex ? 1 : -1);
        at = Math.max(0, Math.min(pool.length - 1, at));
      } else if (!(bar === 0 && i === 0)) {
        const r = random();
        const step = r < 0.6 ? 1 : r < 0.85 ? 2 : r < 0.92 ? 0 : 3;
        const dir = random() < 0.5 ? -1 : 1;
        let next = at + dir * step;
        if (next < 0 || next >= pool.length) next = at - dir * step;
        at = Math.max(0, Math.min(pool.length - 1, next));
      }
      notes.push({ bar, beat, length, note: pool[at]!, child: false });
      beat += length;
    });
  }
  // The child's notes, bar by bar.
  for (let bar = 0; bar < TUNE_BARS; bar++) {
    const inBar = notes.filter((n) => n.bar === bar);
    if (stage === 4) inBar.forEach((n) => (n.child = true));
    else if (stage === 1) inBar[inBar.length - 1]!.child = true;
    else if (stage === 2) pick(inBar).child = true;
    else {
      // Two a bar, where the bar has two; a held last bar has one.
      const order = [...inBar].sort(() => random() - 0.5);
      order.slice(0, Math.min(2, inBar.length)).forEach((n) => (n.child = true));
    }
  }
  // A chord a bar: the one sharing most notes with the bar's melody; home at the end, G before it.
  const chords = Array.from({ length: TUNE_BARS }, (_, bar) => {
    if (bar === TUNE_BARS - 1) return CHORDS[0]!;
    if (bar === TUNE_BARS - 2) return CHORDS[2]!;
    const inBar = notes.filter((n) => n.bar === bar);
    let best = CHORDS[0]!;
    let bestScore = -1;
    for (const c of CHORDS) {
      const score = inBar.reduce((s, n) => s + (c.tones.includes(pc(n.note)) ? n.length * (n.beat === 0 ? 2 : 1) : 0), 0);
      if (score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
    return best;
  });
  return { notes, chords };
}

// ---- Judging ----

export type StepResult = 'sure' | 'wobble' | 'stumble' | 'splash';

/** Seconds either side of the beat: within `sure` is a sure step; within `early`/`late`, a wobble. */
export const STEP_WINDOWS = { sure: 0.16, early: 0.45, late: 0.6 };
/** How far before the early window a right note still counts as "too early" rather than not played. */
export const TOO_EARLY = 1;

export interface Heard {
  midi: number;
  /** Page-clock seconds, already corrected for the device's delay. */
  time: number;
}

/**
 * Judge one of the child's notes, due at `due`, from the notes heard around it. The right note
 * in the window is a step, sure or wobbling by its timing; a wrong key first makes it a stumble;
 * no right note at all is a splash. `octaves`: any octave of the note will do (the microphone).
 */
export function judgeStep(midi: number, due: number, heard: readonly Heard[], octaves = false): { result: StepResult; offset: number | null } {
  const inWindow = heard.filter((h) => h.time >= due - STEP_WINDOWS.early && h.time <= due + STEP_WINDOWS.late).sort((a, b) => a.time - b.time);
  const right = (h: Heard) => h.midi === midi || (octaves && (h.midi - midi) % 12 === 0);
  const hit = inWindow.find(right);
  if (!hit) {
    // Played, but well before its beat: still a splash, but say how early, so the child hears why.
    const early = heard.filter((h) => right(h) && h.time < due - STEP_WINDOWS.early && h.time >= due - STEP_WINDOWS.early - TOO_EARLY);
    const last = early[early.length - 1];
    return { result: 'splash', offset: last ? last.time - due : null };
  }
  const offset = hit.time - due;
  if (inWindow.some((h) => h.time < hit.time && !right(h))) return { result: 'stumble', offset };
  return { result: Math.abs(offset) <= STEP_WINDOWS.sure ? 'sure' : 'wobble', offset };
}

const STEP_VALUE: Record<StepResult, number> = { sure: 1, wobble: 0.7, stumble: 0.5, splash: 0 };

export interface JourneyScore {
  steps: number;
  counts: Record<StepResult, number>;
  /** 0 to 1: sure steps count fully, wobbles 0.7, stumbles 0.5, splashes nothing. */
  score: number;
  stars: 1 | 2 | 3;
  /** Typical timing of the steps taken, in seconds: negative is early. */
  typicalOffset: number | null;
}

/** `hook`: a grappling hook, so a splash counts as a stumble. */
export function scoreJourney(results: ReadonlyArray<{ result: StepResult; offset: number | null }>, hook = false): JourneyScore {
  const counts: Record<StepResult, number> = { sure: 0, wobble: 0, stumble: 0, splash: 0 };
  for (const r of results) counts[r.result]++;
  const steps = results.length;
  const value = (r: StepResult) => (hook && r === 'splash' ? STEP_VALUE.stumble : STEP_VALUE[r]);
  const score = steps ? results.reduce((s, r) => s + value(r.result), 0) / steps : 0;
  const offsets = results.map((r) => r.offset).filter((o): o is number => o !== null).sort((a, b) => a - b);
  const typicalOffset = offsets.length ? offsets[Math.floor(offsets.length / 2)]! : null;
  return { steps, counts, score, stars: score >= 0.9 ? 3 : score >= 0.7 ? 2 : 1, typicalOffset };
}

// ---- Progress ----

export interface JourneyProgress {
  stage: Stage;
  /** Crotchet beats a minute. */
  tempo: number;
  /** Best stars at the current stage. */
  best: number;
}

export const START_TEMPO = 60;
export const TOP_TEMPO = 100;
export const journeyKey = (routeId: RouteId, hand: Hand): string => `${routeId}-${hand}`;

export function journeyProgress(player: Player, routeId: RouteId, hand: Hand): JourneyProgress {
  return player.journeys[journeyKey(routeId, hand)] ?? { stage: 1, tempo: START_TEMPO, best: 0 };
}

/**
 * Record a journey. Three stars moves on to the next stage, at the starting tempo (at the last
 * stage, the tempo goes up instead); two or more stars nudges the tempo up. Returns what changed.
 */
export function recordJourney(player: Player, routeId: RouteId, hand: Hand, score: JourneyScore): { stageUp: boolean; tempoUp: boolean } {
  const p = { ...journeyProgress(player, routeId, hand) };
  let stageUp = false;
  let tempoUp = false;
  if (score.stars === 3 && p.stage < 4) {
    p.stage = (p.stage + 1) as Stage;
    p.tempo = START_TEMPO;
    p.best = 0;
    stageUp = true;
  } else {
    if (score.stars >= 2 && p.tempo < TOP_TEMPO) {
      p.tempo = Math.min(TOP_TEMPO, p.tempo + 6);
      tempoUp = true;
    }
    p.best = Math.max(p.best, score.stars);
  }
  player.journeys[journeyKey(routeId, hand)] = p;
  return { stageUp, tempoUp };
}

/** Gold for a journey: two for a sure step, one for any other step taken. */
export const journeyGold = (score: JourneyScore): number => score.counts.sure * 2 + score.counts.wobble + score.counts.stumble;

/**
 * Things found along the way: three stars finds an ingot and, one time in two, a blueprint scrap;
 * two stars, an ingot one time in two. The metal is what raiders carry on the matching road.
 */
export function journeyFinds(
  score: JourneyScore,
  routeId: RouteId,
  stage: Stage,
  random: Random,
  charms: { scraps: number; prospect: number } = { scraps: 0, prospect: 0 },
): { metals: Partial<Record<MetalId, number>>; scraps: number } {
  const metals: Partial<Record<MetalId, number>> = {};
  let scraps = 0;
  const roads = routeId === 'fields' ? 'landmarks' : routeId === 'valley' ? 'middle' : 'grand';
  if (score.stars === 3 || (score.stars === 2 && random() < 0.5)) {
    const id = raiderMetal({ roads, wave: stage * 2 - 1 }, random, false, charms.prospect);
    metals[id] = 1;
  }
  if (score.stars === 3 && random() < 0.5 + charms.scraps) scraps = 1;
  return { metals, scraps };
}

/** Read saved progress back, keeping what is valid. */
export function parseJourneys(data: unknown): Player['journeys'] {
  const out: Player['journeys'] = {};
  if (!data || typeof data !== 'object') return out;
  for (const r of ROUTES)
    for (const hand of ['right', 'left'] as const) {
      const v = (data as Record<string, Partial<JourneyProgress>>)[journeyKey(r.id, hand)];
      if (!v || typeof v !== 'object') continue;
      const stage = [1, 2, 3, 4].includes(v.stage as number) ? (v.stage as Stage) : 1;
      const tempo = typeof v.tempo === 'number' ? Math.max(START_TEMPO, Math.min(TOP_TEMPO, Math.round(v.tempo))) : START_TEMPO;
      out[journeyKey(r.id, hand)] = { stage, tempo, best: typeof v.best === 'number' ? Math.max(0, Math.min(3, v.best)) : 0 };
    }
  return out;
}
