import type { Section } from '@pianomg/score-model';
import { runSections, type HandChoice, type PracticeMode, type Session } from './library.js';
import { SHOW_ME_SPEED, startLevels, type ShowMeResult, type Started } from './show-me.js';

/**
 * How a pupil learns a piece. Traditional follows the teacher's method: hear the whole piece once,
 * then a section at a time copy, learn the notes, then play in time up to full speed. Casual is lighter: play
 * along a section at a time, getting faster as it goes well.
 */
export type LearningStyle = 'traditional' | 'casual';

export const STYLE_NAMES: Record<LearningStyle, { name: string; about: string }> = {
  traditional: { name: 'Traditional', about: 'Step by step, like your lessons: hear it once, then copy, learn the notes, and play in time.' },
  casual: { name: 'Casual', about: 'Play along a section at a time, getting faster as it goes well.' },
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

/** The speed to play in time at next, from how the last run went; null once it went well at full speed. */
function nextSpeed(last: { score: number; speed: number } | undefined, start: number, good: number, ok: number): number | 'slower' | null {
  if (!last) return start;
  if (last.score >= good) return last.speed >= 0.995 ? null : round(Math.min(1, last.speed + 0.1));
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
        if (!notesLearnt) return { activity: 'wait', bars, speed: 1, section: sec.index, why: 'Get every note right, at your own pace' };
        return { activity: 'along', bars, speed: SLOWEST, section: sec.index, why: 'Now in time, slowly' };
      }
      const speed = nextSpeed(last, SLOWEST, GOOD, 70);
      if (speed === null) continue;
      if (speed === 'slower') {
        if (last!.speed > SLOWEST + 0.001) return { activity: 'along', bars, speed: round(Math.max(SLOWEST, last!.speed - 0.1)), section: sec.index, why: 'A little slower' };
        return { activity: 'wait', bars, speed: 1, section: sec.index, why: 'Back to the notes, at your own pace' };
      }
      return { activity: 'along', bars, speed, section: sec.index, why: speed > last!.speed ? 'Well done: a little faster' : 'Again, at the same speed' };
    }
    // Casual
    const speed = nextSpeed(last, CASUAL_START, 80, 60);
    if (speed === null) continue;
    if (speed === 'slower') {
      const before = along.at(-2);
      if (before && before.score < 60) return { activity: 'copy', bars, speed: input.copyStart ?? SLOWEST, section: sec.index, why: 'Tricky bit: let me show you' };
      return { activity: 'along', bars, speed: round(Math.max(0.5, last!.speed - 0.1)), section: sec.index, why: 'A little slower' };
    }
    return { activity: 'along', bars, speed, section: sec.index, why: !last ? 'Play along with the music' : speed > last.speed ? 'Well done: a little faster' : 'Again, at the same speed' };
  }
  return playThrough(1, 'Every section done: now the whole piece');
}

/** Show me what you can do: the whole piece at 80%, to see where to start. */
export function showMe(): Step {
  return { activity: 'showme', bars: null, speed: SHOW_ME_SPEED, why: 'So I know where to start: just play what you can' };
}

/** Play it through: the whole piece, marked, at full speed. */
export function playThrough(speed = 1, why = 'The whole piece, marked'): Step {
  return { activity: 'through', bars: null, speed, why };
}
