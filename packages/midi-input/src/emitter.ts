import type { ChordEvent, InputEvents, Listener, NoteEvent } from './types.js';

/**
 * The shared plumbing of every input: listeners, the keys held down, chord grouping and latency.
 * `MidiInput`, `ComputerKeyboard` and `ScreenKeyboard` all build on it.
 */
export class NoteSource {
  /** Seconds taken off every event's time, to make up for the input's delay. Set it from `estimateLatency`. */
  latency = 0;
  /** Note-ons closer together than this, in seconds, count as one chord. Default 0.04. */
  chordWindow = 0.04;

  private readonly listeners: { [K in keyof InputEvents]: Set<Listener<InputEvents[K]>> } = {
    note: new Set(),
    pedal: new Set(),
    chord: new Set(),
    devicechange: new Set(),
  };
  private readonly down = new Map<number, NoteEvent>();
  private pending: NoteEvent[] = [];
  private chordTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly source: string) {}

  on<K extends keyof InputEvents>(event: K, listener: Listener<InputEvents[K]>): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  /** The keys held down right now, as MIDI numbers. */
  get held(): number[] {
    return [...this.down.keys()].sort((a, b) => a - b);
  }

  /** Feed a key press or release. Inputs call this; tests and custom inputs can too. */
  press(midi: number, velocity = 0.7, time = now(), extra: Partial<NoteEvent> = {}): void {
    const event: NoteEvent = {
      type: 'on',
      midi,
      velocity,
      time: time - this.latency,
      source: this.source,
      confidence: 1,
      ...extra,
    };
    this.down.set(midi, event);
    this.emit('note', event);
    this.groupChord(event);
  }

  release(midi: number, time = now(), extra: Partial<NoteEvent> = {}): void {
    if (!this.down.delete(midi)) return;
    this.emit('note', { type: 'off', midi, velocity: 0, time: time - this.latency, source: this.source, confidence: 1, ...extra });
  }

  /** Release every held key, for example when a device is unplugged or the page is hidden. */
  releaseAll(time = now()): void {
    for (const midi of [...this.down.keys()]) this.release(midi, time);
  }

  dispose(): void {
    clearTimeout(this.chordTimer);
    this.flushChord();
    for (const set of Object.values(this.listeners)) set.clear();
    this.down.clear();
  }

  protected emit<K extends keyof InputEvents>(event: K, value: InputEvents[K]): void {
    for (const listener of this.listeners[event]) listener(value);
  }

  private groupChord(event: NoteEvent) {
    const first = this.pending[0];
    if (first && event.time - first.time > this.chordWindow) this.flushChord();
    this.pending.push(event);
    clearTimeout(this.chordTimer);
    this.chordTimer = setTimeout(() => this.flushChord(), this.chordWindow * 1000);
  }

  private flushChord() {
    if (this.pending.length === 0) return;
    const chord: ChordEvent = { notes: this.pending, time: this.pending[0]!.time };
    this.pending = [];
    this.emit('chord', chord);
  }
}

/** The page clock in seconds. Web MIDI and DOM events use the same one. */
export function now(): number {
  return (globalThis.performance?.now() ?? Date.now()) / 1000;
}
