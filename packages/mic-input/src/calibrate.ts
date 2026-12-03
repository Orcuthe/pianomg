/**
 * The microphone check: a few seconds that fit the listener to this room, this phone and this
 * speaker. It hears the room's quiet, then the app's own test sounds, and tries the listener on
 * those recordings with stricter and stricter settings until it hears nothing that isn't the piano.
 */
import { measureEcho, type EchoProfile, type MeasureEchoOptions } from './echo.js';
import { PitchListener, type ListenerOptions, type MicNote } from './listener.js';

/** What the check found. Plain data, safe to save as JSON and pass back to `MicInput.calibrate()`. */
export interface MicCalibration {
  /** Raised from 1 in a noisy room, so the room's noise isn't taken for notes. */
  onsetThreshold: number;
  /** How loud the room's own noise is, 0 to 1. */
  noise: number;
  /** Whether the microphone hears the app's own sound (speakers rather than headphones). */
  hearsApp: boolean;
  /** How to take the app's sound out, when the microphone hears it and it can be taken out. */
  echo: EchoProfile | null;
  /**
   * The microphone hears the app and its sound could not be taken out cleanly: keep the app quieter,
   * or use headphones. (With `hearsApp` true, `echo` null and this false, other sounds got in the way.)
   */
  appTooLoud: boolean;
}

type TuneOptions = Omit<ListenerOptions, 'sampleRate' | 'echo' | 'onsetThreshold'>;

/** Run a listener over a recording, as the microphone would deliver it. */
export function listenTo(mic: Float32Array, sampleRate: number, options: Omit<ListenerOptions, 'sampleRate'> = {}, reference?: Float32Array): MicNote[] {
  const listener = new PitchListener({ ...options, sampleRate });
  const heard: MicNote[] = [];
  for (let i = 0; i < mic.length; i += 512) {
    heard.push(...listener.push(mic.subarray(i, i + 512), i / sampleRate, reference?.subarray(i, i + 512)));
  }
  return heard;
}

const THRESHOLDS = [1, 1.3, 1.7, 2.2, 3];
const STRENGTHS = [1.5, 2, 3, 4.5, 7, 10];

/**
 * How sudden a sound must be in this room. `quiet` is a few seconds of the room with nobody playing.
 * Returns the lowest `onsetThreshold` at which the listener hears nothing, and how noisy it is.
 */
export function fitRoom(quiet: Float32Array, sampleRate: number, options: TuneOptions = {}): { onsetThreshold: number; noise: number } {
  let sq = 0;
  for (const v of quiet) sq += v * v;
  const noise = Math.min(1, Math.sqrt(sq / (quiet.length || 1)) * 4);
  for (const onsetThreshold of THRESHOLDS) {
    if (listenTo(quiet, sampleRate, { ...options, onsetThreshold }).length === 0) return { onsetThreshold, noise };
  }
  return { onsetThreshold: THRESHOLDS.at(-1)!, noise };
}

/**
 * Learn how the app's sound reaches the microphone from a recording of a test pattern (`mic`) and
 * exactly what the app played (`reference`), then find how generously it must be taken out for the
 * listener to hear none of it. `echo` is null when the microphone didn't hear the app (headphones);
 * `appTooLoud` is true when it heard it and it couldn't be taken out cleanly.
 */
export function fitEcho(
  mic: Float32Array,
  reference: Float32Array,
  sampleRate: number,
  options: TuneOptions & { onsetThreshold?: number } & MeasureEchoOptions = {},
): Pick<MicCalibration, 'hearsApp' | 'echo' | 'appTooLoud'> {
  const measured = measureEcho(mic, reference, sampleRate, options);
  const listen = { ...options, maxDelay: undefined };
  if (!measured.heard || !measured.profile) {
    // Not heard, as with headphones, if the listener really hears nothing. If it heard notes that
    // weren't in time with the app, something else made them: unsure, so say the app may be heard.
    const stray = listenTo(mic, sampleRate, listen).length;
    return { hearsApp: stray > 0, echo: null, appTooLoud: false };
  }
  for (const strength of STRENGTHS) {
    const echo = { ...measured.profile, strength };
    if (listenTo(mic, sampleRate, { ...listen, echo }, reference).length === 0) {
      // One step more generous than just enough, for a margin.
      const next = STRENGTHS[STRENGTHS.indexOf(strength) + 1] ?? strength;
      return { hearsApp: true, echo: { ...echo, strength: next }, appTooLoud: false };
    }
  }
  return { hearsApp: true, echo: null, appTooLoud: true };
}
