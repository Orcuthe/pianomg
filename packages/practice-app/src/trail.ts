import type { Hand, Section } from '@pianomg/score-model';
import type { HandPart, Likeness, Phrase, ProblemKind } from '@pianomg/piece-diagnosis';
import type { HandChoice, Session } from './library.js';
import type { CopyProgress, Step } from './next-step.js';
import { startLevels, type ShowMeResult, type Started } from './show-me.js';

/**
 * The Traditional trail: a teacher's way through a piece, phrase by phrase.
 *
 * - Preview: hear the whole piece once (the piece page shows its map).
 * - Rhythm and chunks: Copy me on each chunk (about four bars). A chunk like an earlier one is learnt by spotting
 *   the difference: Copy me only on the bars that differ. A chunk that repeats an earlier one is skipped.
 * - Hands together: Learn the notes on the whole phrase (about eight bars), then each tricky spot on its own, in
 *   time and slowly.
 * - Up to speed: Play in time on the phrase, 60% up to full speed (+10% to 80%, then +5%). When a run goes badly,
 *   what went wrong decides the drop-back: wrong notes back to the notes on those bars, a hold-up at a barline to
 *   that join, anything else a little slower.
 * - The join onto the phrase before, clean twice at full speed.
 * - Then, for the whole piece: Shape it (a checklist), then the whole piece at full speed with the band.
 *   (Perform, with no help, is stood down until marking can allow for a pupil's own steady speed.)
 *
 * Show me (when the pupil had started it) moves each phrase on: secured chunks skip the learning, nearly-there
 * ones skip the copying.
 */

export interface TrailInput {
  sections: readonly Section[];
  phrases: readonly Phrase[];
  /** Chunks like an earlier one, by section index. */
  likenesses: ReadonlyMap<number, Likeness>;
  /** What each hand has to play in some bars, for learning hands separately (see `handPart`). */
  part?: (hand: Hand, from: number, to: number) => HandPart;
  /** Copy me's progress for each hand on its own. */
  handCopy?: Partial<Record<Hand, CopyProgress>>;
  /** Bars with a rhythm worth tapping before the notes. */
  rhythmic?: ReadonlySet<number>;
  /** Tap the rhythm: best scores, by `rhythmKey`. */
  rhythm?: Readonly<Record<string, number>>;
  /** Tricky spots (0-based bars, inclusive), each with the bar a loop should start on so it never cuts a held note. */
  tricky: ReadonlyArray<{ from: number; to: number; start: number }>;
  sessions: readonly Session[];
  hands: HandChoice;
  listened: readonly number[];
  copy?: CopyProgress;
  copyStart?: number;
  started?: Started;
  showMe?: ShowMeResult;
  /** Shape it's checklist has been ticked. */
  shaped?: boolean;
  /** Printed bar numbers, for words. */
  barNumber: (index: number) => string;
}

/** Where a phrase stands on the trail, for the piece page. */
export type PhraseStage = 'copy' | 'right' | 'left' | 'rhythm' | 'notes' | 'tricky' | 'inTime' | 'join' | 'done';

export const GOOD = 90;

/** The key Tap the rhythm's best score is kept under in the plan. */
export const rhythmKey = (hands: HandChoice, from: number, to: number): string => `${hands}:${from}-${to}`;
const OK = 70;
const SLOWEST = 0.6;

const round = (speed: number) => Math.round(speed * 100) / 100;

/** A run's average score on some bars, if it played all of them. */
function scoreOn(run: Session, from: number, to: number): number | null {
  const bars = run.bars.filter((b) => b.measureIndex >= from && b.measureIndex <= to);
  if (bars.length < to - from + 1) return null;
  return bars.reduce((s, b) => s + b.score, 0) / bars.length;
}

interface RunOn {
  index: number;
  run: Session;
  score: number;
}

