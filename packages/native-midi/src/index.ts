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
  /** True for a Bluetooth piano. */
  bluetooth?: boolean;
}

/** What this tablet can do, to decide what to offer and to explain what's missing. */
export interface MidiCapabilities {
  midi: boolean;
  bluetoothLe: boolean;
  /** Android's Bluetooth MIDI service is present: without it, Bluetooth pianos can't connect. */
  bluetoothMidi: boolean;
  bluetoothOn: boolean;
  /** Which permission a Bluetooth search needs: "Nearby devices" (Android 12+) or location (older). */
  permission: 'nearby' | 'location';
  permissionGranted: boolean;
  /** Location services are on (only needed for searching on Android 11 and earlier). */
  locationOn: boolean;
  maker: string;
  model: string;
  android: string;
  sdk: number;
}

/**
 * - `off`: no Bluetooth piano chosen, or not being looked for (MIDI isn't the input).
 * - `searching`: looking for any Bluetooth piano (the "Find my piano" button).
 * - `waiting`: looking for the remembered piano, to connect as soon as it's switched on.
 * - `connecting`, `connected`: as they say.
 */
export type BluetoothState = 'off' | 'searching' | 'waiting' | 'connecting' | 'connected';

/** What stands in the way, in the order the app checks: each has its own fix. */
export type BluetoothProblem = 'unsupported' | 'permission' | 'bluetoothOff' | 'locationOff' | 'scanFailed' | 'connectFailed' | 'heldElsewhere';

export interface BluetoothStatus {
  state: BluetoothState;
  problem: BluetoothProblem | null;
  /** The remembered piano, if one has been chosen. */
  piano?: { address: string; name: string };
  /** The piano is also paired in Android's Bluetooth settings, which often stops it connecting. */
  pairedInSettings?: boolean;
  /** Let go for another tablet: it won't reconnect by itself until `reconnect()` (Connect). */
  released?: boolean;
}

export interface FoundPiano {
  address: string;
  name: string;
  /** Signal strength in dBm: nearer zero is nearer (0 when already connected). */
  signal: number;
  /**
   * Listed by Android as connected to this tablet, not heard over the air (a connected piano stops
   * announcing itself). Choosing it shares the connection. If it is then heard announcing itself,
   * it's sent again with `connected: false`.
   */
  connected?: boolean;
  /** Who holds it when `connected`: this app, or another app on this tablet (PianOMG or KeyQuest). */
  heldBy?: 'thisApp' | 'anotherApp';
}

/** After forgetting: whether the piano's link really closed. */
export interface ForgetResult {
  /** The link closed: the piano is free for any tablet. */
  released: boolean;
  /** Android still lists the piano for MIDI (another app on this tablet holds it). */
  listed: boolean;
  link: string;
}

/**
 * The Bluetooth check: what the app thinks, what Android says, and what has actually come from the
 * piano. `checkPiano()` takes up to five seconds when this tablet isn't linked, to listen for the
 * piano advertising itself as free.
 */
export interface PianoCheck {
  /** The tablet's own name from its settings (or its model), to tell tablets in one house apart. */
  tablet: string;
  maker: string;
  model: string;
  android: string;
  /** "KeyQuest" or "PianOMG". */
  app: string;
  bluetoothOn: boolean;
  /** What stands in the way of a Bluetooth search, if anything. */
  blocker: BluetoothProblem | null;
  /** What the app believes. */
  state: BluetoothState;
  problem: BluetoothProblem | null;
  /** The app is in the background (it lets the piano go after a minute there). */
  inBackground: boolean;
  /** Let go for another tablet on purpose (it won't reconnect until Connect). */
  released?: boolean;
  piano?: { address: string; name: string };
  /** This app holds a connection to the piano. */
  holding: boolean;
  /** Android's MIDI service lists the piano (some app on this tablet has it). */
  listed: boolean;
  /** The Bluetooth link itself, as Android sees it. */
  link: 'connected' | 'connecting' | 'disconnecting' | 'disconnected' | 'unknown';
  /** Ports open for listening to the piano. */
  ports: number;
  /** Seconds since this app connected, or -1. */
  connectedSeconds: number;
  /** Bytes and notes received from the piano since connecting. */
  bytes: number;
  notes: number;
  /** Seconds since anything arrived from the piano, or -1 if nothing has. */
  lastMessageSecondsAgo: number;
  pairedInSettings: boolean;
  /** Other Bluetooth MIDI devices connected to this tablet. */
  otherBluetoothMidi: number;
  /** Only when this tablet isn't linked: heard advertising, so it's on and free. */
  advertising?: boolean;
  /** Signal strength when heard, in dBm. */
  signal?: number;
  /** The listen failed with this Android error code. */
  listenFailed?: number;
}

