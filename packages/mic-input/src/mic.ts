import { PitchListener, type ListenerOptions, type MicNote } from './listener.js';
import type { MicCalibration } from './calibrate.js';

export interface MicInputOptions extends Omit<ListenerOptions, 'sampleRate'> {
  /** Which microphone, from `navigator.mediaDevices.enumerateDevices()`. Default: the system's choice. */
  deviceId?: string;
  /**
   * Seconds to take off every note's time, for the delay between a key being struck and the sound
   * reaching the app. Measure it with `@pianomg/midi-input`'s `estimateLatency`. Default 0.
   */
  latency?: number;
  /** Share the app's audio context (recommended on phones, which limit how many can run). */
  audioContext?: AudioContext;
  /**
   * Everything the app plays out loud, as one node in the shared `audioContext` (connect it to the
   * speakers as well). With a calibration from the microphone check, its sound is taken out of what
   * the microphone hears, drums and all.
   */
  reference?: AudioNode;
}

/** A few seconds from the microphone and, at the same moments, what the app played. */
export interface MicRecording {
  mic: Float32Array;
  reference: Float32Array;
  sampleRate: number;
}

export interface MicEvents {
  note: MicNote;
  /** About 30 times a second: how loud the microphone is, 0 to 1, for a level meter. */
  level: number;
}

export class MicAccessError extends Error {
  constructor(
    readonly reason: 'unsupported' | 'denied' | 'no-device',
    message: string,
  ) {
    super(message);
    this.name = 'MicAccessError';
  }
}

/**
 * Runs in the audio thread: passes the microphone's samples to the page in batches, with their time,
 * and what the app played at the same moments (the second input), sample for sample.
 */
const TAP = `
class PianomgMicTap extends AudioWorkletProcessor {
  constructor() { super(); this.batch = new Float32Array(512); this.ref = new Float32Array(512); this.filled = 0; this.start = 0; }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    const ref = inputs[1] && inputs[1][0];
    if (this.filled === 0) this.start = currentTime;
    this.batch.set(input, this.filled);
    if (ref) this.ref.set(ref, this.filled);
    this.filled += input.length;
    if (this.filled >= 512) {
      this.port.postMessage({ samples: this.batch, ref: this.ref, time: this.start });
      this.batch = new Float32Array(512);
      this.ref = new Float32Array(512);
      this.filled = 0;
    }
    return true;
  }
}
registerProcessor('pianomg-mic-tap', PianomgMicTap);
`;

type Listener<K extends keyof MicEvents> = (value: MicEvents[K]) => void;

/**
 * Listens to an acoustic piano through the microphone and reports each note struck, with a
 * confidence score, on the page clock (`performance.now() / 1000`) like `@pianomg/midi-input`.
 *
 * ```ts
 * const mic = await MicInput.request();
 * mic.on('note', (note) => wait.heard(note));
 * mic.expect(wait.waitingFor); // after each step, so the right notes are heard more readily
 * ```
 */
export class MicInput {
  readonly listener: PitchListener;
  latency: number;
  private readonly listeners: { [K in keyof MicEvents]: Set<Listener<K>> } = { note: new Set(), level: new Set() };
  private paused = false;
  private lastLevel = 0;
  private clockOffset: number | undefined;
  private hasReference = false;
  private unhookReference = () => {};
  private recording: { mic: Float32Array[]; reference: Float32Array[] } | null = null;

  private constructor(
    private readonly context: AudioContext,
    private readonly stream: MediaStream,
    private readonly nodes: AudioNode[],
    private readonly ownsContext: boolean,
    options: MicInputOptions,
  ) {
    this.listener = new PitchListener({ ...options, sampleRate: context.sampleRate });
    this.latency = options.latency ?? 0;
  }

