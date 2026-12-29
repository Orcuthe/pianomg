/** Which hand plays a note. */
export type Hand = 'right' | 'left';

/** The letter name of a note, without sharps or flats. */
export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

/** A spelled pitch, so F#4 and Gb4 stay different even though they sound the same. */
export interface Pitch {
  step: Step;
  /** Semitones added to the step: -1 flat, 1 sharp, 0 natural (2 and -2 for double sharps and flats). */
  alter: number;
  /** Scientific octave: middle C is C4. */
  octave: number;
  /** MIDI note number, 0 to 127. Middle C is 60. */
  midi: number;
  /** Readable name such as "C4", "F#4" or "Bb3". */
  name: string;
}

export type Articulation =
  | 'staccato'
  | 'staccatissimo'
  | 'spiccato'
  | 'accent'
  | 'strong-accent'
  | 'tenuto'
  | 'detached-legato'
  | 'fermata';

/**
 * One note to play. Times are in beats, where one beat is a quarter note,
 * counted from the start of the piece. Convert to seconds with the tempo map.
 */
export interface NoteEvent {
  /** Stable id, unique within the score, in time order: "n0", "n1", ... */
  id: string;
  pitch: Pitch;
  /** Start, in quarter-note beats from the start of the piece. */
  start: number;
  /** Length in quarter-note beats. Tied notes are already joined into one. */
  duration: number;
  /** 0-based index into `Score.measures`. */
  measureIndex: number;
  /** The bar number as printed in the score (may be "0" for a pickup, or "12a"). */
  measureNumber: string;
  /** Start, in quarter-note beats from the start of its bar. */
  beatInMeasure: number;
  hand: Hand;
  /** Staff number inside its part, starting at 1. Piano: 1 = treble, 2 = bass. */
  staff: number;
  /** The clef it's written in, where the score says (MusicXML): a stave can change clef part-way. */
  clef?: 'treble' | 'bass';
  voice: string;
  /** Id of the part (instrument) the note belongs to. */
  partId: string;
  /** Suggested finger numbers from the score, 1 = thumb to 5 = little finger. */
  fingering: number[];
  articulations: Articulation[];
  /** Slur marks starting, continuing or stopping on this note. */
  slurs: Array<'start' | 'stop' | 'continue'>;
  /** True for grace notes, which take no time in the beat count (duration is 0). */
  grace: boolean;
  /** Loudness from 0 to 1, from the score's dynamics or the MIDI velocity. */
  velocity: number;
  /**
   * An unpitched note: a percussion-style note, or an x-notehead such as a finger click or a knock. It is played by
   * tapping any key in time, and sounds as a tap, not a piano note. `pitch` is where it is drawn on the stave.
   */
  tap?: boolean;
}

export interface TimeSignature {
  beats: number;
  beatType: number;
}

export interface Measure {
  index: number;
  number: string;
  /** Start, in quarter-note beats from the start of the piece. */
  start: number;
  /** Actual length in quarter-note beats, as written (a pickup bar is shorter). */
  duration: number;
  timeSignature: TimeSignature;
  /** Key signature as a count of sharps (positive) or flats (negative). */
  keyFifths: number;
  /** True when the score marks this bar as not counted, as with a pickup bar. */
  implicit: boolean;
  /** A rehearsal mark printed at this bar, such as "A" or "Verse", if any. */
  mark?: string;
  /** True when a double bar line or repeat sign closes this bar, or the music jumps after it: a natural end of a section. */
  sectionEnd?: boolean;
  /**
   * When repeats or jumps (D.C., D.S.) make the played order differ from the printed one: the printed bar this is
   * (0-based index into `Score.writtenMeasures`) and which time it is played (1 the first time, 2 the second...).
   */
  written?: number;
  pass?: number;
}

export interface TempoMark {
  /** Where the tempo takes effect, in quarter-note beats. */
  start: number;
  /** Quarter notes per minute. */
  bpm: number;
}

export interface DynamicMark {
  start: number;
  measureIndex: number;
  /** The mark as printed, such as "p", "mf" or "ff". */
  mark: string;
  partId: string;
}

export type IssueCode =
  | 'measure-too-short'
  | 'measure-too-long'
  | 'no-notes'
  /** No longer reported: repeats are now played. Kept so older code that checks for it still compiles. */
  | 'unsupported-repeat';

export interface ValidationIssue {
  severity: 'error' | 'warning' | 'info';
  code: IssueCode;
  message: string;
  measureIndex?: number;
  measureNumber?: string;
  partId?: string;
  staff?: number;
  voice?: string;
  /** Expected length in quarter-note beats, for bar-length issues. */
  expected?: number;
  /** Actual length in quarter-note beats, for bar-length issues. */
  actual?: number;
}

export interface Part {
  id: string;
  name: string;
  staves: number;
}

export interface Score {
  title?: string;
  composer?: string;
  source: 'musicxml' | 'midi';
  parts: Part[];
  /**
   * Bars in the order they are played: a repeated section appears again, and each copy has its own notes.
   * See `writtenMeasures` for the bars as printed.
   */
  measures: Measure[];
  /** The bars as printed, when repeats or jumps make the played order differ (otherwise the same as `measures`). */
  writtenMeasures?: Measure[];
  /** All notes, sorted by start time and then by pitch, low to high. */
  notes: NoteEvent[];
  /**
   * Tempo changes, sorted by start. Always has at least one entry. Pauses (fermatas) are in it: the music slows
   * while a held note sounds (see `holds`), so playing, the place marker and the judging all keep with it.
   */
  tempos: TempoMark[];
  /** Notes held under a pause (fermata): the stretches of beats [start, end) played slower. */
  holds?: Array<{ start: number; end: number }>;
  dynamics: DynamicMark[];
  /** Problems found while reading, such as bars whose beats don't add up. */
  issues: ValidationIssue[];
  /** Length of the piece in quarter-note beats. */
  duration: number;
  /** Words written over or under the music ("Joyfully", "rit."), by printed bar (0-based, as written). */
  words?: Array<{ writtenMeasure: number; text: string }>;
  /** Hairpins: getting louder or softer, by printed bar (0-based, as written). */
  hairpins?: Array<{ writtenMeasure: number; type: 'crescendo' | 'diminuendo' }>;
  /** A note about the piece that came with the score (MusicXML's "program-note"), for the pupil. */
  programNote?: string;
}
