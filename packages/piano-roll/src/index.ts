/**
 * @pianomg/piano-roll: falling notes onto a piano keyboard, or just the keyboard strip,
 * drawn on a canvas from a @pianomg/score-model score.
 */
export {
  PianoRoll,
  notesInWindow,
  soundingKeys,
  REPEAT_GAP,
  type PianoRollOptions,
  type RollFrame,
  type RollMode,
  type RollMark,
  type PositionSource,
  type DrawingContext,
} from './roll.js';
export { keyboardLayout, fitRange, isBlackKey, FULL_RANGE, type KeyRect } from './keyboard.js';
export { DEFAULT_COLORS, DARK_COLORS, colorsFromCss, type RollColors } from './colors.js';
