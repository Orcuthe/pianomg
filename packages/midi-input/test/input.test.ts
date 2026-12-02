import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ComputerKeyboard,
  MidiInput,
  NoteSource,
  ScreenKeyboard,
  estimateLatency,
  parseMidiMessage,
  type ChordEvent,
  type MidiDevice,
  type NoteEvent,
  type PedalEvent,
} from '../src/index.js';

describe('MIDI messages', () => {
  it('reads note-on, note-off and the sustain pedal', () => {
    expect(parseMidiMessage([0x90, 60, 127])).toEqual({ kind: 'note', on: true, midi: 60, velocity: 1, channel: 1 });
    expect(parseMidiMessage([0x91, 64, 0])).toMatchObject({ kind: 'note', on: false, midi: 64, channel: 2 });
    expect(parseMidiMessage([0x80, 60, 40])).toMatchObject({ kind: 'note', on: false, velocity: 0 });
    expect(parseMidiMessage([0xb0, 64, 127])).toEqual({ kind: 'pedal', down: true, channel: 1 });
    expect(parseMidiMessage([0xb0, 64, 10])).toMatchObject({ down: false });
  });

  it('ignores everything else', () => {
    expect(parseMidiMessage([0xf8])).toBeNull(); // clock
    expect(parseMidiMessage([0xb0, 7, 100])).toBeNull(); // volume
    expect(parseMidiMessage([0xe0, 0, 64])).toBeNull(); // pitch bend
  });
});

describe('note sources', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('tracks held keys and corrects for latency', () => {
    const src = new NoteSource('test');
    src.latency = 0.05;
    const notes: NoteEvent[] = [];
    src.on('note', (n) => notes.push(n));
    src.press(60, 0.8, 10);
    src.press(64, 0.8, 10.01);
    expect(src.held).toEqual([60, 64]);
    src.release(60, 10.5);
    expect(src.held).toEqual([64]);
    expect(notes.map((n) => [n.type, n.midi, +n.time.toFixed(3)])).toEqual([
      ['on', 60, 9.95],
      ['on', 64, 9.96],
      ['off', 60, 10.45],
    ]);
    expect(notes[0]).toMatchObject({ source: 'test', confidence: 1, velocity: 0.8 });
  });

  it('groups notes struck together into a chord', () => {
    const src = new NoteSource('test');
    const chords: ChordEvent[] = [];
    src.on('chord', (c) => chords.push(c));
    src.press(60, 0.7, 1.0);
    src.press(64, 0.7, 1.02);
    src.press(67, 0.7, 1.03);
    vi.advanceTimersByTime(50);
    src.press(72, 0.7, 2.0);
    vi.advanceTimersByTime(50);
    expect(chords.map((c) => c.notes.map((n) => n.midi))).toEqual([[60, 64, 67], [72]]);
    expect(chords[0]!.time).toBe(1.0);
  });
});

describe('Web MIDI', () => {
  function fakeAccess() {
    const port = { id: 'p1', name: 'Digital Piano', manufacturer: 'Acme', state: 'connected' as 'connected' | 'disconnected', onmidimessage: null as null | ((e: { data: Uint8Array | null; timeStamp: number }) => void) };
    const access = { inputs: { forEach: (cb: (p: typeof port) => void) => cb(port) }, onstatechange: null as null | ((e: unknown) => void) };
    return { port, access };
  }

  it('turns keyboard messages into notes and pedal events', () => {
    const { port, access } = fakeAccess();
    const input = MidiInput.fromAccess(access);
    const notes: NoteEvent[] = [];
    const pedals: PedalEvent[] = [];
    input.on('note', (n) => notes.push(n));
    input.on('pedal', (p) => pedals.push(p));
    port.onmidimessage!({ data: new Uint8Array([0x90, 60, 100]), timeStamp: 1500 });
    port.onmidimessage!({ data: new Uint8Array([0xb0, 64, 127]), timeStamp: 1600 });
    port.onmidimessage!({ data: new Uint8Array([0x90, 60, 0]), timeStamp: 2000 });
    expect(notes.map((n) => [n.type, n.midi, n.time, n.source, n.deviceId])).toEqual([
      ['on', 60, 1.5, 'midi', 'p1'],
      ['off', 60, 2, 'midi', 'p1'],
    ]);
    expect(pedals).toEqual([{ down: true, time: 1.6, source: 'midi' }]);
    expect(input.devices).toEqual([{ id: 'p1', name: 'Digital Piano', manufacturer: 'Acme', connected: true }]);
  });

  it('notices unplugging and lets go of held keys', () => {
    const { port, access } = fakeAccess();
    const input = MidiInput.fromAccess(access);
    const changes: MidiDevice[][] = [];
    input.on('devicechange', (d) => changes.push(d));
    port.onmidimessage!({ data: new Uint8Array([0x90, 62, 100]), timeStamp: 1000 });
    expect(input.held).toEqual([62]);
    port.state = 'disconnected';
    access.onstatechange!({});
    expect(input.held).toEqual([]);
    expect(changes.at(-1)).toEqual([{ id: 'p1', name: 'Digital Piano', manufacturer: 'Acme', connected: false }]);
    expect(port.onmidimessage).toBeNull();
  });

  it('explains when the browser has no Web MIDI', async () => {
    await expect(MidiInput.request()).rejects.toMatchObject({ reason: 'unsupported' });
  });
});

describe('computer keyboard', () => {
  it('plays notes from letter keys and moves octaves with Z and X', () => {
    const keys = new ComputerKeyboard(window);
    const notes: NoteEvent[] = [];
    keys.on('note', (n) => notes.push(n));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', repeat: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    expect(notes.map((n) => [n.type, n.midi])).toEqual([
      ['on', 60],
      ['off', 60],
      ['on', 73],
    ]);
    expect(notes[0]!.source).toBe('keyboard');
    keys.dispose();
  });

  it('stays quiet while typing in a box', () => {
    const keys = new ComputerKeyboard(window);
    const notes: NoteEvent[] = [];
    keys.on('note', (n) => notes.push(n));
    const box = document.createElement('input');
    document.body.append(box);
    box.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true }));
    expect(notes).toHaveLength(0);
    keys.dispose();
  });
});

describe('screen keyboard', () => {
  it('plays the key under a finger and follows a slide', () => {
    const el = document.createElement('div');
    document.body.append(el);
    // Ten 10-pixel keys from middle C.
    const screen = new ScreenKeyboard(el, (x) => (x >= 0 && x < 100 ? 60 + Math.floor(x / 10) : null));
    const notes: NoteEvent[] = [];
    screen.on('note', (n) => notes.push(n));
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 5, clientY: 5 }));
    el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 25, clientY: 5 }));
    el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 25, clientY: 5 }));
    expect(notes.map((n) => [n.type, n.midi])).toEqual([
      ['on', 60],
      ['off', 60],
      ['on', 62],
      ['off', 62],
    ]);
    screen.dispose();
  });
});

describe('latency', () => {
  it('finds the typical delay between clicks and taps', () => {
    const clicks = [1, 2, 3, 4, 5, 6];
    const taps = [1.08, 2.12, 3.09, 4.1, 6.11]; // one click missed
    expect(estimateLatency(clicks, taps)).toBeCloseTo(0.1, 3);
  });

  it('ignores stray taps and needs enough of them', () => {
    expect(estimateLatency([1, 2, 3, 4], [1.05, 1.5, 2.05, 3.05, 4.05])).toBeCloseTo(0.05);
    expect(estimateLatency([1, 2, 3, 4], [1.05, 2.05])).toBeNull();
  });
});
