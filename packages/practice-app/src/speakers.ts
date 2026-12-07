import { NativeMidi, nativeMidiAvailable, type AudioOutput } from '@pianomg/native-midi';

/**
 * Low notes on small speakers. A tablet's own speakers can hardly play anything below about 150 Hz, so the
 * lowest piano notes (G1 is 49 Hz) come out faint. The boost makes their upper partials louder, which the ear
 * hears as the missing low note, and lifts them a little. Automatic: only on the tablet's own speakers, never
 * on headphones or an external speaker.
 */
export type LowNotes = 'auto' | 'on' | 'off';

/** Notes below this (Hz) get some boost: about G3 down. */
const BOOST_FROM = 200;
/** Full boost from here down: about A1. */
const BOOST_FULL = 55;

/** How much to boost a note of this frequency, 0 (none) to 1 (full). */
export function lowBoostWeight(frequency: number): number {
  if (frequency >= BOOST_FROM) return 0;
  return Math.min(1, (BOOST_FROM - frequency) / (BOOST_FROM - BOOST_FULL));
}

/** Whether to boost low notes, from the setting and where the sound is going. */
export function boostLowNotes(setting: LowNotes, output: AudioOutput | null): boolean {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return output?.route === 'speaker';
}

/** Where the sound is going, in words, for Settings. */
export function outputWords(output: AudioOutput | null): string {
  if (!output || output.route === 'unknown') return 'can’t tell where the sound is going here';
  const name = output.name ? ` (${output.name})` : '';
  if (output.route === 'speaker') return 'sound is coming from this tablet’s own speakers';
  if (output.route === 'headphones') return `sound is going to headphones${name}`;
  if (output.type === 'bluetooth') return `sound is going to a Bluetooth device${name}`;
  return `sound is going to an external speaker${name}`;
}

/** Follow where the sound goes: now, whenever headphones or a speaker come or go, and on coming back to the app. */
export function watchOutput(onChange: (output: AudioOutput | null) => void): void {
  if (!nativeMidiAvailable()) {
    onChange(null);
    return;
  }
  const read = () =>
    NativeMidi.audioOutput()
      .then(onChange)
      .catch(() => onChange(null));
  void read();
  void NativeMidi.addListener('audioOutput', onChange).catch(() => undefined);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void read();
  });
}
