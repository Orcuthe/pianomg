/**
 * @pianomg/performance-matcher: checks what a learner plays against the score.
 * Play Along (Flow) scoring, which can wait for the pupil, and a bar-by-bar report.
 * Input-agnostic: notes can come from MIDI, the computer keyboard, the screen or a microphone.
 */
export * from './types.js';
export { buildSteps } from './steps.js';
export {
  FlowScorer,
  playerTimeline,
  BEGINNER_WINDOWS,
  HOLD_FROM_BEATS,
  holdVerdict,
  type FlowOptions,
  type TimingWindows,
  type Timeline,
  type PlayerClock,
} from './flow.js';
export { flowReport, type Report, type BarReport } from './report.js';
export { scoreSections, starsFor, STAR_THRESHOLDS, type Stars, type SectionScore, type SectionScoreOptions } from './sections.js';
