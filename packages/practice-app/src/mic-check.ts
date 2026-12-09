import { estimateLatency } from '@pianomg/midi-input';
import { fitEcho, fitRoom, type MicCalibration } from '@pianomg/mic-input';
import type { ScheduledBacking } from '@pianomg/accompaniment';
import { audio, type SynthNote } from './audio.js';
import type { MicCheck } from './library.js';
import type { HeardNote, ListeningSwitch } from './listening.js';

/**
 * The microphone check, like the calibration in other piano apps but explained as it goes:
 *
 * 1. Quiet: three seconds of the room, to learn how noisy it is.
 * 2. The app's sounds: a short burst of everything the app plays (drums, bass, chords, piano and
 *    clicks). From it the app learns whether the microphone hears its speaker at all (not with
 *    headphones), how late and how loud, so it can take its own sound out of what it hears.
 * 3. The piano: middle C on each of eight clicks, to check notes are heard and measure the delay.
 */

export type CheckStep = 'quiet' | 'app' | 'piano' | 'done';

export interface CheckProgress {
  step: CheckStep;
  /** One friendly sentence for the learner. */
  text: string;
}

const BEAT = 0.5;
const PATTERN_SECONDS = 6.5;
const CLICKS = 8;
const CLICK_BEAT = 60 / 80;

/** A few seconds of everything the app can play: what step 2 plays, starting at `start` on the audio clock. */
export function testPattern(start: number): { band: ScheduledBacking[]; piano: SynthNote[]; clicks: number[] } {
  const band: ScheduledBacking[] = [];
  const piano: SynthNote[] = [];
  const clicks: number[] = [];
  const roots = [48, 53, 55, 48, 50, 43];
  for (let beat = 0; beat < 12; beat++) {
    const t = start + beat * BEAT;
    const bar = Math.floor(beat / 2);
    // Drums: kick and snare in turn, hi-hats on every half beat.
    band.push({ sound: beat % 2 === 0 ? 'kick' : 'snare', part: 'drums', midi: [], velocity: 0.8, time: t, duration: 0.2 });
    band.push({ sound: 'hat', part: 'drums', midi: [], velocity: 0.6, time: t + BEAT / 2, duration: 0.05 });
    const root = roots[bar % roots.length]!;
    if (beat % 2 === 0) {
      band.push({ sound: 'bass', part: 'bass', midi: [root - 12], velocity: 0.8, time: t, duration: BEAT * 1.8 });
      band.push({ sound: 'chord', part: 'chords', midi: [root, root + 4, root + 7], velocity: 0.6, time: t + BEAT / 2, duration: BEAT * 1.4 });
    }
    // The piano, low to high, so every part of the range is heard.
    piano.push({ midi: 45 + ((beat * 7) % 40), velocity: 0.7, time: t + BEAT / 4, duration: BEAT });
  }
  for (let i = 0; i < 3; i++) clicks.push(start + 12 * BEAT + i * 0.2);
  return { band, piano, clicks };
}

/** What the check found, in a sentence or two each, for the learner. */
export function describeCheck(check: Pick<MicCheck, 'noise' | 'onsetThreshold' | 'hearsApp' | 'echo' | 'appTooLoud' | 'heard' | 'asked'>, latency: number | null, canHearApp = true): string[] {
  const lines: string[] = [];
  lines.push(
    check.onsetThreshold <= 1
      ? 'Your room is nice and quiet.'
      : 'Your room is a little noisy, so the app now waits for clearer notes. A quieter room helps it hear soft playing.',
  );
  if (!canHearApp) lines.push('This device can’t compare the app’s own sound with the microphone, so headphones are best with the backing band.');
  else if (!check.hearsApp) lines.push('The microphone can’t hear the app, as with headphones, so the whole band and “Hear my part” can play while it listens.');
  else if (check.appTooLoud) lines.push('The app’s own sound is too loud for the microphone to hear past. Turn the volume down or use headphones, then check again.');
  else if (check.echo) lines.push(`The microphone hears the app’s speaker ${Math.round(check.echo.delay * 1000)} ms later. The app now leaves its own sounds out, drums included.`);
  else lines.push('Other sounds got in the way while the app played its test, so it still holds some of its own sound back. Try again when it’s quiet.');
  if (check.asked > 0) {
    const share = check.heard / check.asked;
    lines.push(
      share >= 0.75
        ? `It heard ${check.heard} of your ${check.asked} Cs.`
        : `It heard only ${check.heard} of your ${check.asked} Cs. Move the phone nearer the piano or play a little louder, then check again.`,
    );
  }
  if (latency !== null) lines.push(`Your microphone is ${Math.round(latency * 1000)} ms behind, and the app allows for it.`);
  return lines;
}

