/**
 * @pianomg/score-view: real sheet music with a cursor that follows playback,
 * colour by hand, finger numbers, note names and loop shading.
 */
export {
  ScoreView,
  ScoreViewError,
  DEFAULT_SCORE_COLORS,
  toMusicXml,
  type ScoreViewOptions,
  type ScoreViewColors,
  type PositionSource,
} from './view.js';
export { buildCursorMap, stepIndexAt, type CursorStep } from './cursor-map.js';
