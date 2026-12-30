import type { Random } from '@pianomg/drill-engine';
import { journeyNotes, makeTune, scoreJourney, type Hand, type JourneyProgress, type JourneyScore, type RouteId, type StepResult, type Tune } from './journey.js';
import type { Player } from './players.js';

/**
 * The Mine Rails: sight-reading. A mine cart rides a track written in music. The music is made up
 * fresh every time, scrolls at a steady speed and never waits: every note is the pupil's, and the
 * point is to keep going. A slip jolts the cart, but it rolls on, and the next note counts as much
 * as any. Further down, the lantern shows less of the track ahead, so the pupil learns to read on.
 *
 * Three seams, each one of the journeys' sets of notes, worked with either hand; each seam and hand
 * has its own stage and tempo. Pays gold, and ore and gems: what the Forge needs for unique weapons.
 */

export type MineStage = 1 | 2 | 3 | 4;
export const MINE_LAST_STAGE: MineStage = 4;

export const MINE_STAGES: Record<MineStage, string> = {
  1: 'The top gallery: steady crotchets, two bars lit ahead',
  2: 'Down the shaft: mixed rhythms, two bars lit ahead',
  3: 'The dark tunnels: one bar lit ahead',
  4: 'The deep seam: half a bar lit ahead',
};

/** How far the lantern reaches ahead of the cart, in crotchet beats: the music beyond it is dark. */
export const LANTERN_BEATS: Record<MineStage, number> = { 1: 8, 2: 8, 3: 4, 4: 2 };

export interface Seam {
  id: RouteId;
  name: string;
  about: string;
}

/** The seams use the journeys' three sets of notes, from fewest to most. */
export const SEAMS: readonly Seam[] = [
  { id: 'fields', name: 'The copper seam', about: 'The landmark notes and their neighbours' },
  { id: 'valley', name: 'The silver seam', about: 'The notes around middle C' },
  { id: 'hills', name: 'The gold seam', about: 'The whole stave' },
];
export const seam = (id: RouteId): Seam => SEAMS.find((s) => s.id === id)!;

/**
 * A fresh track: a made-up tune on the hand's stave, every note the pupil's. The first stage keeps
 * to steady crotchets; later stages mix the rhythms.
 */
export function makeTrack(seamId: RouteId, hand: Hand, stage: MineStage, random: Random): Tune {
  const tune = makeTune(journeyNotes(seamId, hand), stage === 1 ? 1 : 4, random);
  for (const n of tune.notes) n.child = true;
  return tune;
}

/**
 * Getting back on the rails: after each slip (a wrong key first, or a note missed), was the very
 * next note played right? A slip on the last note has nothing after it, so isn't counted.
 */
export function recoveries(results: readonly StepResult[]): { slips: number; recovered: number } {
  let slips = 0;
  let recovered = 0;
  for (let i = 0; i < results.length - 1; i++) {
    const r = results[i]!;
    if (r !== 'stumble' && r !== 'splash') continue;
    slips++;
    const next = results[i + 1]!;
    if (next === 'sure' || next === 'wobble') recovered++;
  }
  return { slips, recovered };
}

// ---- Progress ----

export const MINE_START_TEMPO = 60;
export const MINE_TOP_TEMPO = 100;
export const mineKey = (seamId: RouteId, hand: Hand): string => `${seamId}-${hand}`;

export function mineProgress(player: Player, seamId: RouteId, hand: Hand): JourneyProgress {
  return player.mines?.[mineKey(seamId, hand)] ?? { stage: 1, tempo: MINE_START_TEMPO, best: 0 };
}

/**
 * Record a run. Three stars goes a stage deeper, back at the starting tempo (at the deepest stage,
 * the tempo goes up instead); two or more stars nudges the tempo up.
 */
export function recordMine(player: Player, seamId: RouteId, hand: Hand, score: JourneyScore): { stageUp: boolean; tempoUp: boolean } {
  const p = { ...mineProgress(player, seamId, hand) };
  let stageUp = false;
  let tempoUp = false;
  if (score.stars === 3 && p.stage < MINE_LAST_STAGE) {
    p.stage = (p.stage + 1) as MineStage;
    p.tempo = MINE_START_TEMPO;
    p.best = 0;
    stageUp = true;
  } else {
    if (score.stars >= 2 && p.tempo < MINE_TOP_TEMPO) {
      p.tempo = Math.min(MINE_TOP_TEMPO, p.tempo + 6);
      tempoUp = true;
    }
    p.best = Math.max(p.best, score.stars);
  }
  player.mines = { ...(player.mines ?? {}), [mineKey(seamId, hand)]: p };
  return { stageUp, tempoUp };
}

/** Gold for a run: two for a note right on time, one for any other note played. */
export const mineGold = (score: JourneyScore): number => score.counts.sure * 2 + score.counts.wobble + score.counts.stumble;

/**
 * What the cart brings up: a lump of ore for every six notes played right (at least one for two
 * stars or more), and for three stars a gem, two in the deeper tunnels.
 */
export function mineFinds(score: JourneyScore, stage: MineStage): { ore: number; gems: number } {
  const right = score.counts.sure + score.counts.wobble;
  const ore = Math.max(score.stars >= 2 ? 1 : 0, Math.floor(right / 6));
  const gems = score.stars === 3 ? (stage >= 3 ? 2 : 1) : 0;
  return { ore, gems };
}

/** Add a run's finds to the pupil's store. */
export function addFinds(player: Player, finds: { ore: number; gems: number }): void {
  if (finds.ore) player.ore = (player.ore ?? 0) + finds.ore;
  if (finds.gems) player.gems = (player.gems ?? 0) + finds.gems;
}

/** The score, for a run: the journeys' (a sure step 1, a wobble 0.7, a stumble 0.5, a miss 0). */
export const scoreRun = (results: ReadonlyArray<{ result: StepResult; offset: number | null }>): JourneyScore => scoreJourney(results);

/** Read saved progress back, keeping what is valid. */
export function parseMines(data: unknown): Record<string, JourneyProgress> {
  const out: Record<string, JourneyProgress> = {};
  if (!data || typeof data !== 'object') return out;
  for (const s of SEAMS)
    for (const hand of ['right', 'left'] as const) {
      const v = (data as Record<string, Partial<JourneyProgress>>)[mineKey(s.id, hand)];
      if (!v || typeof v !== 'object') continue;
      const stage = [1, 2, 3, 4].includes(v.stage as number) ? (v.stage as MineStage) : 1;
      const tempo = typeof v.tempo === 'number' ? Math.max(MINE_START_TEMPO, Math.min(MINE_TOP_TEMPO, Math.round(v.tempo))) : MINE_START_TEMPO;
      out[mineKey(s.id, hand)] = { stage, tempo, best: typeof v.best === 'number' ? Math.max(0, Math.min(3, v.best)) : 0 };
    }
  return out;
}

/** What success is, before a run starts. */
export function mineGoal(stage: MineStage): string {
  const then = stage < MINE_LAST_STAGE ? 'Three stars takes you deeper; two speeds the cart up a little.' : 'Two stars or more speeds the cart up.';
  return `The cart never stops, so keep going: a slip costs one note, not the run. ★★★ for nearly every note right and in time; ★★ for most of them. ${then}`;
}
