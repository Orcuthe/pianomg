import type { BluetoothProblem, BluetoothStatus, MidiCapabilities, NativeMidiDevice } from '@pianomg/native-midi';

/**
 * The words both apps use for the input, so PianOMG and KeyQuest say the same thing the same way.
 * `none` is PianOMG only: there the app plays and you play along without being marked. KeyQuest's
 * games need something to listen to, so it doesn't offer it.
 */
export type InputKind = 'none' | 'screen' | 'midi' | 'mic';

export const INPUT_HEADING = 'Input';

export const INPUT_LABELS: Record<InputKind, string> = {
  none: 'None',
  screen: 'Screen keys',
  midi: 'Digital piano (MIDI)',
  mic: 'Microphone',
};

export const INPUT_ABOUT: Record<InputKind, string> = {
  none: 'Nothing is marked: the app plays and you play along on your own piano.',
  screen: 'Tap the keyboard on screen, or use the letter keys: A S D F G H J K play C to C.',
  midi: 'A digital piano, connected by USB cable or Bluetooth. The most reliable choice.',
  mic: 'An ordinary piano, heard through the tablet’s microphone. Play one note at a time.',
};

/** A fix the person can do with one tap. */
export type FixAction = 'allow' | 'appSettings' | 'enableBluetooth' | 'locationSettings' | 'bluetoothSettings' | 'reconnect' | 'find';

export interface Advice {
  text: string;
  fixes: Array<{ action: FixAction; label: string }>;
}

/** What's wrong with Bluetooth, in plain words, and the buttons that put it right. */
export function bluetoothAdvice(problem: BluetoothProblem, status?: Partial<BluetoothStatus>, caps?: Partial<MidiCapabilities>): Advice {
  switch (problem) {
    case 'unsupported':
      return {
        text:
          caps?.bluetoothLe === false
            ? 'This tablet has no Bluetooth Low Energy, which Bluetooth pianos need. A USB cable will work, or the microphone.'
            : 'This tablet doesn’t support Bluetooth pianos (Android’s Bluetooth MIDI service is missing). A USB cable will work, or the microphone.',
        fixes: [],
      };
    case 'permission':
      return {
        text:
          caps?.permission === 'location'
            ? 'To search for the piano, this version of Android needs the app to have Location permission. The app never uses your location.'
            : 'To search for the piano, the app needs permission to find “Nearby devices”.',
        fixes: [
          { action: 'allow', label: 'Allow' },
          { action: 'appSettings', label: 'Open app settings' },
        ],
      };
    case 'bluetoothOff':
      return { text: 'Bluetooth is switched off on this tablet.', fixes: [{ action: 'enableBluetooth', label: 'Switch Bluetooth on' }] };
    case 'locationOff':
      return {
        text: 'This version of Android only lets apps search for Bluetooth devices while Location is switched on. The app never uses your location; you can switch it off again once the piano is connected.',
        fixes: [{ action: 'locationSettings', label: 'Open Location settings' }],
      };
    case 'scanFailed':
      return {
        text: 'The tablet’s Bluetooth search failed. Switching Bluetooth off and on again usually clears this.',
        fixes: [
          { action: 'bluetoothSettings', label: 'Open Bluetooth settings' },
          { action: 'find', label: 'Try again' },
        ],
      };
    case 'heldElsewhere': {
      const name = status?.piano?.name ?? 'the piano';
      return {
        text: `Another app on this tablet is holding on to a dead connection to ${name}, so this one can’t connect afresh. Usually it’s the separate KeyQuest app: swipe it away from the recent apps (or uninstall it, once its progress has been moved into PianOMG), then tap Reconnect. If that doesn’t do it, restart the tablet.`,
        fixes: [{ action: 'reconnect', label: 'Reconnect' }],
      };
    }
    case 'connectFailed': {
      const name = status?.piano?.name ?? 'the piano';
      return {
        text: status?.pairedInSettings
          ? `The app can see ${name} but can’t connect. It is also paired in the tablet’s Bluetooth settings, which often stops it: open them, tap the gear next to ${name}, choose Forget (or Unpair), then come back and tap Reconnect.`
          : `The app can see ${name} but can’t connect. Check it isn’t connected to another tablet, phone or piano app, then switch the piano off and on again.`,
        fixes: [
          { action: 'reconnect', label: 'Reconnect' },
          { action: 'bluetoothSettings', label: 'Open Bluetooth settings' },
        ],
      };
    }
  }
}

