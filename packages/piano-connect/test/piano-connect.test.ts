import { beforeAll, describe, expect, it } from 'vitest';
import type { BluetoothStatus, MidiCapabilities, NativeMidiPlugin, PianoCheck } from '@pianomg/native-midi';
import { bluetoothAdvice, compatibilityReport, definePianoConnect, handoverButton, inputIndicator, nothingFoundAdvice, PianoConnectElement } from '../src/index.js';

const CAPS: MidiCapabilities = {
  midi: true,
  bluetoothLe: true,
  bluetoothMidi: true,
  bluetoothOn: true,
  permission: 'nearby',
  permissionGranted: true,
  locationOn: true,
  maker: 'Xiaomi',
  model: 'Redmi Pad',
  android: '14',
  sdk: 34,
};

/** A stand-in for the Android plug-in: records calls and lets the test fire its events. */
function fakeTablet(caps: Partial<MidiCapabilities> = {}, opts: { findFails?: string } = {}) {
  const listeners: Record<string, Array<(v: never) => void>> = {};
  let status: BluetoothStatus = { state: 'off', problem: null };
  const calls: string[] = [];
  const fire = (event: string, value: unknown) => {
    for (const l of listeners[event] ?? []) l(value as never);
  };
  const plugin = {
    calls,
    fire,
    setStatus(s: BluetoothStatus) {
      status = s;
      fire('bluetooth', s);
    },
    async capabilities() {
      return { ...CAPS, ...caps };
    },
    async bluetoothStatus() {
      return status;
    },
    async findPianos() {
      calls.push('find');
      if (opts.findFails) throw Object.assign(new Error(opts.findFails), { code: opts.findFails });
      plugin.setStatus({ ...status, state: 'searching', problem: null });
    },
    async stopFinding() {
      calls.push('stop');
    },
    async useBluetoothPiano(p: { address: string; name: string }) {
      calls.push(`use ${p.name}`);
      plugin.setStatus({ state: 'connected', problem: null, piano: p });
    },
    forgetReleases: true,
    async releasePiano() {
      calls.push('letGo');
      plugin.setStatus({ ...status, state: 'off', problem: null, released: true });
      return { released: plugin.forgetReleases, listed: !plugin.forgetReleases, link: plugin.forgetReleases ? 'disconnected' : 'connected' };
    },
    async forgetBluetoothPiano() {
      calls.push('forget');
      status = { state: 'off', problem: null };
      return { released: plugin.forgetReleases, listed: !plugin.forgetReleases, link: plugin.forgetReleases ? 'disconnected' : 'connected' };
    },
    async reconnect() {
      calls.push('reconnect');
      if (status.released) plugin.setStatus({ ...status, state: 'connected', problem: null, released: false });
    },
    async enableBluetooth() {
      calls.push('enable');
      return { on: true };
    },
    async openSettings(o: { which: string }) {
      calls.push(`settings ${o.which}`);
    },
    check: null as PianoCheck | null,
    async checkPiano() {
      calls.push('check');
      return plugin.check!;
    },
    async report() {
      return { ...status, log: ['12:00:00  Searching for Bluetooth pianos…'] };
    },
    async addListener(event: string, l: (v: never) => void) {
      (listeners[event] ??= []).push(l);
      return { remove: async () => void listeners[event]!.splice(listeners[event]!.indexOf(l), 1) };
    },
  };
  return plugin;
}

async function panelWith(plugin: ReturnType<typeof fakeTablet> | null) {
  const panel = document.createElement('pianomg-piano-connect') as PianoConnectElement;
  panel.plugin = plugin as unknown as NativeMidiPlugin;
  document.body.replaceChildren(panel);
  await new Promise((r) => setTimeout(r, 0));
  await panel.refresh();
  return panel;
}

