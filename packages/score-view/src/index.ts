/**
 * @pianomg/score-view: real sheet music with a cursor that follows playback,
 * colour by hand, finger numbers, note names, loop shading and wrong-note marks.
 */
export {
  ScoreView,
  ScoreViewError,
  DEFAULT_SCORE_COLORS,
  toMusicXml,
  type ScoreViewOptions,
  type ScoreViewColors,
  type PositionSource,
  type PlayedMark,
  type LoopLayoutOptions,
  type NoteMark,
} from './view.js';
export { layoutMusicXml, loopLayout, type LayoutBar, type XmlTools } from './layout-xml.js';
export { placeOnStaff, type SpelledPitch, type ClefLike } from './played-mark.js';
export { buildCursorMap, stepIndexAt, type CursorStep } from './cursor-map.js';
