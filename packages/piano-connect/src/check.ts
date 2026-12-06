import type { PianoCheck } from '@pianomg/native-midi';
import type { FixAction } from './words.js';

/**
 * What the Bluetooth check found:
 * - `working`: linked, and a key pressed on the piano arrived.
 * - `silent`: linked, but no key arrived.
 * - `stale`: the app says connected, but Android says the link has gone.
 * - `free`: this tablet isn't linked, and the piano is on and advertising, free to connect.
 * - `elsewhere`: this tablet isn't linked and can't hear the piano: off, out of range, or taken.
 * - `otherApp`: another app on this tablet holds the piano.
 * - `blocked`: Bluetooth is off, or a permission is missing.
 * - `none`: no Bluetooth piano chosen on this tablet.
 */
export type Verdict = 'working' | 'silent' | 'stale' | 'free' | 'elsewhere' | 'otherApp' | 'blocked' | 'none';

export interface Diagnosis {
  verdict: Verdict;
  ok: boolean;
  headline: string;
  /** What to do, in order. */
  steps: string[];
  fixes: Array<{ action: FixAction; label: string }>;
}

/** Ask for a key press only when the tablet is linked: otherwise nothing could arrive. */
export const wantsKeyTest = (c: PianoCheck): boolean => c.holding && c.link === 'connected';

const RECONNECT = { action: 'reconnect' as const, label: 'Reconnect' };
const OTHER_TABLETS =
  'A Bluetooth piano talks to one tablet or phone at a time. On the other tablets, close KeyQuest and PianOMG (swipe them away) or switch Bluetooth off.';

/**
 * The check's facts, and whether a key press arrived (`null` when not asked), in plain words.
 * The facts that decide it, in order: the piano chosen, Bluetooth usable, the link itself, what
 * the app believes, and whether the piano was heard advertising.
 */
export function diagnose(c: PianoCheck, keyHeard: boolean | null): Diagnosis {
  const name = c.piano?.name ?? 'the piano';
  if (!c.piano) {
    return { verdict: 'none', ok: false, headline: 'No Bluetooth piano has been chosen on this tablet yet.', steps: ['Tap “Find my piano”.'], fixes: [{ action: 'find', label: 'Find my piano' }] };
  }
  if (!c.bluetoothOn) {
    return { verdict: 'blocked', ok: false, headline: 'Bluetooth is switched off on this tablet.', steps: ['Switch Bluetooth on, then run the check again.'], fixes: [{ action: 'enableBluetooth', label: 'Switch Bluetooth on' }] };
  }
  if (c.released && !c.holding) {
    return {
      verdict: 'free',
      ok: false,
      headline: `This tablet let go of ${name} for another tablet, so it isn’t connected here.`,
      steps: [c.advertising === false ? `${name} isn’t free right now: another tablet seems to have it. Tap “Let go of the piano” there first.` : 'Tap Connect to use it on this tablet.'],
      fixes: [{ action: 'reconnect', label: 'Connect' }],
    };
  }
  if (c.link === 'connected' && c.holding) {
    if (keyHeard) {
      return { verdict: 'working', ok: true, headline: `Working: this tablet is connected to ${name} and heard your key.`, steps: [], fixes: [] };
    }
    const sending = c.bytes > 0 && c.lastMessageSecondsAgo >= 0 && c.lastMessageSecondsAgo < 10;
    return {
      verdict: 'silent',
      ok: false,
      headline: sending
        ? `Connected to ${name}, and it is sending, but no key press arrived.`
        : `Connected to ${name}, but nothing has arrived from it.`,
      steps: [
        'Check the key was pressed while the check was listening.',
        'Check the piano’s Bluetooth MIDI is on (some pianos have separate Bluetooth audio and Bluetooth MIDI).',
        OTHER_TABLETS,
        'Tap Reconnect, then run the check again.',
      ],
      fixes: [RECONNECT],
    };
  }
  if (c.holding || c.state === 'connected') {
    return {
      verdict: 'stale',
      ok: false,
      headline: `This tablet says it’s connected to ${name}, but Android says the link has gone.`,
      steps: [
        c.advertising
          ? `${name} is switched on and free right now, so Reconnect should work.`
          : `Most likely another tablet or phone has taken ${name}, or it was switched off. ${OTHER_TABLETS}`,
        'Tap Reconnect.',
      ],
      fixes: [RECONNECT],
    };
  }
  if (c.blocker === 'permission' || c.blocker === 'locationOff') {
    return {
      verdict: 'blocked',
      ok: false,
      headline: c.blocker === 'permission' ? 'The app isn’t allowed to look for Bluetooth devices.' : 'Location is off, which this version of Android needs to look for Bluetooth devices.',
      steps: ['Use the button below, then run the check again.'],
      fixes: c.blocker === 'permission' ? [{ action: 'appSettings', label: 'Open app settings' }] : [{ action: 'locationSettings', label: 'Open Location settings' }],
    };
  }
  if (c.link === 'connected' && c.listed) {
    return {
      verdict: 'otherApp',
      ok: false,
      headline: `Another app on this tablet has ${name}.`,
      steps: ['Tap Reconnect to share it with this app.'],
      fixes: [RECONNECT],
    };
  }
  if (c.advertising) {
    return {
      verdict: 'free',
      ok: false,
      headline: `${name} is switched on and free, but this tablet isn’t connected to it.`,
      steps: ['Tap Reconnect.'],
      fixes: [RECONNECT],
    };
  }
  const steps = [
    `Check ${name} is switched on and near this tablet.`,
    `If it is, another tablet or phone almost certainly has it: a connected piano stops announcing itself. ${OTHER_TABLETS}`,
  ];
  if (c.pairedInSettings) steps.push(`${name} is also paired in this tablet’s Bluetooth settings, which often stops it connecting: open them, tap the gear next to it, and choose Forget.`);
  steps.push('Then tap Reconnect.');
  return {
    verdict: 'elsewhere',
    ok: false,
    headline: `This tablet can’t hear ${name}.`,
    steps,
    fixes: c.pairedInSettings ? [RECONNECT, { action: 'bluetoothSettings', label: 'Open Bluetooth settings' }] : [RECONNECT],
  };
}

