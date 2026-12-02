import { PitchListener, type ListenerOptions, type MicNote } from './listener.js';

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

/** Runs in the audio thread: passes the microphone's samples to the page in batches, with their time. */
const TAP = `
class PianomgMicTap extends AudioWorkletProcessor {
  constructor() { super(); this.batch = new Float32Array(512); this.filled = 0; this.start = 0; }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    if (this.filled === 0) this.start = currentTime;
    this.batch.set(input, this.filled);
    this.filled += input.length;
    if (this.filled >= 512) {
      this.port.postMessage({ samples: this.batch, time: this.start });
      this.batch = new Float32Array(512);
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
    const deliver = (samples: Float32Array, time: number) => mic?.receive(samples, time);
    const nodes: AudioNode[] = [source, silent];
    try {
      const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const tap = new AudioWorkletNode(context, 'pianomg-mic-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      tap.port.onmessage = (event: MessageEvent<{ samples: Float32Array; time: number }>) => deliver(event.data.samples, event.data.time);
      source.connect(tap).connect(silent);
      nodes.push(tap);
    } catch {
      // Older browsers, or pages that may not load worklets: the older, main-thread way.
      const processor = context.createScriptProcessor(1024, 1, 1);
      processor.onaudioprocess = (event) => deliver(new Float32Array(event.inputBuffer.getChannelData(0)), event.playbackTime - 1024 / context.sampleRate);
      source.connect(processor).connect(silent);
      nodes.push(processor);
    }
    mic = new MicInput(context, stream, nodes, !options.audioContext, options);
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
   * so the speaker isn't taken for the learner. Headphones avoid the problem altogether.
   */
  suppress(midis: Iterable<number>, seconds: number): void {
    this.listener.suppress(midis, this.context.currentTime + seconds);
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
    for (const track of this.stream.getTracks()) track.stop();
    if (this.ownsContext) void this.context.close().catch(() => undefined);
    for (const set of Object.values(this.listeners)) set.clear();
  }

  private receive(samples: Float32Array, contextTime: number) {
    const notes = this.listener.push(samples, contextTime);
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
