import { NativeMidi, nativeMidiAvailable, type NativeMidiPlugin } from '@pianomg/native-midi';

export interface ReportOptions {
  /** "KeyQuest" or "PianOMG". */
  app: string;
  /** Extra lines from the app, such as the chosen input and connected pianos. */
  lines?: string[];
  plugin?: NativeMidiPlugin | null;
}

/**
 * A short plain-text report of what this tablet can do and what happened on the last Bluetooth
 * attempts, for a family member to send when "it won't connect". Holds no personal details.
 */
export async function compatibilityReport(options: ReportOptions): Promise<string> {
  const plugin = options.plugin === undefined ? (nativeMidiAvailable() ? NativeMidi : null) : options.plugin;
  const out: string[] = [`${options.app} compatibility report`, `Made ${new Date().toISOString()}`, ''];
  out.push(...(options.lines ?? []));
  if (typeof navigator !== 'undefined') out.push(`Browser: ${navigator.userAgent}`);
  if (typeof screen !== 'undefined') out.push(`Screen: ${screen.width} x ${screen.height}`);
  if (!plugin) {
    const webMidi = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
    out.push('Running in a browser, not the Android app.', `Web MIDI: ${webMidi ? 'yes' : 'no'}`);
    return out.join('\n');
  }
  try {
    const c = await plugin.capabilities();
    out.push(
      `Tablet: ${c.maker} ${c.model}, Android ${c.android} (API ${c.sdk})`,
      `MIDI: ${yes(c.midi)}. Bluetooth LE: ${yes(c.bluetoothLe)}. Bluetooth MIDI service: ${yes(c.bluetoothMidi)}.`,
      `Bluetooth on: ${yes(c.bluetoothOn)}. Permission (${c.permission}): ${c.permissionGranted ? 'granted' : 'not granted'}. Location on: ${yes(c.locationOn)}.`,
    );
  } catch (e) {
    out.push(`Couldn't read the tablet's capabilities: ${(e as Error).message}`);
  }
  try {
    const r = await plugin.report();
    out.push(`Bluetooth piano: ${r.piano ? `${r.piano.name} (${r.piano.address})` : 'none chosen'}. State: ${r.state}${r.problem ? `, problem: ${r.problem}` : ''}.`);
    out.push('', 'Recent Bluetooth steps:', ...(r.log.length ? r.log : ['(none)']));
  } catch (e) {
    out.push(`Couldn't read the Bluetooth log: ${(e as Error).message}`);
  }
  return out.join('\n');
}

const yes = (b: boolean) => (b ? 'yes' : 'no');