/** Runs (with these hands, in this mode) that covered these bars, oldest first, with their score on them. */
function runsOn(sessions: readonly Session[], hands: HandChoice, mode: Session['mode'], from: number, to: number, filter: (r: Session) => boolean = () => true): RunOn[] {
  const out: RunOn[] = [];
  sessions.forEach((run, index) => {
    if (run.hands !== hands || run.mode !== mode || !filter(run)) return;
    const score = scoreOn(run, from, to);
    if (score !== null) out.push({ index, run, score });
  });
  return out;
}

const barsWords = (from: number, to: number, n: (i: number) => string) => (from === to ? `bar ${n(from)}` : `bars ${n(from)}–${n(to)}`);
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** The next step on the trail. */
export function trailStep(input: TrailInput): Step {
  return walk(input).step;
}

/** Each phrase's stage on the trail, for the piece page. */
export function trailStages(input: TrailInput): PhraseStage[] {
  return walk(input).stages;
}

function walk(input: TrailInput): { step: Step; stages: PhraseStage[] } {
  const { sections, phrases, sessions, hands, copy } = input;
  const n = input.barNumber;
  const stages: PhraseStage[] = phrases.map(() => 'done');
  let step: Step | null = null;
  const take = (s: Step, phrase: number, stage: PhraseStage) => {
    stages[phrase] = stage;
    if (!step) step = s;
  };

  const levels = startLevels(input.showMe);
  if ((input.started === 'bit' || input.started === 'most') && !levels) {
    return { step: { activity: 'showme', bars: null, speed: 0.8, why: 'So I know where to start: just play what you can' }, stages: phrases.map(() => 'copy') };
  }
  const level = (i: number) => levels?.get(sections[i]?.repeatOf ?? i) ?? 'beginning';
  const learn = (p: Phrase) => p.sections.filter((i) => sections[i]?.repeatOf === undefined);

  // Preview: hear it once, unless Show me found nothing to learn from the beginning.
  const toLearn = !levels || sections.some((s) => s.repeatOf === undefined && level(s.index) === 'beginning');
  if (toLearn && !input.listened.length && !copy && !sessions.some((r) => r.hands === hands)) {
    return { step: { activity: 'listen', bars: null, speed: 1, why: 'Preview: hear the whole piece once' }, stages: phrases.map(() => 'copy') };
  }

  for (const p of phrases) {
    if (p.repeatOf !== undefined) {
      stages[p.index] = stages[p.repeatOf] ?? 'done';
      continue;
    }
    const mine = learn(p);
    const allSecured = mine.length > 0 && mine.every((i) => level(i) === 'secured');
    const noneFromScratch = mine.every((i) => level(i) !== 'beginning');
    const words = barsWords(p.from, p.to, n);
    const along = runsOn(sessions, hands, 'along', p.from, p.to);
    const lastAlong = along.at(-1);

    // Rhythm and chunks: Copy me each chunk still to learn (the differences only, for one like an earlier chunk),
    // with these hands' Copy me progress.
    const copyStep = (copy: CopyProgress | undefined, hand?: Hand): Step | null => {
      // Bars where the hands copied have nothing to play (a left-hand introduction, say) are skipped.
      const copied: Hand[] = hand ? [hand] : hands === 'both' ? ['right', 'left'] : [hands];
      const silent = (b: number) => !!input.part && copied.every((h) => input.part!(h, b, b) === 'none');
      let copying: Step | null = null;
      for (const i of mine) {
        const sec = sections[i]!;
        if (level(i) !== 'beginning') continue;
        const copied = copy && (copy.finished || copy.to > sec.to);
        if (copied) continue;
        const like = input.likenesses.get(i);
        // On its own, a hand that plays the same as in the earlier chunk has nothing new to copy.
        if (hand && like?.sameHands.includes(hand)) continue;
        let from = like?.differ.length ? Math.min(...like.differ) : sec.from;
        const to = like?.differ.length ? Math.max(...like.differ) : sec.to;
        while (from <= to && silent(from)) from++;
        if (from > to) continue;
        const on = copy && copy.to >= from && copy.from <= to;
        // Music skipped just before this chunk because it repeats something already learnt: say so.
        const skipped = sections.filter((x) => x.repeatOf !== undefined && x.to < sec.from && x.from > (sections.filter((y) => y.repeatOf === undefined && y.to < sec.from).at(-1)?.to ?? -1));
        const known = skipped.length
          ? `${capital(barsWords(skipped[0]!.from, skipped.at(-1)!.to, n))} ${skipped[0]!.repeatOf === 0 ? 'are the opening again' : `repeat ${barsWords(sections[skipped[0]!.repeatOf!]!.from, sections[skipped[0]!.repeatOf!]!.to, n)}`}: you know them already. `
          : '';
        const why =
          known +
          (like
            ? `Like ${barsWords(sections[like.of]!.from, sections[like.of]!.to, n)}${like.sameHands.length === 1 ? ` (the ${like.sameHands[0]} hand is the same)` : ''}: just the new bits`
            : 'Rhythm and chunks: copy it, two bars at a time');
        copying = { activity: 'copy', bars: on ? [copy.from, copy.to] : [from, Math.min(to, from + 1)], speed: on ? copy.speed : (input.copyStart ?? SLOWEST), section: i, why };
        break;
      }
      return copying;
    };

    // Each hand on its own first, where both hands play and a hand has a real part: Copy me, then the notes.
    const separate = !along.length && !noneFromScratch ? separateHands(input, p) : [];
    let alone: Step | null = null;
    for (const h of separate) {
      const word = h === 'right' ? 'Right hand' : 'Left hand';
      const copying = copyStep(input.handCopy?.[h], h);
      if (copying) {
        alone = { ...copying, hands: h, why: `${word} alone: ${copying.why[0]!.toLowerCase()}${copying.why.slice(1)}` };
      } else if (!runsOn(sessions, h, 'wait', p.from, p.to).some((r) => r.score >= GOOD)) {
        alone = { activity: 'wait', bars: [p.from, p.to], speed: 1, hands: h, section: mine[0], why: `${word} alone: every note right in ${words}, at your own pace`, goal: 'Every note right: 90% or more and this step is done.' };
      }
      if (alone) {
        take(alone, p.index, h);
        break;
      }
    }
    if (alone) continue;

    // Copy me with the whole part (hands that were learnt on their own aren't copied again together).
    if (!along.length && !noneFromScratch && !separate.length) {
      const copying = copyStep(copy);
      if (copying) {
        take(copying, p.index, 'copy');
        continue;
      }
    }

    // Tap the rhythm of the phrase (any key, with the click), where it's more than plain crotchets and minims.
    const notes = runsOn(sessions, hands, 'wait', p.from, p.to);
    const rhythmic = input.rhythmic && Array.from({ length: p.to - p.from + 1 }, (_, k) => p.from + k).some((b) => input.rhythmic!.has(b));
    if (!along.length && !noneFromScratch && !notes.length && rhythmic && (input.rhythm?.[rhythmKey(hands, p.from, p.to)] ?? 0) < GOOD) {
      take({ activity: 'rhythm', bars: [p.from, p.to], speed: 0.8, section: mine[0], why: `Tap the rhythm of ${words} on any key, with the click`, goal: '“Great!” once and this step is done.' }, p.index, 'rhythm');
      continue;
    }

    // Hands together: the notes over the whole phrase, at the pupil's own pace.
    if (!along.length && !noneFromScratch && !notes.some((r) => r.score >= GOOD)) {
      take({ activity: 'wait', bars: [p.from, p.to], speed: 1, section: mine[0], why: `${hands === 'both' ? 'Hands together: e' : 'E'}very note right in ${words}, at your own pace`, goal: 'Every note right: 90% or more and this step is done.' }, p.index, 'notes');
      continue;
    }

    // Each tricky spot in the phrase on its own, in time, slowly.
    if (!allSecured) {
      const spot = input.tricky.find((t) => t.from >= p.from && t.to <= p.to && !runsOn(sessions, hands, 'along', t.from, t.to).some((r) => r.score >= GOOD && r.run.speed >= 0.7 - 1e-6));
      if (spot) {
        const tries = runsOn(sessions, hands, 'along', spot.from, spot.to);
        const struggling = tries.length >= 2 && tries.slice(-2).every((r) => r.score < OK);
        const s: Step = struggling
          ? { activity: 'wait', bars: [spot.start, spot.to], speed: 1, section: mine[0], why: `Tricky spot, ${barsWords(spot.from, spot.to, n)}: the notes first`, goal: 'Every note right: 90% or more, then in time again.' }
          : { activity: 'along', bars: [spot.start, spot.to], speed: 0.7, section: mine[0], why: `Tricky spot: ${barsWords(spot.from, spot.to, n)} on its own`, goal: '“Great!” once at 70% and the tricky spot is done.' };
        take(s, p.index, 'tricky');
        continue;
      }
    }

    // Up to speed: the phrase in time, a step faster after each good run.
    const atFull = lastAlong && lastAlong.score >= GOOD && lastAlong.run.speed >= 0.995;
    if (!atFull) {
      take(ladder(input, p, lastAlong, allSecured ? 0.9 : noneFromScratch ? 0.7 : SLOWEST), p.index, 'inTime');
      continue;
    }

    // The join onto the phrase before: its last bar into this one's first, clean twice at full speed.
    const before = phrases[p.index - 1];
    if (before) {
      const joins = runsOn(sessions, hands, 'along', before.to, p.from, (r) => r.speed >= 0.995);
      const clean = joins.slice(-2).filter((r) => r.score >= GOOD).length;
      if (clean < 2) {
        take({ activity: 'along', bars: [before.to, p.from], speed: 1, section: mine[0], why: `Join ${n(before.to)} onto ${n(p.from)}${clean ? ': once more' : ', twice cleanly'}`, goal: 'Twice cleanly in a row (“Great!”), at full speed.' }, p.index, 'join');
        continue;
      }
    }
  }
  if (step) return { step, stages };

  // The whole piece: shape it, then up to speed with the band. Perform is stood down for now (see above).
  if (!input.shaped) return { step: { activity: 'shape', bars: null, speed: 1, why: 'Shape it: loud and soft, accents, as marked' }, stages };
  const whole = sessions
    .map((run, index) => ({ run, index }))
    .filter(({ run }) => run.hands === hands && run.mode === 'along' && !run.perform && !run.loopBars && run.bars.length >= (sections.at(-1)?.to ?? 0) + 1);
  const lastWhole = whole.at(-1);
  if (!lastWhole || lastWhole.run.overall < GOOD || lastWhole.run.speed < 0.995) {
    // A weak phrase in the whole piece is tidied on its own first, unless it already has been since.
    if (lastWhole && lastWhole.run.speed >= 0.995) {
      const weakest = [...phrases].sort((a, b) => (scoreOn(lastWhole.run, a.from, a.to) ?? 100) - (scoreOn(lastWhole.run, b.from, b.to) ?? 100))[0];
      const weakScore = weakest ? scoreOn(lastWhole.run, weakest.from, weakest.to) : null;
      if (weakest && weakScore !== null && weakScore < GOOD) {
        const tidied = runsOn(sessions, hands, 'along', weakest.from, weakest.to).some((r) => r.index > lastWhole.index && r.score >= GOOD);
        if (!tidied) return { step: { activity: 'along', bars: [weakest.from, weakest.to], speed: 0.9, why: `${capital(barsWords(weakest.from, weakest.to, n))} slipped: tidy them, then the whole piece again`, goal: '“Great!” once, then the whole piece again.' }, stages };
      }
    }
    return { step: { activity: 'through', bars: null, speed: 1, band: true, why: 'Up to speed: the whole piece at full speed, with the band', goal: '“Great!” at full speed, and it’s learnt.' }, stages };
  }
  return { step: { activity: 'through', bars: null, speed: 1, band: true, why: 'Learnt! Play it through now and then to keep it fresh' }, stages };
}

