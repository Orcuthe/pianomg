import { MicInput, fitRoom } from '@pianomg/mic-input';
import { ComputerKeyboard, MidiInput, ScreenKeyboard, type NoteEvent } from '@pianomg/midi-input';
import { nativeMidiAccess, nativeMidiAvailable, type NativeMidiAccess } from '@pianomg/native-midi';
import type { KeyStrip } from './keys.js';
import { KeySound } from './sound.js';
import type { DeviceSettings, InputChoice } from './store.js';

export type PlayedKey = Pick<NoteEvent, 'type' | 'midi' | 'time' | 'source' | 'confidence'> & { velocity?: number };

/**
 * Everything the learner can play on: the drawn keyboard and the computer's letter keys (always on,
 * and they sound), plus a digital piano (Web MIDI in a browser, the native plug-in in the Android
 * app) or an acoustic piano through the microphone. Every key reaches `onNote`.
 */
export class Inputs {
  onNote: (note: PlayedKey) => void = () => {};
  /** Text about the connection, for the screen. */
  onStatus: (text: string) => void = () => {};
  /** The digital pianos connected now (empty when MIDI isn't the input). */
  onDevices: (devices: Array<{ id: string; name: string; manufacturer: string }>) => void = () => {};
  /** Every note the microphone reports, before one is chosen per strike (for the check-up). */
  onRawMic: ((note: PlayedKey) => void) | null = null;
  mic: MicInput | null = null;
  private midi: MidiInput | null = null;
  private nativeMidi: NativeMidiAccess | null = null;
  private readonly sound = new KeySound();
  /** The notes the learner should play now, to choose between notes heard from one strike. */
  private expected: number[] = [];
  private micBatch: PlayedKey[] = [];

  constructor(
    canvas: HTMLElement,
    strip: KeyStrip,
    private readonly device: DeviceSettings,
  ) {
    const screen = new ScreenKeyboard(canvas, (x, y) => strip.keyAt(x, y));
    const keys = new ComputerKeyboard(window, { octaveStart: 60 });
    // Tapped and typed keys make a piano sound, except while the microphone listens (it would hear it).
    const sounded = (note: NoteEvent) => {
      if (!this.mic) {
        if (note.type === 'on') this.sound.press(note.midi, note.velocity);
        else this.sound.release(note.midi);
      }
      this.onNote(note);
    };
    screen.on('note', sounded);
    keys.on('note', sounded);
  }

  /** The notes the learner should play next, so the microphone hears them more readily. */
  expect(midis: number[]): void {
    this.expected = midis;
    this.mic?.expect(midis);
  }

  /**
   * The microphone can report more than one note from a single strike: the note and its octave or
   * a strong overtone, or a note and some background sound. One strike is one key, so pass on just
   * one: a note being asked for if there is one (in any octave), otherwise the one nearest a note
   * being asked for, otherwise the surest.
   */
  private fromMic(note: PlayedKey): void {
    this.onRawMic?.(note);
    this.micBatch.push(note);
    if (this.micBatch.length === 1) queueMicrotask(() => this.flushMic());
  }

  private flushMic(): void {
    const batch = this.micBatch;
    this.micBatch = [];
    const strikes = new Map<number, PlayedKey[]>();
    for (const n of batch) {
      const key = [...strikes.keys()].find((t) => Math.abs(t - n.time) < 0.03) ?? n.time;
      strikes.set(key, [...(strikes.get(key) ?? []), n]);
    }
    for (const notes of strikes.values()) this.onNote(pickOne(notes, this.expected));
  }

  async connect(choice: InputChoice = this.device.input): Promise<void> {
    this.device.input = choice;
    if (choice !== 'midi' && this.midi) {
      this.midi.dispose();
      this.midi = null;
      void this.nativeMidi?.close();
      this.nativeMidi = null;
      this.onDevices([]);
    }
    if (choice !== 'mic' && this.mic) {
      this.mic.stop();
      this.mic = null;
    }
    try {
      if (choice === 'midi' && !this.midi) {
        // In the Android app, the WebView has no Web MIDI: the native plug-in stands in for it.
        if (nativeMidiAvailable()) {
          this.nativeMidi = await nativeMidiAccess();
          this.midi = MidiInput.fromAccess(this.nativeMidi);
        } else {
          this.midi = await MidiInput.request();
        }
        const midi = this.midi;
        midi.on('note', (n) => this.onNote(n));
        const show = () => {
          const connected = midi.devices.filter((d) => d.connected);
          this.onDevices(connected.map(({ id, name, manufacturer }) => ({ id, name, manufacturer })));
          this.onStatus(connected.length ? `Listening to ${connected.map((d) => d.name).join(', ')}.` : 'No piano connected yet: see below.');
        };
        midi.on('devicechange', show);
        show();
      }
      if (choice === 'mic' && !this.mic) {
        // `confirm`: a note must still be ringing at a steady pitch a moment later, as a piano string
        // is, so knocks, claps and voices aren't taken for notes.
        this.mic = await MicInput.request({ confirm: true });
        if (this.device.roomThreshold) this.mic.calibrate({ onsetThreshold: this.device.roomThreshold, echo: null });
        this.mic.on('note', (n) => this.fromMic(n));
        this.onStatus(`Listening with ${this.mic.label}. Play one note at a time.`);
      }
      if (choice === 'screen') this.onStatus('Tap the keyboard, or use the letter keys: A S D F G H J K from middle C.');
    } catch (error) {
      this.onStatus((error as Error).message);
    }
  }

  /** Three seconds of quiet, to set how sudden a sound must be to count as a key in this room. */
  async roomCheck(): Promise<string> {
    await this.connect('mic');
    const mic = this.mic;
    if (!mic) return 'The microphone could not be used.';
    const recording = await mic.record(3);
    const { onsetThreshold, noise } = fitRoom(recording.mic, recording.sampleRate, { confirm: true });
    this.device.roomThreshold = onsetThreshold;
    mic.calibrate({ onsetThreshold, echo: null });
    if (onsetThreshold <= 1) return 'Done: a quiet room. Play notes firmly and one at a time.';
    if (onsetThreshold < 3) return 'Done: some background noise, so soft notes need a little more force.';
    return `Done, but it's noisy here${noise > 0.2 ? ' (loud background sound)' : ''}. A quieter room, or a digital piano, will work better.`;
  }
}

/** Of several notes from one strike, the one to judge (see `Inputs.fromMic`). */
export function pickOne(notes: readonly PlayedKey[], expected: readonly number[]): PlayedKey {
  if (notes.length === 1 || expected.length === 0) return [...notes].sort((a, b) => b.confidence - a.confidence)[0]!;
  const exact = notes.find((n) => expected.includes(n.midi));
  if (exact) return exact;
  const sameLetter = notes.find((n) => expected.some((e) => (n.midi - e) % 12 === 0));
  if (sameLetter) return sameLetter;
  const gap = (n: PlayedKey) => Math.min(...expected.map((e) => Math.abs(n.midi - e)));
  return [...notes].sort((a, b) => gap(a) - gap(b) || b.confidence - a.confidence)[0]!;
}