/** After a search that found no piano: what the tablet could see tells us what to suggest. */
export function nothingFoundAdvice(others: number): string {
  if (others === 0)
    return 'No piano found, and the tablet couldn’t see any Bluetooth devices at all. Check Bluetooth is on (and, on older tablets, Location), then try again.';
  return `No piano found, though the tablet can see ${others} other Bluetooth ${others === 1 ? 'device' : 'devices'}. Check the piano is on with its Bluetooth on, and isn’t connected to another tablet or piano app.`;
}

/** Shown while waiting a while for the remembered piano. */
export function stillWaitingText(name: string): string {
  return `Still looking for ${name}. If it’s switched on, another tablet probably has it: a piano in use doesn’t announce itself. On that tablet, tap “Let go of the piano” (or close KeyQuest and PianOMG there).`;
}

/** The things to check before searching, short enough to read at the piano. */
export const BLUETOOTH_CHECKLIST = [
  'Switch the piano on, close to the tablet.',
  'Make sure the piano’s Bluetooth is on. On a Roland FP-10: hold Function and press the top C♯ (C♯7). The Function button lights once it’s connected.',
  'Don’t pair the piano in the tablet’s Bluetooth settings: the app connects it itself. If it’s already listed there, remove it.',
  'Close other piano apps (such as Roland Piano App): a piano talks to one app at a time.',
  'Several tablets? The piano talks to one at a time. When you finish, tap “Let go of the piano” so the next tablet can connect. (The apps also let it go after a minute in the background.)',
  'If the tablet asks to pair, tap Pair.',
];

export const USB_TEXT_APP =
  'Plug the piano’s USB port into the tablet. It connects by itself, with nothing to tap. A Roland FP-10 needs a USB-B to USB-C cable (a “printer” cable with a C end).';

export const USB_TEXT_WEB =
  'In Chrome or Edge, plug the piano’s USB port into the computer and allow MIDI when asked.';

export const BLUETOOTH_TEXT_WEB =
  'In a browser, a Bluetooth piano only works once the computer itself has connected it (on a Mac, in Audio MIDI Setup). On an Android tablet, use the app instead: it connects Bluetooth pianos itself.';

export interface Indicator {
  text: string;
  /** False when the chosen input isn't ready, so the app can make the indicator stand out. */
  ok: boolean;
}

/** The small line on the main page saying what's being listened to. */
export function inputIndicator(kind: InputKind, devices: readonly NativeMidiDevice[] = [], bluetooth?: BluetoothStatus | null): Indicator {
  if (kind === 'none') return { text: 'Input: none', ok: true };
  if (kind === 'screen') return { text: 'Input: screen keys', ok: true };
  if (kind === 'mic') return { text: 'Input: microphone', ok: true };
  if (devices.length) {
    const d = devices[0]!;
    return { text: `Input: ${d.name}${d.bluetooth ? ' (Bluetooth)' : ''} ✓`, ok: true };
  }
  const name = bluetooth?.piano?.name;
  if (name && bluetooth.released) return { text: `Input: ${name} let go · tap Connect`, ok: false };
  if (name && (bluetooth.state === 'waiting' || bluetooth.state === 'connecting') && !bluetooth.problem)
    return { text: `Input: looking for ${name}…`, ok: false };
  return { text: 'Input: no piano connected', ok: false };
}

/** After "Forget this piano": whether the piano was really let go. */
export function forgottenText(name: string, released: boolean): string {
  return released
    ? `Forgotten. ${name} is free: any tablet can find it now.`
    : `Forgotten here, but ${name} is still connected to this tablet, so another app on it (PianOMG or KeyQuest) must be holding it. Close that app to free the piano; until then it can’t be found by searching, only listed as already connected.`;
}

/** After "Let go of the piano": whether it is really free for another tablet. */
export function letGoText(name: string, released: boolean): string {
  return released
    ? `${name} is free for another tablet. This one won’t take it back until you tap Connect.`
    : `This app has let go, but ${name} is still connected to this tablet: another app on it (PianOMG or KeyQuest) is holding it. Close that app too, then the piano is free.`;
}

/**
 * The quick button beside the input chip on the main page: let go when this tablet has the
 * Bluetooth piano, connect when it was let go. Nothing otherwise.
 */
export function handoverButton(kind: InputKind, bluetooth?: BluetoothStatus | null): { label: string; action: 'letGo' | 'connect' } | null {
  if (kind !== 'midi' || !bluetooth?.piano) return null;
  if (bluetooth.released) return { label: `Connect ${bluetooth.piano.name}`, action: 'connect' };
  if (bluetooth.state === 'connected') return { label: 'Let go of the piano', action: 'letGo' };
  return null;
}
