/**
 * @pianomg/mic-input: hears an acoustic piano through the microphone and reports the notes played,
 * each with a confidence score, in the same shape as `@pianomg/midi-input` notes.
 */
export { MicInput, MicAccessError, type MicInputOptions, type MicEvents } from './mic.js';
export { PitchListener, type ListenerOptions, type MicNote } from './listener.js';
export { detectNotes, salience, peakNear, midiToFrequency, type DetectOptions, type DetectedNote } from './notes.js';
export { magnitudeSpectrum } from './fft.js';
export { renderNotes, type TestNote, type RenderOptions } from './test-signal.js';
