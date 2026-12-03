import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Digital pianos inside the Android app. The app's WebView has no Web MIDI, so a small native
 * plug-in (NativeMidiPlugin.java, over android.media.midi) passes the piano's messages up.
 * `nativeMidiAccess()` dresses them as a Web MIDI `MIDIAccess`, so `MidiInput.fromAccess()` treats
 * the piano exactly as it does in Chrome.
 */

export interface NativeMidiDevice {
  id: string;
  name: string;
  manufacturer: string;
}

export interface NativeMidiPlugin {
  start(): Promise<{ devices: NativeMidiDevice[] }>;
  stop(): Promise<void>;
  addListener(event: 'message', listener: (m: { deviceId: string; data: number[] }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'devices', listener: (d: { devices: NativeMidiDevice[] }) => void): Promise<PluginListenerHandle>;
}

const NativeMidi = registerPlugin<NativeMidiPlugin>('NativeMidi');

/** True inside the Android app, where the native MIDI plug-in is built in. */
export function nativeMidiAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('NativeMidi');
}

interface Port {
  id: string;
  name: string | null;
  manufacturer: string | null;
  state: 'connected' | 'disconnected';
  onmidimessage: ((event: { data: Uint8Array | null; timeStamp: number }) => void) | null;
}

export interface NativeMidiAccess {
  inputs: { forEach(cb: (port: Port) => void): void };
  onstatechange: ((event: unknown) => void) | null;
  /** Stop listening to the plug-in. */
  close(): Promise<void>;
}

/** Start the native plug-in and return a Web-MIDI-shaped view of it. */
export async function nativeMidiAccess(plugin: NativeMidiPlugin = NativeMidi): Promise<NativeMidiAccess> {
  const ports = new Map<string, Port>();
  const access: NativeMidiAccess = {
    inputs: { forEach: (cb) => ports.forEach((port) => cb(port)) },
    onstatechange: null,
    close: async () => {
      for (const handle of handles) await handle.remove();
      await plugin.stop();
    },
  };

  const update = (devices: NativeMidiDevice[]) => {
    const present = new Set(devices.map((d) => d.id));
    for (const d of devices) {
      const port = ports.get(d.id);
      if (port) port.state = 'connected';
      else ports.set(d.id, { id: d.id, name: d.name, manufacturer: d.manufacturer, state: 'connected', onmidimessage: null });
    }
    for (const port of ports.values()) if (!present.has(port.id)) port.state = 'disconnected';
    access.onstatechange?.({});
  };

  const handles = [
    await plugin.addListener('message', ({ deviceId, data }) => {
      // Stamped on arrival, on the page's clock, like Web MIDI's event.timeStamp.
      ports.get(deviceId)?.onmidimessage?.({ data: Uint8Array.from(data), timeStamp: performance.now() });
    }),
    await plugin.addListener('devices', ({ devices }) => update(devices)),
  ];
  const { devices } = await plugin.start();
  update(devices);
  return access;
}