  /** Whether this browser can listen at all. */
  static supported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== 'undefined';
  }

  /** Ask for the microphone and start listening. Call it from a tap or click. */
  static async request(options: MicInputOptions = {}): Promise<MicInput> {
    if (!MicInput.supported()) throw new MicAccessError('unsupported', 'This browser cannot use a microphone.');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: options.deviceId ? { exact: options.deviceId } : undefined,
          // These are for voices and would remove or flatten piano notes.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new MicAccessError('no-device', 'No microphone was found.');
      throw new MicAccessError('denied', 'Permission to use the microphone was not given.');
    }
    const context = options.audioContext ?? new AudioContext();
    if (context.state === 'suspended') await context.resume().catch(() => undefined);
    const source = context.createMediaStreamSource(stream);
    // Silent output, because some browsers only run nodes that lead to the speakers.
    const silent = context.createGain();
    silent.gain.value = 0;
    silent.connect(context.destination);
    let mic!: MicInput;
    const deliver = (samples: Float32Array, time: number, ref?: Float32Array) => mic?.receive(samples, time, ref);
    const nodes: AudioNode[] = [source, silent];
    let hasReference = false;
    let unhook = () => {};
    try {
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const tap = new AudioWorkletNode(context, 'pianomg-mic-tap', {
        numberOfInputs: 2,
        numberOfOutputs: 1,
        channelCount: 1,
        channelCountMode: 'explicit',
        channelInterpretation: 'speakers',
      });
      tap.port.onmessage = (event: MessageEvent<{ samples: Float32Array; ref: Float32Array; time: number }>) =>
        deliver(event.data.samples, event.data.time, hasReference ? event.data.ref : undefined);
      source.connect(tap, 0, 0);
      if (options.reference) {
        options.reference.connect(tap, 0, 1);
        hasReference = true;
        unhook = () => options.reference?.disconnect(tap);
      }
      tap.connect(silent);
      nodes.push(tap);
    } catch {
      // Older browsers, or pages that may not load worklets: the older, main-thread way. The app's
      // sound, if given, rides along as a second channel.
      const merger = context.createChannelMerger(2);
      source.connect(merger, 0, 0);
      if (options.reference) {
        options.reference.connect(merger, 0, 1);
        hasReference = true;
        unhook = () => options.reference?.disconnect(merger);
      }
      const processor = context.createScriptProcessor(1024, 2, 1);
      processor.onaudioprocess = (event) =>
        deliver(
          new Float32Array(event.inputBuffer.getChannelData(0)),
          event.playbackTime - 1024 / context.sampleRate,
          hasReference ? new Float32Array(event.inputBuffer.getChannelData(1)) : undefined,
        );
      merger.connect(processor).connect(silent);
      nodes.push(merger, processor);
    }
    mic = new MicInput(context, stream, nodes, !options.audioContext, options);
    mic.hasReference = hasReference;
    mic.unhookReference = unhook;
    return mic;
  }

  on<K extends keyof MicEvents>(event: K, listener: Listener<K>): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  /** The notes the learner should play next. They are heard more readily, and other notes need to be clearer. */
  expect(midis: Iterable<number>): void {
    this.listener.expect(midis);
  }

  /**
   * Notes the app is playing out loud for the next `seconds`, such as the other hand in play-along,
   * so the speaker isn't taken for the learner. Headphones avoid the problem altogether. `after`: starting that
   * many seconds from now, for notes planned ahead.
   */
  suppress(midis: Iterable<number>, seconds: number, after = 0): void {
    const now = this.context.currentTime;
    this.listener.suppress(midis, now + seconds, after > 0 ? now + after : -Infinity);
  }

  /**
   * Use what the microphone check found: how sudden a sound must be in this room, and how the app's
   * own sound reaches the microphone so it can be taken out. `null` goes back to the defaults.
   */
  calibrate(calibration: Pick<MicCalibration, 'onsetThreshold' | 'echo'> | null): void {
    this.listener.onsetThreshold = calibration?.onsetThreshold ?? 1;
    this.listener.setEcho(this.hasReference ? (calibration?.echo ?? null) : null);
  }

  /** Whether the app's own sound is being taken out of what the microphone hears. */
  get removingAppSound(): boolean {
    return this.listener.removingEcho;
  }

  /** Whether the app's sound is available to compare against (needs `reference` and a modern browser). */
  get canHearApp(): boolean {
    return this.hasReference;
  }

  /** The audio clock's sample rate. */
  get sampleRate(): number {
    return this.context.sampleRate;
  }

  /** Record `seconds` of the microphone, and what the app played meanwhile, for the microphone check. Notes are still reported. */
  record(seconds: number): Promise<MicRecording> {
    const recording = { mic: [] as Float32Array[], reference: [] as Float32Array[] };
    this.recording = recording;
    return new Promise((resolve) => {
      setTimeout(() => {
        if (this.recording === recording) this.recording = null;
        resolve({ mic: join(recording.mic), reference: join(recording.reference), sampleRate: this.context.sampleRate });
      }, seconds * 1000);
    });
  }

  /**
   * Start recording the microphone until `stopRecording()`, for diagnostics. Notes are still
   * reported meanwhile. `startedAt` is the page clock (seconds) when recording began, to line the
   * audio up with the notes heard.
   */
  startRecording(): { startedAt: number } {
    this.recording = { mic: [], reference: [] };
    return { startedAt: performance.now() / 1000 };
  }

  /** Stop a recording begun with `startRecording()` and return it. */
  stopRecording(): MicRecording {
    const recording = this.recording ?? { mic: [], reference: [] };
    this.recording = null;
    return { mic: join(recording.mic), reference: join(recording.reference), sampleRate: this.context.sampleRate };
  }

  /** The microphone's loudness just now, 0 to 1. */
  get level(): number {
    return this.listener.level;
  }

  get label(): string {
    return this.stream.getAudioTracks()[0]?.label ?? 'Microphone';
  }

  /** Stop reporting notes without giving up the microphone. */
  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  /** Stop listening and release the microphone. */
  stop(): void {
    for (const node of this.nodes) node.disconnect();
    try {
      this.unhookReference();
    } catch {
      // already disconnected
    }
    for (const track of this.stream.getTracks()) track.stop();
    if (this.ownsContext) void this.context.close().catch(() => undefined);
    for (const set of Object.values(this.listeners)) set.clear();
  }

  private receive(samples: Float32Array, contextTime: number, reference?: Float32Array) {
    if (this.recording) {
      this.recording.mic.push(Float32Array.from(samples));
      this.recording.reference.push(reference ? Float32Array.from(reference) : new Float32Array(samples.length));
    }
    const notes = this.listener.push(samples, contextTime, reference);
    const now = performance.now() / 1000;
    if (now - this.lastLevel > 0.033) {
      this.lastLevel = now;
      this.emit('level', this.listener.level);
    }
    if (this.paused || notes.length === 0) return;
    const offset = this.pageOffset();
    for (const note of notes) this.emit('note', { ...note, time: note.time + offset - this.latency });
  }

  /** Page clock minus audio clock. */
  private pageOffset(): number {
    const stamp = this.context.getOutputTimestamp?.();
    if (stamp?.performanceTime !== undefined && stamp.contextTime !== undefined && stamp.performanceTime > 0) {
      this.clockOffset = stamp.performanceTime / 1000 - stamp.contextTime;
    }
    return this.clockOffset ?? performance.now() / 1000 - this.context.currentTime;
  }

  private emit<K extends keyof MicEvents>(event: K, value: MicEvents[K]) {
    for (const listener of this.listeners[event]) listener(value);
  }
}

function join(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
