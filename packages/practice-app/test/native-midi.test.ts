import { describe, expect, it } from 'vitest';
import { MidiInput, type NoteEvent } from '@pianomg/midi-input';
import { nativeMidiAccess, type NativeMidiDevice, type NativeMidiPlugin } from '../src/native-midi.js';

function fakePlugin(devices: NativeMidiDevice[]) {
  const listeners: Record<string, Array<(v: never) => void>> = { message: [], devices: [] };
  const plugin = {
    stopped: false,
    async start() {
      return { devices };
    },
    async stop() {
      plugin.stopped = true;
    },
    async addListener(event: string, listener: (v: never) => void) {
      listeners[event]!.push(listener);
      return { remove: async () => void listeners[event]!.splice(listeners[event]!.indexOf(listener), 1) };
    },
    fire(event: string, value: unknown) {
      for (const l of listeners[event]!) l(value as never);
    },
  };
  return plugin;
}

describe('native MIDI in the Android app', () => {
  it('turns the plug-in into notes, like Web MIDI', async () => {
    const plugin = fakePlugin([{ id: '7', name: 'FP-10', manufacturer: 'Roland' }]);
    const access = await nativeMidiAccess(plugin as unknown as NativeMidiPlugin);
    const input = MidiInput.fromAccess(access);
    expect(input.devices).toEqual([{ id: '7', name: 'FP-10', manufacturer: 'Roland', connected: true }]);

    const notes: NoteEvent[] = [];
    input.on('note', (n) => notes.push(n));
    plugin.fire('message', { deviceId: '7', data: [0x90, 60, 100] });
    plugin.fire('message', { deviceId: '7', data: [0x80, 60, 0] });
    expect(notes.map((n) => [n.type, n.midi, n.deviceId])).toEqual([
      ['on', 60, '7'],
      ['off', 60, '7'],
    ]);
  });

  it('notices a piano plugged in and out', async () => {
    const plugin = fakePlugin([]);
    const input = MidiInput.fromAccess(await nativeMidiAccess(plugin as unknown as NativeMidiPlugin));
    const seen: boolean[][] = [];
    input.on('devicechange', (d) => seen.push(d.map((x) => x.connected)));
    plugin.fire('devices', { devices: [{ id: '3', name: 'P-45', manufacturer: 'Yamaha' }] });
    plugin.fire('devices', { devices: [] });
    expect(seen).toEqual([[true], [false]]);
  });

  it('stops the plug-in when closed', async () => {
    const plugin = fakePlugin([]);
    const access = await nativeMidiAccess(plugin as unknown as NativeMidiPlugin);
    await access.close();
    expect(plugin.stopped).toBe(true);
  });
});
