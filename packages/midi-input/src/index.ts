/**
 * @pianomg/midi-input: notes from a digital piano (Web MIDI over USB or Bluetooth),
 * the computer keyboard or a drawn keyboard, as one stream of note events.
 */
export * from './types.js';
export { NoteSource, now } from './emitter.js';
export { parseMidiMessage, type ParsedMessage } from './parse.js';
export { MidiInput, MidiAccessError, ComputerKeyboard, ScreenKeyboard, KEY_LAYOUT } from './sources.js';
export { estimateLatency } from './latency.js';