/** Run the check. `progress` is told what to say at each step. Resolves with the findings, or an error sentence. */
export async function runMicCheck(
  listening: ListeningSwitch,
  progress: (p: CheckProgress) => void,
): Promise<{ check: MicCheck; latency: number | null; lines: string[] } | { error: string }> {
  const mic = await listening.micForCheck();
  if (!mic) return { error: 'The microphone could not be started. Choose Microphone under Input to see why.' };
  const ctx = audio.ensure();
  // Start from the defaults, so the old findings don't colour the new ones.
  mic.calibrate(null);
  const savedLatency = listening.latency.mic;
  mic.latency = 0;
  try {
    // 1. The room.
    progress({ step: 'quiet', text: 'Step 1 of 3: please keep quiet for three seconds while the app listens to your room…' });
    await wait(400);
    const quiet = await mic.record(3);
    const room = fitRoom(quiet.mic, quiet.sampleRate);

    // 2. The app's own sounds.
    progress({ step: 'app', text: 'Step 2 of 3: the app plays a few seconds of its own sounds. Keep quiet and leave the volume where you practise with it…' });
    const start = ctx.currentTime + 0.4;
    const pattern = testPattern(start);
    const recording = mic.record(PATTERN_SECONDS + 1);
    for (const b of pattern.band) audio.band.play(b);
    for (const n of pattern.piano) audio.instrument.playNote(n);
    for (const t of pattern.clicks) audio.click.click(t, true);
    const heardApp = await recording;
    const app: Pick<MicCalibration, 'hearsApp' | 'echo' | 'appTooLoud'> = mic.canHearApp
      ? fitEcho(heardApp.mic, heardApp.reference, heardApp.sampleRate, { onsetThreshold: room.onsetThreshold })
      : { hearsApp: true, echo: null, appTooLoud: false };
    const calibration: MicCalibration = { ...room, ...app };
    mic.calibrate(calibration);

    // 3. The piano: middle C on each click.
    progress({ step: 'piano', text: 'Step 3 of 3: play middle C on each of the eight clicks.' });
    const { taps, heard } = await clickTest(listening, 60);
    // The delay only counts when the Cs were heard, or it may be measuring something else.
    const latency = heard >= CLICKS / 2 ? estimateLatency(taps.clicks, taps.times) : null;
    const check: MicCheck = { ...calibration, at: Date.now(), micLabel: mic.label, heard, asked: CLICKS };
    if (latency !== null) listening.latency.mic = Math.max(0, latency);
    await listening.useCalibration(check);
    const lines = describeCheck(check, latency === null ? null : Math.max(0, latency), mic.canHearApp);
    progress({ step: 'done', text: 'Done.' });
    return { check, latency: latency === null ? null : Math.max(0, latency), lines };
  } catch (error) {
    listening.latency.mic = savedLatency;
    await listening.useCalibration(listening.calibration);
    return { error: `The check stopped: ${(error as Error)?.message ?? error}` };
  } finally {
    mic.latency = listening.latency.mic;
  }
}

/**
 * Eight clicks; the learner plays a note on each. Returns the click and note times for
 * `estimateLatency`, and how many clicks got the `expected` note (when given).
 */
export async function clickTest(listening: ListeningSwitch, expected?: number): Promise<{ taps: { clicks: number[]; times: number[] }; heard: number }> {
  const ctx = audio.ensure();
  const first = ctx.currentTime + 1;
  // Each click as heard: the sound delay (as lined up, else as the device reports) is the speaker's, not the
  // piano's, so it isn't counted in the piano's (or microphone's) own delay.
  const pageOffset = performance.now() / 1000 - ctx.currentTime + audio.soundDelay;
  const clicks: number[] = [];
  for (let i = 0; i < CLICKS; i++) {
    audio.click.click(first + i * CLICK_BEAT, i % 4 === 0);
    clicks.push(first + i * CLICK_BEAT + pageOffset);
  }
  if (expected !== undefined) listening.expect([expected]);
  const notes: HeardNote[] = [];
  const off = listening.onNote((n) => n.type === 'on' && notes.push(n));
  await wait((1 + CLICKS * CLICK_BEAT + 0.8) * 1000);
  off();
  if (expected !== undefined) listening.expect([]);
  // A click counts as heard if the right note came within 0.35 s after it.
  const heard = expected === undefined ? 0 : clicks.filter((c) => notes.some((n) => n.midi === expected && n.time > c - 0.1 && n.time < c + 0.35)).length;
  return { taps: { clicks, times: notes.map((n) => n.time) }, heard };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