/** The facts as short lines, for the panel and to copy and send. */
export function checkLines(c: PianoCheck, keyHeard: boolean | null): string[] {
  const ago = (s: number) => (s < 0 ? 'never' : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`);
  const lines = [
    `Tablet: ${c.tablet} (${c.maker} ${c.model}, Android ${c.android}), in ${c.app}`,
    `Piano: ${c.piano ? `${c.piano.name} (…${c.piano.address.slice(-5)})` : 'none chosen'}`,
    `The app says: ${c.state}${c.problem ? ` (${c.problem})` : ''}${c.released ? ', let go for another tablet' : ''}${c.inBackground ? ', in the background' : ''}`,
    `Android says the link is: ${c.link}`,
    `This app holds the piano: ${c.holding ? 'yes' : 'no'}${c.holding ? `, ${c.ports} port${c.ports === 1 ? '' : 's'} open, for ${c.connectedSeconds} s` : ''}`,
    `From the piano since connecting: ${c.notes} note${c.notes === 1 ? '' : 's'}, ${c.bytes} bytes; last ${ago(c.lastMessageSecondsAgo)}`,
  ];
  if (c.advertising !== undefined) lines.push(`Heard the piano announcing itself (free to connect): ${c.advertising ? `yes, signal ${c.signal ?? '?'} dBm` : 'no'}`);
  if (c.listenFailed !== undefined) lines.push(`Listening for the piano failed (Android code ${c.listenFailed})`);
  if (keyHeard !== null) lines.push(`Key press test: ${keyHeard ? 'heard' : 'nothing arrived'}`);
  if (c.pairedInSettings) lines.push('Also paired in Android’s Bluetooth settings');
  if (c.otherBluetoothMidi) lines.push(`Other Bluetooth MIDI devices on this tablet: ${c.otherBluetoothMidi}`);
  return lines;
}

/** The whole result as text, to copy and send. */
export function checkReport(c: PianoCheck, keyHeard: boolean | null, when = new Date()): string {
  const d = diagnose(c, keyHeard);
  return [`Bluetooth check, ${when.toLocaleString('en-GB')}`, d.headline, '', ...checkLines(c, keyHeard), ...(d.steps.length ? ['', 'What to do:', ...d.steps.map((s, i) => `${i + 1}. ${s}`)] : [])].join('\n');
}
