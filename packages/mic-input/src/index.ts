/**
 * @pianomg/mic-input: hears an acoustic piano through the microphone and reports the notes played,
 * each with a confidence score, in the same shape as `@pianomg/midi-input` notes.
 */
export { MicInput, MicAccessError, type MicInputOptions, type MicEvents, type MicRecording } from './mic.js';
export { PitchListener, type ListenerOptions, type MicNote } from './listener.js';
export { measureEcho, gainsPerBin, ECHO_BANDS, type EchoProfile, type EchoMeasurement, type MeasureEchoOptions } from './echo.js';
export { fitRoom, fitEcho, listenTo, type MicCalibration } from './calibrate.js';
export { detectNotes, salience, peakNear, peakFrequency, midiToFrequency, type DetectOptions, type DetectedNote } from './notes.js';
export { magnitudeSpectrum } from './fft.js';
export { renderNotes, type TestNote, type RenderOptions } from './test-signal.js';
