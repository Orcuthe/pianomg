import { ComputerKeyboard, MidiInput, ScreenKeyboard, type MidiDevice, type NoteEvent } from '@pianomg/midi-input';
import { MicInput, type MicCalibration, type MicNote } from '@pianomg/mic-input';
import { audio } from './audio.js';
import { keyMakesSound, type KeySound, type Listening } from './library.js';
import { nativeMidiAccess, nativeMidiAvailable, type NativeMidiAccess } from '@pianomg/native-midi';

export type HeardNote = NoteEvent | MicNote;

export interface ListeningStatus {
  mode: Listening;
  /** One friendly sentence about the input, such as "Connected: Roland FP-10". */
  text: string;
  /** True while the chosen input isn't working, so the app can show how to fix it. */
  problem: boolean;
}

/**
 * The listening switch. `off` turns every judgement off and the app is a practice partner:
 * it plays, the learner plays along on their own piano. The other settings choose what is heard:
 * a digital piano, the microphone, or the computer keyboard and taps on the drawn keyboard.
 *
 * The computer keyboard and screen make a sound when pressed as `keySound` says: by default only
 * in `keys` mode. They are only judged in `keys` mode, or alongside a piano or microphone.
 */
export class ListeningSwitch {
  mode: Listening = 'off';
  latency = { piano: 0, mic: 0 };
  /** What the microphone check found, used whenever the microphone listens. */
  calibration: MicCalibration | null = null;
  /** Whether the screen and computer keys make a sound. */
  keySound: KeySound = 'auto';
  private keys: ComputerKeyboard | null = null;
  private screen: ScreenKeyboard | null = null;
  private midi: MidiInput | null = null;
  private nativeMidi: NativeMidiAccess | null = null;
  private mic: MicInput | null = null;
  private offMidi: Array<() => void> = [];
  private offMic: Array<() => void> = [];
  private readonly noteListeners = new Set<(note: HeardNote) => void>();
  private readonly statusListeners = new Set<(status: ListeningStatus) => void>();
  private readonly levelListeners = new Set<(level: number) => void>();
  private readonly deviceListeners = new Set<(devices: MidiDevice[]) => void>();
  /** The digital pianos connected now. */
  devices: MidiDevice[] = [];
  private status: ListeningStatus = { mode: 'off', text: '', problem: false };
  private expected: number[] = [];

  /** Start the computer keyboard and on-screen keyboard. */
  attach(keyTarget: EventTarget, screen: HTMLElement, keyAt: (x: number, y: number) => number | null): void {
    this.keys = new ComputerKeyboard(keyTarget);
    this.screen = new ScreenKeyboard(screen, keyAt);
    for (const source of [this.keys, this.screen]) source.on('note', (n) => this.fromKeys(n));
  }

  onNote(listener: (note: HeardNote) => void): () => void {
    this.noteListeners.add(listener);
    return () => this.noteListeners.delete(listener);
  }

  /** The digital piano's sustain pedal going down or up (time in seconds, page clock, delay allowed for). */
  onPedal(listener: (down: boolean, time: number) => void): () => void {
    this.pedalListeners.add(listener);
    return () => this.pedalListeners.delete(listener);
  }
  private readonly pedalListeners = new Set<(down: boolean, time: number) => void>();