export interface NativeMidiPlugin {
  start(): Promise<{ devices: NativeMidiDevice[] }>;
  stop(): Promise<void>;
  capabilities(): Promise<MidiCapabilities>;
  /** Search for Bluetooth pianos for 15 seconds ("found" events, then "searchDone"). Rejects with the problem's name. */
  findPianos(): Promise<void>;
  stopFinding(): Promise<void>;
  /** Connect this piano, remember it, and reconnect it whenever MIDI is the input and it's switched on. */
  useBluetoothPiano(options: { address: string; name: string }): Promise<void>;
  /** Let go of the piano, forget it, and say (after about 2.5 s) whether its link really closed. */
  forgetBluetoothPiano(): Promise<ForgetResult>;
  /**
   * Let go of the piano for another tablet, still remembering it: no reconnecting by itself until
   * `reconnect()`. Says (after about 2.5 s) whether its link really closed.
   */
  releasePiano(): Promise<ForgetResult>;
  reconnect(): Promise<void>;
  bluetoothStatus(): Promise<BluetoothStatus>;
  /** Ask Android to switch Bluetooth on. */
  enableBluetooth(): Promise<{ on: boolean }>;
  openSettings(options: { which: 'bluetooth' | 'location' | 'app' }): Promise<void>;
  /** The Bluetooth check (see `PianoCheck`). */
  checkPiano(): Promise<PianoCheck>;
  /** The status and a log of recent Bluetooth steps (kept between runs, newest last), for the compatibility report. */
  report(): Promise<BluetoothStatus & { log: string[] }>;
  /** Where the app's sound is going (see `AudioOutput`). */
  audioOutput(): Promise<AudioOutput>;
  /** Open Android's share sheet with this text (email, messages…), to send the Bluetooth check and log. */
  shareText(options: { text: string; title?: string }): Promise<void>;
  addListener(event: 'message', listener: (m: { deviceId: string; data: number[] }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'devices', listener: (d: { devices: NativeMidiDevice[] }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'bluetooth', listener: (s: BluetoothStatus) => void): Promise<PluginListenerHandle>;
  /** Headphones or a speaker plugged in, connected or taken away. */
  addListener(event: 'audioOutput', listener: (o: AudioOutput) => void): Promise<PluginListenerHandle>;
  addListener(event: 'found', listener: (p: FoundPiano) => void): Promise<PluginListenerHandle>;
  /** `heard`: pianos heard announcing themselves, as opposed to listed as already connected. */
  addListener(event: 'searchDone', listener: (r: { pianos: number; heard?: number; others: number }) => void): Promise<PluginListenerHandle>;
}

/**
 * Where the sound goes. `route`: the tablet's own `speaker`, `headphones` (wired, USB, or Bluetooth ones that
 * say they're headphones), or `external` (a Bluetooth or HDMI speaker, or Bluetooth that doesn't say what it
 * is). `type` is how it's connected; `name` is the device's own name, if it has one.
 */
export interface AudioOutput {
  route: 'speaker' | 'headphones' | 'external' | 'unknown';
  type: 'builtin' | 'wired' | 'usb' | 'bluetooth' | 'line' | 'other' | 'unknown';
  name?: string;
}

/** The native plug-in itself (only usable where `nativeMidiAvailable()`). */
export const NativeMidi = registerPlugin<NativeMidiPlugin>('NativeMidi');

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
