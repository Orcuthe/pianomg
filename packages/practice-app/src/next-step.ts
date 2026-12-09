import type { Section } from '@pianomg/score-model';
import { runSections, type HandChoice, type PracticeMode, type Session } from './library.js';
import { SHOW_ME_SPEED, startLevels, type ShowMeResult, type Started } from './show-me.js';

/**
 * How a pupil learns a piece. Traditional follows the teacher's method: hear the whole piece once,
 * then a section at a time copy, learn the notes, then play in time up to full speed. Casual is modelled on
 * Yousician: the whole piece in Play in time, getting faster as it goes well, with a tricky section (or Copy me
 * on it) suggested for the pupil to choose. Casual uses only what Traditional has.
 */
export type LearningStyle = 'traditional' | 'casual';

export const STYLE_NAMES: Record<LearningStyle, { name: string; about: string }> = {
  traditional: { name: 'Traditional', about: 'Step by step, like your lessons: hear it once, then copy, learn the notes, and play in time.' },
  casual: { name: 'Casual', about: 'Play the whole piece in time with the music, getting faster as it goes well.' },
};

/** What Carry on (or Play it through) does: an activity, on some bars, at a speed. */
export interface Step {
  /**
   * `through` is Play it through: the whole piece in Play in time, marked. `showme` is Show me what you can do.
   * `perform` is the whole piece with no help (nothing marked or said while playing). `shape` is Shape it's
   * checklist, on the piece page.
   */
  activity: PracticeMode | 'through' | 'showme' | 'perform' | 'shape' | 'rhythm';
  /** The hands for this step, when it isn't the whole part being learnt: one hand on its own, say. */
  hands?: HandChoice;
  /** Play with the backing band, if it's off (just for this step). */
  band?: boolean;
  /** The bars (0-based, inclusive) it works on; null for the whole piece. */
  bars: [number, number] | null;
  speed: number;
  /** The section it works on, if any. */
  section?: number;
  /** Why this step, in a few words, for the piece page. */
  why: string;
  /** What passes it, for the goal line, when it differs from the activity's usual goal. */
  goal?: string;
  /** Casual: something the pupil may choose instead (a tricky section, or Copy me on it), never chosen for them. */
  offer?: Step;
}

/** Where Copy me has got to, for these hands. */
export interface CopyProgress {
  /** The bars it is on now. */
  from: number;
  to: number;
  speed: number;
  finished: boolean;
}

export interface NextStepInput {
  style: LearningStyle;
  sections: readonly Section[];
  /** The pupil's runs on the piece, oldest first (all hands; only `hands` are used). */
  sessions: readonly Session[];
  hands: HandChoice;
  /** Sections (by index) listened to all the way through. */
  listened: readonly number[];
  /** Where Copy me has got to, or undefined if it hasn't been started. */
  copy?: CopyProgress;
  /** The speed Copy me starts at. */
  copyStart?: number;
  /** Traditional: whether the pupil had started learning it, when asked. */
  started?: Started;
  /** Traditional: what Show me found, once it has been played. */
  showMe?: ShowMeResult;
}

/** A section counts as played well at this score or more. */
export const GOOD = 90;
const SLOWEST = 0.6;
const CASUAL_START = 0.75;

const round = (speed: number) => Math.round(speed * 100) / 100;

/** Each run's score on one section, oldest first, for one mode and hands. Only runs that covered the whole section count. */
function sectionRuns(sessions: readonly Session[], sections: readonly Section[], index: number, hands: HandChoice, mode: Session['mode']) {
  const out: Array<{ score: number; speed: number }> = [];
  for (const run of sessions) {
    if (run.hands !== hands || run.mode !== mode) continue;
    const r = runSections(run, sections).find((x) => x.section.index === index);
    if (r) out.push({ score: r.score, speed: run.speed });
  }
  return out;
}

/**
 * The speed to play in time at next, from how the last run went; null once it went well at full speed. Faster by
 * `step` after a good run (by `jump`, if given, after a very good one: 90 or more), the same after an ok one.
 */