  onStatus(listener: (status: ListeningStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  /** The digital pianos connected, whenever that changes (for Settings and the indicator). */
  onDevices(listener: (devices: MidiDevice[]) => void): () => void {
    this.deviceListeners.add(listener);
    listener(this.devices);
    return () => this.deviceListeners.delete(listener);
  }

  /** The microphone's loudness, for a meter, while listening by microphone. */
  onLevel(listener: (level: number) => void): () => void {
    this.levelListeners.add(listener);
    return () => this.levelListeners.delete(listener);
  }

  /**
   * Whether the microphone may hear the app's own sound, so the app must hold some of it back (the
   * band's chords, the learner's own part). False with the microphone off, and when the microphone
   * check found that it can't hear the app, as with headphones.
   */
  get micHearsApp(): boolean {
    return this.mode === 'mic' && this.calibration?.hearsApp !== false;
  }

  /** Use the microphone check's findings, or `null` to go back to the defaults. */
  async useCalibration(calibration: MicCalibration | null): Promise<void> {
    this.calibration = calibration;
    this.mic?.calibrate(calibration);
    if (this.mode === 'mic') await this.set('mic');
  }

  /** The microphone, started if need be, for the microphone check. Null if it can't be started. */
  async micForCheck(): Promise<MicInput | null> {
    if (this.mode !== 'mic' || !this.mic) await this.set('mic');
    return this.mic;
  }

  /** The microphone's name, while it is listening. */
  get micLabel(): string | null {
    return this.mic?.label ?? null;
  }

  /** Allow for an input's delay, from now on. */
  setLatency(input: 'piano' | 'mic', seconds: number): void {
    this.latency[input] = seconds;
    if (input === 'piano' && this.midi) this.midi.latency = seconds;
    if (input === 'mic' && this.mic) this.mic.latency = seconds;
  }

  /** Whether notes are being judged at all. */
  get judging(): boolean {
    return this.mode !== 'off';
  }

  /** Keys held down right now, to show on the keyboard. */
  get pressed(): number[] {
    return [...new Set([...(this.keys?.held ?? []), ...(this.screen?.held ?? []), ...(this.midi?.held ?? [])])];
  }

  static get pianoSupported(): boolean {
    return MidiInput.supported || nativeMidiAvailable();
  }

  static get micSupported(): boolean {
    return MicInput.supported();
  }

  /** Change the setting. Call from a tap: a piano or microphone may need permission. */
  async set(mode: Listening): Promise<ListeningStatus> {
    this.mode = mode;
    if (mode !== 'mic') this.stopMic();
    if (mode === 'off') return this.report('Input: none. The app plays and you play along on your own piano, without marking.', false);
    if (mode === 'keys') return this.report('Play with the letter keys (A S D F G H J K are C to C) or tap the keyboard on screen.', false);
    if (mode === 'piano') return this.startPiano();
    return this.startMic();
  }

  /** The notes the learner should play next, so the microphone hears them more readily. */
  expect(midis: readonly number[]): void {
    this.expected = [...midis];
    this.mic?.expect(midis);
  }

  /** The app is playing these notes out loud: the microphone must not take them for the learner. */
  suppress(midis: readonly number[], seconds: number): void {
    this.mic?.suppress(midis, seconds);
  }

  dispose(): void {
    this.stopMic();
    for (const off of this.offMidi) off();
    this.keys?.dispose();
    this.screen?.dispose();
    this.midi?.dispose();
    void this.nativeMidi?.close();
  }

  // ---- inside -------------------------------------------------------------

  private fromKeys(note: NoteEvent) {
    if (note.type === 'on' && keyMakesSound(this.keySound, this.mode)) audio.sound(note.midi);
    if (this.mode !== 'off') this.emit(note);
  }

  private emit(note: HeardNote) {
    for (const listener of this.noteListeners) listener(note);
  }

  private report(text: string, problem: boolean): ListeningStatus {
    this.status = { mode: this.mode, text, problem };
    for (const listener of this.statusListeners) listener(this.status);
    return this.status;
  }

  private async startPiano(): Promise<ListeningStatus> {
    const native = nativeMidiAvailable();
    if (!native && !MidiInput.supported) {
      return this.report('This browser can’t connect a digital piano. Chrome or Edge on a computer or Android phone can. You can still use the microphone.', true);
    }
    try {
      if (!this.midi) {
        if (native) {
          // Inside the Android app: the native plug-in stands in for Web MIDI.
          this.nativeMidi = await nativeMidiAccess();
          this.midi = MidiInput.fromAccess(this.nativeMidi);
        } else {
          this.midi = await MidiInput.request();
        }
        this.offMidi.push(
          this.midi.on('note', (n) => {
            if (this.mode === 'piano') this.emit(n);
          }),
          this.midi.on('pedal', (p) => {
            if (this.mode === 'piano') for (const listener of this.pedalListeners) listener(p.down, p.time);
          }),
          this.midi.on('devicechange', (devices) => {
            this.setDevices(devices);
            if (this.mode === 'piano') this.showDevices(devices);
          }),
        );
      }
      this.midi.latency = this.latency.piano;
      this.setDevices(this.midi.devices);
      return this.showDevices(this.midi.devices);
    } catch (error) {
      return this.report((error as Error).message || 'The digital piano could not be connected.', true);
    }
  }

  private setDevices(devices: MidiDevice[]) {
    this.devices = devices.filter((d) => d.connected);
    for (const listener of this.deviceListeners) listener(this.devices);
  }

  private showDevices(devices: MidiDevice[]): ListeningStatus {
    const on = devices.filter((d) => d.connected);
    return on.length
      ? this.report(`Connected: ${on.map((d) => d.name).join(', ')}.`, false)
      : this.report('No digital piano connected yet. Connect one by USB cable or Bluetooth in Settings.', true);
  }

  private async startMic(): Promise<ListeningStatus> {
    if (!MicInput.supported()) return this.report('This browser can’t use a microphone.', true);
    try {
      if (!this.mic) {
        const ctx = audio.ensure();
        this.mic = await MicInput.request({ audioContext: ctx, latency: this.latency.mic, reference: audio.master ?? undefined });
        this.mic.expect(this.expected);
        this.offMic.push(
          this.mic.on('note', (n) => {
            if (this.mode === 'mic') this.emit(n);
          }),
          this.mic.on('level', (level) => {
            for (const listener of this.levelListeners) listener(level);
          }),
        );
        // The app's own notes, played out loud, must not count as the learner's.
        // Until they have reached the microphone (the check measures how long that takes) and died away.
        // From when it sounds (notes are planned up to 0.6 seconds ahead), less a little for the clocks' wobble.
        audio.onPlay = (n) => {
          const after = Math.max(0, n.time - (audio.ctx?.currentTime ?? 0));
          this.mic?.suppress([n.midi], after + n.duration + 0.4 + (this.calibration?.echo?.delay ?? 0), after - 0.05);
        };
      }
      this.mic.latency = this.latency.mic;
      this.mic.calibrate(this.calibration);
      const tip = !this.calibration
        ? ' Run the microphone check in Settings so it knows your room.'
        : !this.calibration.hearsApp
          ? ' The microphone check found it can’t hear the app, so the whole band can play.'
          : this.mic.removingAppSound
            ? ' It leaves out the app’s own sounds, drums included.'
            : ' Headphones stop the app’s own sound being heard.';
      return this.report(`Listening through ${this.mic.label}. Play on your piano.${tip}`, false);
    } catch (error) {
      return this.report((error as Error).message || 'The microphone could not be started.', true);
    }
  }

  private stopMic() {
    for (const off of this.offMic) off();
    this.offMic = [];
    this.mic?.stop();
    this.mic = null;
    audio.onPlay = null;
    for (const listener of this.levelListeners) listener(0);
  }
}