const buttons = (panel: HTMLElement) => [...panel.querySelectorAll('button')].map((b) => b.textContent);
const click = async (panel: HTMLElement, label: string) => {
  const b = [...panel.querySelectorAll('button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`No "${label}" button: ${buttons(panel).join(', ')}`);
  b.click();
  await new Promise((r) => setTimeout(r, 0));
};

beforeAll(() => definePianoConnect());

describe('the indicator on the main page', () => {
  it('names the input, and the piano when one is connected', () => {
    expect(inputIndicator('none')).toEqual({ text: 'Input: none', ok: true });
    expect(inputIndicator('mic').text).toBe('Input: microphone');
    expect(inputIndicator('midi', [{ id: '1', name: 'FP-10', manufacturer: 'Roland', bluetooth: true }])).toEqual({
      text: 'Input: FP-10 (Bluetooth) ✓',
      ok: true,
    });
  });

  it('says when it is still looking for the Bluetooth piano, and when nothing is connected', () => {
    const waiting: BluetoothStatus = { state: 'waiting', problem: null, piano: { address: 'A', name: 'FP-10' } };
    expect(inputIndicator('midi', [], waiting)).toEqual({ text: 'Input: looking for FP-10…', ok: false });
    expect(inputIndicator('midi', [], { ...waiting, problem: 'bluetoothOff' }).text).toBe('Input: no piano connected');
  });
});

describe('advice', () => {
  it('has a one-tap fix for each problem the person can fix', () => {
    expect(bluetoothAdvice('bluetoothOff').fixes.map((f) => f.action)).toEqual(['enableBluetooth']);
    expect(bluetoothAdvice('locationOff').fixes.map((f) => f.action)).toEqual(['locationSettings']);
    expect(bluetoothAdvice('permission', {}, { permission: 'location' }).text).toMatch(/never uses your location/);
    expect(bluetoothAdvice('unsupported').fixes).toEqual([]);
  });

  it('points at the tablet’s Bluetooth settings when an old pairing is in the way', () => {
    const a = bluetoothAdvice('connectFailed', { piano: { address: 'A', name: 'FP-10' }, pairedInSettings: true });
    expect(a.text).toMatch(/paired in the tablet’s Bluetooth settings/);
    expect(a.fixes.map((f) => f.action)).toEqual(['reconnect', 'bluetoothSettings']);
  });

  it('tells "no piano" apart from "Bluetooth sees nothing"', () => {
    expect(nothingFoundAdvice(0)).toMatch(/couldn’t see any Bluetooth devices/);
    expect(nothingFoundAdvice(4)).toMatch(/can see 4 other Bluetooth devices/);
  });
});

describe('the piano panel', () => {
  it('in a browser, explains USB and Bluetooth without offering a search', async () => {
    const panel = await panelWith(null);
    expect(panel.textContent).toMatch(/Chrome or Edge/);
    expect(panel.textContent).toMatch(/use the app instead/);
    expect(buttons(panel)).toEqual([]);
  });

  it('finds a piano, connects it with one tap and reports the change', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    const changes: unknown[] = [];
    panel.addEventListener('change', (e) => changes.push((e as CustomEvent).detail));
    expect(panel.querySelector('details')!.open).toBe(true); // the checklist shows before the first search
    await click(panel, 'Find my piano');
    expect(panel.textContent).toMatch(/Searching/);
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: -50 });
    await click(panel, 'Use FP-10');
    expect(tablet.calls).toEqual(['find', 'use FP-10']);
    expect(panel.textContent).toMatch(/FP-10: connected ✓/);
    expect(buttons(panel)).toEqual(['Let go of the piano', 'Bluetooth check', 'Find a different piano', 'Forget this piano']);
    expect(changes.length).toBeGreaterThan(0);
  });

  it('runs the Bluetooth check: catches a stale "connected", then confirms a working one with a key press', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: -50 });
    await click(panel, 'Use FP-10');
    const facts: PianoCheck = {
      tablet: 'Woody’s tablet', maker: 'Amazon', model: 'KFTRWI', android: '11', app: 'KeyQuest', bluetoothOn: true, blocker: null,
      state: 'connected', problem: null, inBackground: false, piano: { address: 'AA:BB', name: 'FP-10' }, holding: true, listed: false,
      link: 'disconnected', ports: 1, connectedSeconds: 300, bytes: 0, notes: 0, lastMessageSecondsAgo: -1, pairedInSettings: false,
      otherBluetoothMidi: 0, advertising: false,
    };
    tablet.check = facts;
    await click(panel, 'Bluetooth check');
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.textContent).toMatch(/says it’s connected to FP-10, but Android says the link has gone/);
    expect(panel.textContent).toMatch(/Woody’s tablet/);
    await click(panel, 'Reconnect');
    expect(tablet.calls).toContain('reconnect');

    tablet.check = { ...facts, link: 'connected', listed: true };
    await click(panel, 'Bluetooth check');
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.textContent).toMatch(/press any key/);
    tablet.fire('message', { deviceId: '1', data: [0x90, 60, 80] });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.textContent).toMatch(/Working: this tablet is connected to FP-10 and heard your key/);
  });

  it('lets go of the piano for another tablet, then connects again with one tap', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: -50 });
    await click(panel, 'Use FP-10');
    await click(panel, 'Let go of the piano');
    await new Promise((r) => setTimeout(r, 0));
    expect(tablet.calls).toContain('letGo');
    expect(panel.textContent).toMatch(/FP-10 is free for another tablet/);
    expect(panel.textContent).toMatch(/let go, for another tablet/);
    expect(inputIndicator('midi', [], panel.bluetooth).text).toBe('Input: FP-10 let go · tap Connect');
    expect(handoverButton('midi', panel.bluetooth)).toEqual({ label: 'Connect FP-10', action: 'connect' });
    await click(panel, 'Connect FP-10');
    expect(tablet.calls).toContain('reconnect');
    expect(panel.textContent).toMatch(/FP-10: connected ✓/);
    expect(handoverButton('midi', panel.bluetooth)).toEqual({ label: 'Let go of the piano', action: 'letGo' });
  });

  it('offers a piano another app already has connected, to share it', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: 0, connected: true, heldBy: 'anotherApp' });
    await click(panel, 'Use FP-10 (connected to this tablet by another app)');
    expect(tablet.calls).toEqual(['find', 'use FP-10']);
  });

  it('offers a listed piano plainly once it is heard announcing itself (free after all)', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: 0, connected: true, heldBy: 'thisApp' });
    expect(buttons(panel)).toContain('Use FP-10 (already connected to this tablet)');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: -60, connected: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(buttons(panel)).toContain('Use FP-10');
    expect(buttons(panel)).not.toContain('Use FP-10 (already connected to this tablet)');
  });

  it('says whether forgetting really let the piano go', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: -50 });
    await click(panel, 'Use FP-10');
    await click(panel, 'Forget this piano');
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.textContent).toMatch(/Forgotten\. FP-10 is free/);

    await click(panel, 'Find my piano');
    tablet.fire('found', { address: 'AA:BB', name: 'FP-10', signal: -50 });
    await click(panel, 'Use FP-10');
    tablet.forgetReleases = false;
    await click(panel, 'Forget this piano');
    await new Promise((r) => setTimeout(r, 0));
    expect(panel.textContent).toMatch(/still connected to this tablet, so another app on it/);
  });

  it('explains an empty search', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    tablet.setStatus({ state: 'off', problem: null });
    tablet.fire('searchDone', { pianos: 0, others: 3 });
    expect(panel.textContent).toMatch(/can see 3 other Bluetooth devices/);
    expect(buttons(panel)).toContain('Search again');
  });

  it('offers to switch Bluetooth on when it is off, then searches', async () => {
    const tablet = fakeTablet({ bluetoothOn: false }, { findFails: 'bluetoothOff' });
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    expect(panel.textContent).toMatch(/Bluetooth is switched off/);
    await click(panel, 'Switch Bluetooth on');
    expect(tablet.calls).toEqual(['find', 'enable', 'find']);
  });

  it('sends older tablets to the Location settings', async () => {
    const tablet = fakeTablet({ permission: 'location', locationOn: false, sdk: 30 }, { findFails: 'locationOff' });
    const panel = await panelWith(tablet);
    await click(panel, 'Find my piano');
    await click(panel, 'Open Location settings');
    expect(tablet.calls).toContain('settings location');
  });

  it('says plainly when the tablet can’t do Bluetooth pianos', async () => {
    const panel = await panelWith(fakeTablet({ bluetoothMidi: false }));
    expect(panel.textContent).toMatch(/doesn’t support Bluetooth pianos/);
    expect(buttons(panel)).toEqual([]);
  });

  it('offers Reconnect while the remembered piano is away', async () => {
    const tablet = fakeTablet();
    const panel = await panelWith(tablet);
    tablet.setStatus({ state: 'waiting', problem: null, piano: { address: 'AA:BB', name: 'FP-10' } });
    expect(panel.textContent).toMatch(/waiting for it to be switched on/);
    await click(panel, 'Reconnect');
    expect(tablet.calls).toEqual(['reconnect']);
  });
});

describe('the compatibility report', () => {
  it('lists what the tablet can do and the recent Bluetooth steps', async () => {
    const text = await compatibilityReport({ app: 'KeyQuest', lines: ['Input: Digital piano (MIDI)'], plugin: fakeTablet() as unknown as NativeMidiPlugin });
    expect(text).toMatch(/KeyQuest compatibility report/);
    expect(text).toMatch(/Tablet: Xiaomi Redmi Pad, Android 14/);
    expect(text).toMatch(/Bluetooth MIDI service: yes/);
    expect(text).toMatch(/Searching for Bluetooth pianos/);
  });
});