function nextSpeed(last: { score: number; speed: number } | undefined, start: number, good: number, ok: number, step = 0.1, jump = step): number | 'slower' | null {
  if (!last) return start;
  if (last.score >= good) return last.speed >= 0.995 ? null : round(Math.min(1, last.speed + (last.score >= 90 ? jump : step)));
  if (last.score >= ok) return last.speed;
  return 'slower';
}

/**
 * What Carry on does next. Works through the sections in order; a section is done once its latest
 * run in Play in time went well at full speed. Once all are done, Play it through: a weak section
 * in that run is worked on again, because its latest run is no longer good.
 */
export function nextStep(input: NextStepInput): Step {
  const { style, sections, sessions, hands, listened, copy } = input;
  const all: Section[] = sections.length ? [...sections] : [];
  // Started already: Show me what you can do comes first, and sets where each section starts.
  const levels = style === 'traditional' ? startLevels(input.showMe) : null;
  if (style === 'traditional' && (input.started === 'bit' || input.started === 'most') && !levels) return showMe();
  const level = (index: number) => levels?.get(index) ?? 'beginning';
  // Traditional starts by hearing the whole piece once, all the way through; then straight on to Copy me.
  // After Show me, only if some section is still to learn from the beginning.
  const toLearn = all.filter((s) => s.repeatOf === undefined).some((s) => level(s.index) === 'beginning') || !all.length;
  if (style === 'traditional' && toLearn && !listened.length && !copy && !sessions.some((run) => run.hands === hands)) {
    return { activity: 'listen', bars: null, speed: 1, why: 'Hear the whole piece first, once through' };
  }
  if (style === 'casual') return casualStep(input, all);
  // A repeat of an earlier section is the same music: it is learnt with that one.
  for (const sec of all.filter((s) => s.repeatOf === undefined)) {
    const bars: [number, number] = [sec.from, sec.to];
    const along = sectionRuns(sessions, all, sec.index, hands, 'along');
    const last = along.at(-1);
    if (style === 'traditional') {
      // Show me found it secured, or nearly: straight on to playing it in time.
      if (!along.length && level(sec.index) === 'secured') return { activity: 'along', bars, speed: 0.9, section: sec.index, why: 'You can play this: now up to full speed' };
      if (!along.length && level(sec.index) === 'together') return { activity: 'along', bars, speed: 0.7, section: sec.index, why: 'You know the notes: now in time' };
      // Copied once Copy me has gone past the section's last bar (a window across the join into the next section counts as past).
      const copied = copy && (copy.finished || copy.to > sec.to);
      if (!copied && !along.length) {
        const on = copy && copy.to >= sec.from && copy.from <= sec.to;
        return { activity: 'copy', bars: on ? [copy.from, copy.to] : [sec.from, Math.min(sec.to, sec.from + 1)], speed: on ? copy.speed : (input.copyStart ?? SLOWEST), section: sec.index, why: 'Copy it, two bars at a time' };
      }
      const wait = sectionRuns(sessions, all, sec.index, hands, 'wait');
      const notesLearnt = wait.some((w) => w.score >= GOOD);
      if (!along.length) {
        if (!notesLearnt) return { activity: 'wait', bars, speed: SLOWEST, section: sec.index, why: 'Get the notes right, at your own pace' };
        return { activity: 'along', bars, speed: SLOWEST, section: sec.index, why: 'Now in time, slowly' };
      }
      const speed = nextSpeed(last, SLOWEST, GOOD, 70);
      if (speed === null) continue;
      if (speed === 'slower') {
        if (last!.speed > SLOWEST + 0.001) return { activity: 'along', bars, speed: round(Math.max(SLOWEST, last!.speed - 0.1)), section: sec.index, why: 'A little slower' };
        return { activity: 'wait', bars, speed: SLOWEST, section: sec.index, why: 'Back to the notes, at your own pace' };
      }
      return { activity: 'along', bars, speed, section: sec.index, why: speed > last!.speed ? 'Well done: a little faster' : 'Again, at the same speed' };
    }
  }
  return playThrough(1, 'Every section done: now the whole piece');
}

