import { NoteSource, now } from './emitter.js';
import { parseMidiMessage } from './parse.js';
import type { MidiDevice } from './types.js';

/** Thrown when Web MIDI is missing or the person says no. `reason` says which. */
export class MidiAccessError extends Error {
  override name = 'MidiAccessError';
  constructor(
    message: string,
    readonly reason: 'unsupported' | 'denied',
  ) {
    super(message);
  }
}

// Minimal Web MIDI types, so the package builds without DOM MIDI typings.
interface MidiMessageEventLike {
  data: Uint8Array | null;
  timeStamp: number;
}
interface MidiPortLike {
  id: string;
  name: string | null;
  manufacturer: string | null;
  state: 'connected' | 'disconnected';
  onmidimessage: ((event: MidiMessageEventLike) => void) | null;
}
interface MidiAccessLike {
  inputs: { forEach(cb: (port: MidiPortLike) => void): void };
  onstatechange: ((event: unknown) => void) | null;
}

/**
 * A digital piano over Web MIDI, by USB cable or Bluetooth. Listens to every connected
 * keyboard, and notices when one is plugged in or out.
 *
 * Web MIDI works in Chrome, Edge and Opera on desktop and Android, but not in Safari or
 * inside an Android WebView: there, feed notes from a native plug-in with `press()` and `release()`.
 */
export class MidiInput extends NoteSource {
  private access: MidiAccessLike | undefined;
  private watched = new Map<string, MidiPortLike>();
  private _devices: MidiDevice[] = [];

  private constructor() {
    super('midi');
  }

  /** True when this browser offers Web MIDI. */
  static get supported(): boolean {
    return typeof navigator !== 'undefined' && typeof (navigator as { requestMIDIAccess?: unknown }).requestMIDIAccess === 'function';
  }

  /** Ask for access to MIDI keyboards. Browsers may show a permission prompt. */
  static async request(): Promise<MidiInput> {
    if (!MidiInput.supported) {
      throw new MidiAccessError('This browser cannot talk to MIDI keyboards. Try Chrome or Edge.', 'unsupported');
    }
    let access: MidiAccessLike;
    try {
      access = await (navigator as unknown as { requestMIDIAccess(o?: object): Promise<MidiAccessLike> }).requestMIDIAccess({ sysex: false });
    } catch {
      throw new MidiAccessError('Permission to use MIDI keyboards was refused.', 'denied');
    }
    return MidiInput.fromAccess(access);
  }

  /** Wrap an existing `MIDIAccess`, or a fake one in tests. */
  static fromAccess(access: MidiAccessLike): MidiInput {
    const input = new MidiInput();
    input.access = access;
    access.onstatechange = () => input.refreshPorts();
    input.refreshPorts();
    return input;
  }

  /** Keyboards seen so far, connected or not. */
  get devices(): MidiDevice[] {
    return this._devices.map((d) => ({ ...d }));
  }

  override dispose(): void {
    for (const port of this.watched.values()) port.onmidimessage = null;
    this.watched.clear();
    if (this.access) this.access.onstatechange = null;
    super.dispose();
  }

  private refreshPorts() {
    const seen = new Map<string, MidiDevice>();
    this.access?.inputs.forEach((port) => {
      const connected = port.state === 'connected';
      seen.set(port.id, { id: port.id, name: port.name ?? 'MIDI keyboard', manufacturer: port.manufacturer ?? '', connected });
      if (connected && !this.watched.has(port.id)) {
        port.onmidimessage = (event) => this.handle(port.id, event);
        this.watched.set(port.id, port);
      }
      if (!connected && this.watched.has(port.id)) {
        port.onmidimessage = null;
        this.watched.delete(port.id);
        // Keys held on an unplugged keyboard would otherwise stay down forever.
        this.releaseAll();
      }
    });
    const devices = [...seen.values()];
    const changed = JSON.stringify(devices) !== JSON.stringify(this._devices);
    this._devices = devices;
    if (changed) this.emit('devicechange', this.devices);
  }

  private handle(deviceId: string, event: MidiMessageEventLike) {
    if (!event.data) return;
    const message = parseMidiMessage(event.data);
    if (!message) return;
    const time = event.timeStamp ? event.timeStamp / 1000 : now();
    if (message.kind === 'pedal') {
      this.emit('pedal', { down: message.down, time: time - this.latency, source: this.source });
    } else if (message.on) {
      this.press(message.midi, message.velocity, time, { deviceId });
    } else {
      this.release(message.midi, time, { deviceId });
    }
  }
}

