/**
 * @pianomg/performance-matcher: checks what a learner plays against the score.
 * Wait mode, play-along (Flow) scoring and a bar-by-bar report.
 * Input-agnostic: notes can come from MIDI, the computer keyboard, the screen or a microphone.
 */
export * from './types.js';
export { buildSteps } from './steps.js';
export { WaitMode, type WaitModeOptions, type WaitBarResult, type WaitEvents, type WaitVerdict } from './wait.js';
export {
  FlowScorer,
  playerTimeline,
  BEGINNER_WINDOWS,
  type FlowOptions,
  type TimingWindows,
  type Timeline,
  type PlayerClock,
} from './flow.js';
export { flowReport, waitReport, type Report, type BarReport } from './report.js';
export { scoreSections, starsFor, STAR_THRESHOLDS, type Stars, type SectionScore, type SectionScoreOptions } from './sections.js';
