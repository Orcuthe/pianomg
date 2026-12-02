/**
 * A key going down or up. Every input in PianOMG produces these: a digital piano over MIDI,
 * the computer keyboard, taps on the screen and (later) the microphone.
 *
 * The note-on shape is what `@pianomg/performance-matcher` calls a heard note.
 */
export interface NoteEvent {
  type: 'on' | 'off';
  /** MIDI note number. Middle C is 60. */
  midi: number;
  /** How hard the key was struck, 0 to 1. 0 for note-offs. */
  velocity: number;
  /**
   * When it happened, in seconds on the page's clock (`performance.now() / 1000`),
   * already corrected for the input's latency.
   */
  time: number;
  /** Where it came from, such as "midi", "keyboard", "screen" or "mic". */
  source: string;
  /** How sure the input is that this note was played, 0 to 1. Always 1 for MIDI and keys. */
  confidence: number;
  /** The MIDI device it came from, when there is one. */
  deviceId?: string;
}

/** The sustain pedal going down or up. */
export interface PedalEvent {
  down: boolean;
  time: number;
  source: string;
}

/** Notes struck together, grouped so a chord counts as one moment. */
export interface ChordEvent {
  notes: NoteEvent[];
  /** Time of the first note in the chord. */
  time: number;
}

export interface MidiDevice {
  id: string;
  name: string;
  manufacturer: string;
  connected: boolean;
}

export interface InputEvents {
  note: NoteEvent;
  pedal: PedalEvent;
  chord: ChordEvent;
  devicechange: MidiDevice[];
}

export type Listener<T> = (value: T) => void;
