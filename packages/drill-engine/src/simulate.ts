import { stepFrom, type DrillNote } from './notes.js';
import type { Random } from './random.js';
import type { DrillSession } from './session.js';
import type { DrillSummary } from './summary.js';

/**
 * A pretend learner, for testing and tuning drills without a piano: how often they are right
 * first time, how quickly they answer, and what their mistakes look like.
 */
export interface PupilModel {
  /** Chance of the right key on each try, 0 to 1. A number, or per note. */
  accuracy: number | ((note: DrillNote) => number);
  /** Typical seconds to find a note. A number, or per note. */
  reaction: number | ((note: DrillNote) => number);
  /** How much reaction times vary, as a share of the typical time. Default 0.3. */
  spread?: number;
  /** Of wrong keys, the share in the wrong octave; the rest are one or two notes out. Default 0.1. */
  octaveSlips?: number;
  /** Seconds the learner takes to try again after a wrong key. Default 0.6. */
  retryPause?: number;
  /** Reported input source. Default "midi". */
  source?: string;
}

export interface SimulateOptions {
  random: Random;
  /** Page-clock time to start at. Default 0. */
  startTime?: number;
  /** Seconds of feedback shown between items. Default 0.8. */
  feedbackPause?: number;
  /** Safety stop for drills with no end. Default 500 items. */
  maxItems?: number;
}

/** Run a whole drill with a pretend learner and return its summary. */
export function simulate(session: DrillSession, pupil: PupilModel, options: SimulateOptions): DrillSummary {
  const { random } = options;
  const pause = options.feedbackPause ?? 0.8;
  const maxItems = options.maxItems ?? 500;
  const source = pupil.source ?? 'midi';
  const value = (v: number | ((n: DrillNote) => number), n: DrillNote) => (typeof v === 'number' ? v : v(n));
  const sampleReaction = (n: DrillNote) => {
    const typical = value(pupil.reaction, n);
    // Roughly normal (sum of uniforms), never below a quarter of the typical time.
    const noise = (random() + random() + random() - 1.5) * 2 * (pupil.spread ?? 0.3);
    return Math.max(typical * 0.25, typical * (1 + noise));
  };
  const wrongKey = (n: DrillNote) => {
    if (random() < (pupil.octaveSlips ?? 0.1)) return n.pitch.midi + (random() < 0.5 ? -12 : 12);
    const steps = (random() < 0.7 ? 1 : 2) * (random() < 0.5 ? -1 : 1);
    return stepFrom(n.pitch, steps).midi;
  };

  let t = options.startTime ?? 0;
  session.start(t);
  let guard = 0;
  while (session.state !== 'finished') {
    if (++guard > maxItems * 50) break;
    if (session.state === 'between') {
      if (session.results.length >= maxItems) break;
      t += pause;
      session.next(t);
      continue;
    }
    const asking = session.asking;
    if (!asking) break;
    const targets = asking.item.shape === 'chord' ? asking.item.notes : [asking.item.notes[asking.noteIndex]!];
    const lead = targets[0]!;
    const reaction = sampleReaction(lead);
    const left = session.timeLeft(t);
    if (left !== null && reaction > left) {
      t += left + 0.01;
      session.tick(t);
      continue;
    }
    t += reaction;
    if (random() < value(pupil.accuracy, lead)) {
      for (const n of targets) session.heard({ midi: n.pitch.midi, time: t, source, type: 'on' });
    } else {
      session.heard({ midi: wrongKey(lead), time: t, source, type: 'on' });
      t += pupil.retryPause ?? 0.6;
    }
  }
  return session.state === 'finished' ? session.summary(t) : session.finish(t);
}

/**
 * Run a whole `TargetSession` with a pretend learner, who reads the live targets nearest the end
 * of their road first. Time moves on in small steps, as frames would.
 */
export function simulateTargets(
  session: import('./targets.js').TargetSession,
  pupil: PupilModel,
  options: SimulateOptions & { step?: number; maxSeconds?: number },
): void {
  const { random } = options;
  const step = options.step ?? 0.05;
  const source = pupil.source ?? 'midi';
  const value = (v: number | ((n: DrillNote) => number), n: DrillNote) => (typeof v === 'number' ? v : v(n));
  const ready = new Map<string, number>();
  let t = options.startTime ?? 0;
  const end = t + (options.maxSeconds ?? 600);
  session.start(t);
  while (!session.finished && t < end) {
    t += step;
    session.tick(t);
    const live = [...session.live].sort((a, b) => a.deadline - b.deadline);
    const next = live[0];
    if (!next) continue;
    const key = `${next.id}:${next.noteShown}`;
    if (!ready.has(key)) {
      const typical = value(pupil.reaction, next.note);
      const noise = (random() + random() + random() - 1.5) * 2 * (pupil.spread ?? 0.3);
      ready.set(key, Math.max(t, next.noteShown) + Math.max(typical * 0.25, typical * (1 + noise)));
    }
    if (t < ready.get(key)!) continue;
    if (random() < value(pupil.accuracy, next.note)) {
      session.heard({ midi: next.note.pitch.midi, time: t, source, type: 'on' });
    } else {
      const steps = (random() < 0.7 ? 1 : 2) * (random() < 0.5 ? -1 : 1);
      session.heard({ midi: stepFrom(next.note.pitch, steps).midi, time: t, source, type: 'on' });
      ready.set(key, t + (pupil.retryPause ?? 0.6));
    }
  }
  if (!session.finished) session.finish(t);
}