/** Casual goes faster at this score or more, stays at 60 or more, and slows down below. */
const CASUAL_GOOD = 80;
const CASUAL_OK = 60;
const CASUAL_SLOWEST = 0.5;
/** Casual's speed steps, closer to Yousician's: 5% at a time, 10% after a very good run. Traditional keeps 10%. */
export const CASUAL_STEP = 0.05;

/**
 * Casual, as Yousician does it: the whole piece in Play in time from 75%, faster after a good run, slower after a
 * poor one, until it goes well at full speed (the run that earns full stars). Each run is marked section by section,
 * and the weakest section, if it went badly, is offered on its own: after two poor runs in a row, Copy me on it
 * instead. The pupil chooses; Carry on stays with the whole piece.
 */
function casualStep(input: NextStepInput, sections: readonly Section[]): Step {
  const { sessions, hands } = input;
  const mine = sessions.filter((run) => run.hands === hands && run.mode === 'along' && !run.perform);
  const whole = mine.filter((run) => run.loopBars === null);
  const last = whole.at(-1);
  if (!last) return { ...playThrough(CASUAL_START, 'The whole piece, in time with the music'), band: true };
  const speed = nextSpeed({ score: last.overall, speed: last.speed }, CASUAL_START, CASUAL_GOOD, CASUAL_OK, CASUAL_STEP, 0.1);
  const before = whole.at(-2);
  const offer = casualOffer(input, sections, last, speed === 'slower' && !!before && before.overall < CASUAL_OK);
  const step =
    speed === null
      ? playThrough(1, 'Well played! Go again for three stars in every section')
      : speed === 'slower'
        ? playThrough(round(Math.max(CASUAL_SLOWEST, last.speed - CASUAL_STEP)), 'A little slower')
        : playThrough(speed, speed >= 0.995 && last.speed < 0.995 ? 'Full speed: play for stars' : speed > last.speed ? 'Well done: a little faster' : 'Again, at the same speed');
  // With the band, as Yousician plays a song with its backing (unless the pupil has chosen the backing).
  return { ...step, band: true, ...(offer ? { offer } : {}) };
}

/**
 * The section of the last whole run that went worst, to offer on its own, if it scored under 80 and hasn't been
 * practised well on its own since. After two poor runs in a row, Copy me on it ("let me show you") instead.
 */
function casualOffer(input: NextStepInput, sections: readonly Section[], last: Session, struggling: boolean): Step | undefined {
  const marked = runSections(last, sections).filter((r) => r.section.repeatOf === undefined);
  const since = input.sessions.filter((run) => run.at > last.at && run.hands === input.hands && run.mode === 'along' && run.loopBars !== null);
  const practised = (sec: Section) => since.some((run) => runSections(run, sections).some((r) => r.section.index === sec.index && r.score >= CASUAL_GOOD));
  const weakest = marked.filter((r) => r.score < CASUAL_GOOD && !practised(r.section)).sort((a, b) => a.score - b.score)[0];
  if (!weakest) return undefined;
  const sec = weakest.section;
  const one = sec.firstNumber === sec.lastNumber;
  const bars = one ? `Bar ${sec.firstNumber}` : `Bars ${sec.firstNumber}–${sec.lastNumber}`;
  if (struggling) return { activity: 'copy', bars: [sec.from, Math.min(sec.to, sec.from + 1)], speed: input.copyStart ?? SLOWEST, section: sec.index, why: `${bars} ${one ? 'is' : 'are'} tricky: want me to show you?` };
  return { activity: 'along', bars: [sec.from, sec.to], speed: last.speed, section: sec.index, why: `${bars} ${one ? 'was' : 'were'} tricky: practise ${one ? 'just that' : 'just those'}?` };
}

/** Show me what you can do: the whole piece at 80%, to see where to start. */
export function showMe(): Step {
  return { activity: 'showme', bars: null, speed: SHOW_ME_SPEED, why: 'So I know where to start: just play what you can' };
}

/** Play it through: the whole piece, marked, at full speed. */
export function playThrough(speed = 1, why = 'The whole piece, marked'): Step {
  return { activity: 'through', bars: null, speed, why };
}