/** Letters on a computer keyboard laid out like piano keys: A S D F G H J K L ; are white keys, W E T Y U O P are black. */
export const KEY_LAYOUT: Readonly<Record<string, number>> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17,
};

/**
 * The computer keyboard as a small piano, for trying things without a real one.
 * A is the C set by `octaveStart` (middle C by default); Z and X move down and up an octave.
 */
export class ComputerKeyboard extends NoteSource {
  octaveStart: number;
  private readonly target: EventTarget;
  private readonly active = new Map<string, number>();
  private readonly onDown = (e: Event) => this.keyDown(e as KeyboardEvent);
  private readonly onUp = (e: Event) => this.keyUp(e as KeyboardEvent);
  private readonly onBlur = () => this.releaseAll();

  constructor(target: EventTarget = globalThis as unknown as EventTarget, options: { octaveStart?: number } = {}) {
    super('keyboard');
    this.target = target;
    this.octaveStart = options.octaveStart ?? 60;
    target.addEventListener('keydown', this.onDown);
    target.addEventListener('keyup', this.onUp);
    target.addEventListener('blur', this.onBlur);
  }

  override dispose(): void {
    this.target.removeEventListener('keydown', this.onDown);
    this.target.removeEventListener('keyup', this.onUp);
    this.target.removeEventListener('blur', this.onBlur);
    super.dispose();
  }

  private keyDown(e: KeyboardEvent) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
    if (e.code === 'KeyZ') return void (this.octaveStart = Math.max(24, this.octaveStart - 12));
    if (e.code === 'KeyX') return void (this.octaveStart = Math.min(96, this.octaveStart + 12));
    const offset = KEY_LAYOUT[e.code];
    if (offset === undefined || this.active.has(e.code)) return;
    const midi = this.octaveStart + offset;
    this.active.set(e.code, midi);
    this.press(midi, 0.7, e.timeStamp ? e.timeStamp / 1000 : now());
  }

  private keyUp(e: KeyboardEvent) {
    const midi = this.active.get(e.code);
    if (midi === undefined) return;
    this.active.delete(e.code);
    this.release(midi, e.timeStamp ? e.timeStamp / 1000 : now());
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const t = (e.composedPath?.()[0] ?? e.target) as { tagName?: string; isContentEditable?: boolean } | null;
  if (!t) return false;
  return t.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName ?? '');
}

/**
 * Taps and clicks on a drawn keyboard. Give it the element and a function that says which key is
 * under a point, such as one built from `@pianomg/piano-roll`'s `roll.keys()`. Sliding a finger plays each key it crosses.
 */
export class ScreenKeyboard extends NoteSource {
  private readonly pointers = new Map<number, number>();
  private readonly handlers: Array<[string, (e: Event) => void]>;

  constructor(
    private readonly element: HTMLElement,
    private readonly keyAt: (x: number, y: number) => number | null,
  ) {
    super('screen');
    const down = (e: Event) => this.pointerDown(e as PointerEvent);
    const move = (e: Event) => this.pointerMove(e as PointerEvent);
    const up = (e: Event) => this.pointerUp(e as PointerEvent);
    this.handlers = [
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', up],
      ['pointercancel', up],
      ['pointerleave', up],
    ];
    for (const [name, handler] of this.handlers) element.addEventListener(name, handler);
  }

  override dispose(): void {
    for (const [name, handler] of this.handlers) this.element.removeEventListener(name, handler);
    super.dispose();
  }

  private point(e: PointerEvent): number | null {
    const r = this.element.getBoundingClientRect();
    return this.keyAt(e.clientX - r.left, e.clientY - r.top);
  }

  private pointerDown(e: PointerEvent) {
    const midi = this.point(e);
    if (midi === null) return;
    e.preventDefault();
    this.element.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, midi);
    this.press(midi, 0.7, e.timeStamp ? e.timeStamp / 1000 : now());
  }

  private pointerMove(e: PointerEvent) {
    const current = this.pointers.get(e.pointerId);
    if (current === undefined) return;
    const midi = this.point(e);
    if (midi === current) return;
    const time = e.timeStamp ? e.timeStamp / 1000 : now();
    this.release(current, time);
    if (midi === null) return void this.pointers.delete(e.pointerId);
    this.pointers.set(e.pointerId, midi);
    this.press(midi, 0.7, time);
  }

  private pointerUp(e: PointerEvent) {
    const midi = this.pointers.get(e.pointerId);
    if (midi === undefined) return;
    this.pointers.delete(e.pointerId);
    this.release(midi, e.timeStamp ? e.timeStamp / 1000 : now());
  }
}