/**
 * The hands to learn on their own in a phrase, right first: only when the whole part is both hands, both hands
 * play in it, and a hand has a real part (not just long notes on the beat, which go straight in together).
 */
function separateHands(input: TrailInput, p: Phrase): Hand[] {
  if (input.hands !== 'both' || !input.part) return [];
  const parts = (['right', 'left'] as const).map((h) => [h, input.part!(h, p.from, p.to)] as const);
  if (parts.some(([, part]) => part === 'none')) return [];
  return parts.filter(([, part]) => part === 'real').map(([h]) => h);
}

/** Problems found in a run that touch these bars. */
function problemsIn(run: Session, from: number, to: number): Array<{ kind: ProblemKind; bars: [number, number]; hand?: Hand }> {
  return (run.problems ?? []).filter((p) => p.bars[1] >= from && p.bars[0] <= to);
}

/** The next run of a phrase in time: faster after a good run, the same after an OK one, and after a bad one a drop-back chosen by what went wrong. */
function ladder(input: TrailInput, p: Phrase, last: RunOn | undefined, start: number): Step {
  const n = input.barNumber;
  const bars: [number, number] = [p.from, p.to];
  const section = p.sections[0];
  const words = barsWords(p.from, p.to, n);
  const goal = (at: number) => (at >= 0.995 ? '“Great!” at full speed finishes this phrase.' : `“Great!” moves you up to ${Math.round(round(Math.min(1, at + (at < 0.8 - 1e-6 ? 0.1 : 0.05))) * 100)}%.`);
  if (!last) return { activity: 'along', bars, speed: start, section, why: `Up to speed: ${words} in time`, goal: goal(start) };
  const speed = last.run.speed;
  if (last.score >= GOOD) {
    const next = round(Math.min(1, speed + (speed < 0.8 - 1e-6 ? 0.1 : 0.05)));
    return { activity: 'along', bars, speed: next, section, why: 'Well done: a little faster', goal: goal(next) };
  }
  if (last.score >= OK) return { activity: 'along', bars, speed, section, why: 'Again, at the same speed', goal: goal(speed) };

  // A bad run: drop back by what went wrong, unless that has been worked on since.
  const since = (mode: Session['mode'], from: number, to: number, hands: HandChoice = input.hands) =>
    runsOn(input.sessions, hands, mode, from, to).some((r) => r.index > last.index && r.score >= GOOD);
  for (const problem of problemsIn(last.run, p.from, p.to)) {
    const [from, to] = [Math.max(p.from, problem.bars[0]), Math.min(p.to, problem.bars[1])];
    if (problem.kind === 'notes' && !since('wait', from, to)) {
      return { activity: 'wait', bars: [from, to], speed: 1, section, why: `${capital(barsWords(from, to, n))} had wrong notes: back to the notes`, goal: 'Every note right: 90% or more, then back to playing in time.' };
    }
    // One hand found it harder: that hand's notes on its own, where both hands are being learnt.
    if (problem.kind === 'weakHand' && problem.hand && input.hands === 'both' && !since('wait', from, to, problem.hand)) {
      const word = problem.hand === 'right' ? 'right' : 'left';
      return { activity: 'wait', bars: [from, to], speed: 1, hands: problem.hand, section, why: `The ${word} hand found ${barsWords(from, to, n)} harder: that hand on its own`, goal: 'Every note right: 90% or more, then both hands in time again.' };
    }
    if (problem.kind === 'join' && !since('along', from, to)) {
      return { activity: 'along', bars: [from, to], speed, section, why: `A hold-up going into bar ${n(to)}: join the two bars`, goal: '“Great!” once over the join, then the phrase again.' };
    }
  }
  if (speed > SLOWEST + 1e-6) {
    const slower = round(Math.max(SLOWEST, speed - 0.1));
    return { activity: 'along', bars, speed: slower, section, why: 'A little slower', goal: goal(slower) };
  }
  return { activity: 'wait', bars, speed: 1, section, why: 'Back to the notes, at your own pace' };
}
