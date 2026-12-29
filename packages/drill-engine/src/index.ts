/**
 * @pianomg/drill-engine: a configurable note-reading drill engine.
 * Picks what to ask from a note set, judges what is played, records speed, accuracy and
 * confusions per note, and favours weak notes next time. No drawing or sound of its own,
 * and no game: games give its drills a theme.
 */
export {
  MIDDLE_C,
  NOTE_SETS,
  NoteNameError,
  distance,
  drillNote,
  inKey,
  keyAlter,
  majorKeyName,
  poolInKey,
  vexKeySpec,
  type KeyFifths,
  nameOfPlayed,
  spellPlayed,
  naturalsBetween,
  notes,
  parseNote,
  staffPosition,
  stepFrom,
  type Clef,
  type Distance,
  type DrillNote,
  type NoteSetName,
} from './notes.js';
export { ItemGenerator, type DrillItem, type GeneratorOptions, type Selection, type Shape, type WeightedShape } from './generator.js';
export {
  DEFAULT_JUDGE,
  DrillSession,
  type DrillEvents,
  type DrillSettings,
  type DrillState,
  type EndCondition,
  type IgnoreReason,
  type ItemOutcome,
  type ItemResult,
  type JudgeSettings,
  type NoteOutcome,
  type OctaveRule,
  type PlayedNote,
  type Timing,
  type WrongKey,
} from './session.js';
export { StatsBook, type NoteAttempt, type NoteStat, type Readiness, type StatsOptions } from './stats.js';
export { summarise, type Confusion, type DrillSummary } from './summary.js';
export { DECK_FORMAT, DeckError, parseDeck, serialiseDeck, type LessonDeck } from './deck.js';
export { DRILL_STYLES, type DrillStyleName } from './presets.js';
export { simulate, simulateTargets, type PupilModel, type SimulateOptions } from './simulate.js';
export { DEFAULT_TRAVEL, TargetSession, type Side, type Target, type TargetEvents, type TargetSettings } from './targets.js';
export { median, percentile, seededRandom, weightedPick, type Random } from './random.js';
