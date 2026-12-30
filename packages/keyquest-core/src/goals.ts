/**
 * What success is in each game, in a child's words, worked out from the real rules (so the words can't
 * drift from them): said before a game starts, and kept up while it's played.
 */
import type { Shape } from '@pianomg/drill-engine';
import { PRACTICE_STRIKES, blueprint, qualityFor, strikesFor, type BlueprintId, type MetalId } from './forge.js';
import { slipsAllowed } from './smithing.js';
import { DASH_LENGTH, STAR_TIMES } from './dash.js';
import { BREW_LENGTH } from './alchemy.js';

const notesIn = (s: Shape): number => (s.kind === 'single' ? 1 : s.kind === 'pattern' ? s.steps.length + 1 : 'length' in s ? (s.length ?? 2) : 2);

/** Notes in a forging of this item (hot, not master), on average, rounded down: the shapes' mean, times the strikes. */
export function forgeNotes(id: BlueprintId, metal: MetalId): number {
  const b = blueprint(id);
  let total = 0;
  let weight = 0;
  for (const ws of b.shapes) {
    const wt = ws.weight ?? 1;
    total += notesIn(ws.shape) * wt;
    weight += wt;
  }
  return Math.max(1, Math.floor((total / weight) * strikesFor({ blueprint: id, metal })));
}

/** Wrong keys (cracks or dents) a forging of this item in this metal can have and still be Fine. */
export function fineCracks(id: BlueprintId, metal: MetalId): number {
  const n = forgeNotes(id, metal);
  let k = 0;
  const fineOrBetter = (cracks: number) => ['fine', 'flawless'].includes(qualityFor((n - cracks) / n, metal));
  while (k < n && fineOrBetter(k + 1)) k++;
  return k;
}

const wrongKeys = (n: number, armour: boolean): string => (n === 0 ? 'no wrong keys' : `no more than ${n} ${armour ? (n === 1 ? 'dent' : 'dents') : n === 1 ? 'crack' : 'cracks'}`);

/** Before forging: what Fine (which opens the next item) and Flawless (the master forge) take. */
export function forgeGoal(id: BlueprintId, metal: MetalId): string {
  const armour = blueprint(id).kind === 'armour';
  const fine = fineCracks(id, metal);
  return (
    `To open the next item, forge it Fine or better: ${wrongKeys(fine, armour)}. ` +
    (fine > 0 ? 'No wrong keys at all makes it Flawless and opens the master forge. ' : 'That makes it Flawless too, which opens the master forge. ') +
    'Running out of heat doesn’t count against it.'
  );
}

/**
 * While forging, after a wrong key: a word only when it crosses the line for Fine (once), so the child
 * knows where they stand without a running tally to worry about.
 */
export function forgeCrackLine(cracks: number, id: BlueprintId, metal: MetalId): string {
  const fine = fineCracks(id, metal);
  if (cracks !== fine + 1) return '';
  return 'That one takes it below Fine this time, so it won’t open the next item. Finish it anyway: you can reforge it later.';
}

/** Practice, after a slip: a word only when it's one too many for this practice to pass (once). */
export function practiceSlipLine(slips: number, id: BlueprintId, metal: MetalId): string {
  const notes = Math.floor((forgeNotes(id, metal) * PRACTICE_STRIKES) / strikesFor({ blueprint: id, metal }));
  if (slips !== slipsAllowed(blueprint(id).kind, notes) + 1) return '';
  return 'That slip means this practice won’t pass. Finish it calmly, then have another go.';
}

/** Defend the Village, before a wave. */
export function siegeGoal(walls: number): string {
  return `To beat the wave: stop the raiders before ${walls} of them reach the tower. Each one that gets through breaks a stretch of wall (■).`;
}

const stars = (n: number) => '★'.repeat(n);

/** Key Dash, before a dash: how fast each star needs, as an average per note, wrong keys adding a second. */
export function dashGoal(): string {
  const [two, three, four, five] = STAR_TIMES;
  return `${DASH_LENGTH} notes. ${stars(1)} for finishing, ${stars(2)} under ${two} seconds a note on average, ${stars(3)} under ${three}. Bonus stars under ${four} and ${five}. A wrong key adds a second.`;
}

/** Key Dash, while dashing: the pace so far, and the stars it would earn. */
export function dashPace(banked: number, done: number): string {
  if (done === 0) return '';
  const per = banked / done;
  let n = 1;
  for (const t of STAR_TIMES) if (per <= t + 1e-9) n++;
  return `${per.toFixed(1)} s a note: ${stars(Math.min(3, n))}${n > 3 ? ` +${n - 3} bonus` : ''}`;
}

/** A journey (a quest crossing, later), before it starts: what each star takes, and what three stars or two do. */
export function journeyGoal(stage: number, lastStage = 4): string {
  const then = stage < lastStage ? 'Three stars takes you to the next stage; two speeds the music up a little.' : 'Two stars or more speeds the music up.';
  return `${stars(3)} for nearly every gold note right on the beat (a sure step); ${stars(2)} for most of them. A note a bit early or late still counts for most of a step. ${then}`;
}

/** The Alchemy Lab, before brewing: how many right first time makes each strength. */
export function brewGoal(): string {
  const strong = Math.ceil(BREW_LENGTH * 0.95 - 1e-9);
  const good = Math.ceil(BREW_LENGTH * 0.75 - 1e-9);
  return `${BREW_LENGTH} notes, no clock. All ${strong} right first time brews it Strong; ${good} or more, Good; fewer, Weak. A rare ingredient makes it a strength stronger.`;
}
