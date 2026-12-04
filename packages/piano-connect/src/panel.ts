import type { PluginListenerHandle } from '@capacitor/core';
import {
  NativeMidi,
  nativeMidiAvailable,
  type BluetoothProblem,
  type BluetoothStatus,
  type FoundPiano,
  type MidiCapabilities,
  type NativeMidiDevice,
  type NativeMidiPlugin,
} from '@pianomg/native-midi';
import {
  BLUETOOTH_CHECKLIST,
  BLUETOOTH_TEXT_WEB,
  USB_TEXT_APP,
  USB_TEXT_WEB,
  bluetoothAdvice,
  nothingFoundAdvice,
  stillWaitingText,
  type FixAction,
} from './words.js';

const STILL_WAITING_MS = 20000;

const STYLES = `
pianomg-piano-connect{display:block}
.pc{display:flex;flex-direction:column;gap:12px}
.pc h4{margin:4px 0 2px;font-size:1em}
.pc p{margin:0}
.pc .pc-about{opacity:.8;font-size:.92em}
.pc .pc-now{font-weight:700}
.pc .pc-now.pc-ok::before{content:"✓ ";color:#1d9a52}
.pc .pc-advice{border-left:4px solid #e0a100;padding:8px 12px;border-radius:6px;background:color-mix(in srgb,currentColor 6%,transparent)}
.pc .pc-buttons{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.pc .pc-found{display:flex;flex-direction:column;gap:8px;align-items:flex-start;margin-top:8px}
.pc ol{margin:6px 0 0;padding-left:1.3em}
.pc ol li{margin:3px 0}
.pc details summary{cursor:pointer;font-weight:600}
`;

/**
 * `<pianomg-piano-connect>`: the "Digital piano" part of the Input settings, the same in both
 * apps. Shows what's connected, says how to connect by USB, and connects a Bluetooth piano with
 * one button, with plain help and a one-tap fix for each thing that can go wrong.
 *
 * Light DOM, so each app's own button and text styles apply. Set `devices` from the app's
 * MidiInput; listen for `change` to update the indicator on the main page. `button-class` adds
 * classes to its buttons (KeyQuest uses "small").
 */
export class PianoConnectElement extends HTMLElement {
  /** The native plug-in, or null in a browser. Set before adding to the page to use a stand-in. */
  plugin: NativeMidiPlugin | null = nativeMidiAvailable() ? NativeMidi : null;
  caps: MidiCapabilities | null = null;
  bluetooth: BluetoothStatus | null = null;
  private connected: NativeMidiDevice[] = [];
  private found: FoundPiano[] = [];
  private searchResult: { pianos: number; others: number } | null = null;
  private localProblem: BluetoothProblem | null = null;
  private waitingSince = 0;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private handles: PluginListenerHandle[] = [];
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') void this.refresh();
  };

  get devices(): NativeMidiDevice[] {
    return this.connected;
  }

  /** The pianos connected right now (from the app's MidiInput). */
  set devices(list: readonly NativeMidiDevice[]) {
    this.connected = [...list];
    this.render();
    this.changed();
  }

  async connectedCallback(): Promise<void> {
    if (!document.getElementById('pianomg-piano-connect-styles')) {
      const style = document.createElement('style');
      style.id = 'pianomg-piano-connect-styles';
      style.textContent = STYLES;
      document.head.append(style);
    }
    this.render();
    document.addEventListener('visibilitychange', this.onVisible);
    const plugin = this.plugin;
    if (!plugin) return;
    this.handles = await Promise.all([
      plugin.addListener('bluetooth', (s) => this.setStatus(s)),
      plugin.addListener('found', (p) => {
        if (!this.found.some((f) => f.address === p.address)) this.found.push(p);
        this.render();
      }),
      plugin.addListener('searchDone', (r) => {
        this.searchResult = r;
        this.render();
      }),
    ]);
    await this.refresh();
  }

  disconnectedCallback(): void {
    document.removeEventListener('visibilitychange', this.onVisible);
    for (const h of this.handles) void h.remove();
    this.handles = [];
    if (this.waitTimer) clearTimeout(this.waitTimer);
  }

  /** Read the tablet's capabilities and the Bluetooth state again (after a trip to Android's settings). */
  async refresh(): Promise<void> {
    if (!this.plugin) return;
    try {
      this.caps = await this.plugin.capabilities();
      this.setStatus(await this.plugin.bluetoothStatus());
      if (this.localProblem && !this.stillBlocked(this.localProblem)) this.localProblem = null;
    } catch {
      // An older app without Bluetooth support: the panel just shows USB.
    }
    this.render();
  }

  private stillBlocked(problem: BluetoothProblem): boolean {
    const c = this.caps;
    if (!c) return true;
    if (problem === 'permission') return !c.permissionGranted;
    if (problem === 'bluetoothOff') return !c.bluetoothOn;
    if (problem === 'locationOff') return !c.locationOn;
    return problem === 'unsupported';
  }

  private setStatus(s: BluetoothStatus): void {
    const wasWaiting = this.bluetooth?.state === 'waiting';
    this.bluetooth = s;
    if (s.state === 'waiting' && !wasWaiting) {
      this.waitingSince = Date.now();
      if (this.waitTimer) clearTimeout(this.waitTimer);
      this.waitTimer = setTimeout(() => this.render(), STILL_WAITING_MS + 50);
    }
    if (s.state !== 'searching' && s.problem) this.localProblem = null;
    this.render();
    this.changed();
  }

  private changed(): void {
    this.dispatchEvent(new CustomEvent('change', { detail: { devices: this.connected, bluetooth: this.bluetooth } }));
  }

  /** Search for Bluetooth pianos. */
  async find(): Promise<void> {
    if (!this.plugin) return;
    this.found = [];
    this.searchResult = null;
    this.localProblem = null;
    this.render();
    try {
      await this.plugin.findPianos();
    } catch (e) {
      this.localProblem = ((e as { code?: string }).code ?? 'scanFailed') as BluetoothProblem;
      await this.refresh();
    }
    this.render();
  }

  private async fix(action: FixAction): Promise<void> {
    const plugin = this.plugin;
    if (!plugin) return;
    try {
      if (action === 'allow' || action === 'find') await this.find();
      else if (action === 'appSettings') await plugin.openSettings({ which: 'app' });
      else if (action === 'locationSettings') await plugin.openSettings({ which: 'location' });
      else if (action === 'bluetoothSettings') await plugin.openSettings({ which: 'bluetooth' });
      else if (action === 'enableBluetooth') {
        const { on } = await plugin.enableBluetooth();
        if (on) {
          this.localProblem = null;
          if (!this.bluetooth?.piano) await this.find();
        }
      } else if (action === 'reconnect') await plugin.reconnect();
    } catch {
      // The person said no to Android's question; the advice stays up.
    }
    await this.refresh();
  }

  private async choose(piano: FoundPiano): Promise<void> {
    if (!this.plugin) return;
    this.found = [];
    this.searchResult = null;
    await this.plugin.useBluetoothPiano({ address: piano.address, name: piano.name });
    await this.refresh();
  }

  private render(): void {
    if (!this.isConnected) return;
    const cls = this.getAttribute('button-class') ?? '';
    const button = (label: string, act: () => unknown, extra = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `${cls} ${extra}`.trim();
      b.textContent = label;
      b.addEventListener('click', () => void act());
      return b;
    };
    const el = (tag: string, text?: string, className?: string) => {
      const e = document.createElement(tag);
      if (text !== undefined) e.textContent = text;
      if (className) e.className = className;
      return e;
    };

    const root = el('div', undefined, 'pc');
    const now = this.connected.length
      ? el('p', `Connected: ${this.connected.map((d) => d.name + (d.bluetooth ? ' (Bluetooth)' : '')).join(', ')}`, 'pc-now pc-ok')
      : el('p', 'No piano connected yet.', 'pc-now');
    now.setAttribute('aria-live', 'polite');
    root.append(now);

    const usb = el('div');
    usb.append(el('h4', 'By USB cable'), el('p', this.plugin ? USB_TEXT_APP : USB_TEXT_WEB, 'pc-about'));
    root.append(usb);

    const bt = el('div');
    bt.append(el('h4', 'By Bluetooth'));
    root.append(bt);
    if (!this.plugin) {
      bt.append(el('p', BLUETOOTH_TEXT_WEB, 'pc-about'));
      this.replaceChildren(root);
      return;
    }

    const s = this.bluetooth;
    const caps = this.caps;
    if (caps && !caps.bluetoothMidi) {
      bt.append(el('p', bluetoothAdvice('unsupported', s ?? undefined, caps).text, 'pc-advice'));
      this.replaceChildren(root);
      return;
    }

    const searching = s?.state === 'searching';
    if (s?.piano && !searching) {
      const line = el('p');
      line.append(el('strong', s.piano.name), document.createTextNode(`: ${stateText(s)}`));
      bt.append(line);
      const buttons = el('div', undefined, 'pc-buttons');
      if (s.state !== 'connected') buttons.append(button('Reconnect', () => this.fix('reconnect')));
      buttons.append(
        button('Find a different piano', () => this.find()),
        button('Forget this piano', async () => {
          await this.plugin?.forgetBluetoothPiano();
          await this.refresh();
        }),
      );
      bt.append(buttons);
      if (s.state === 'waiting' && !s.problem && Date.now() - this.waitingSince >= STILL_WAITING_MS)
        bt.append(el('p', stillWaitingText(s.piano.name), 'pc-advice'));
    } else if (searching) {
      bt.append(el('p', 'Searching… Switch the piano on and keep it close to the tablet.'));
      const list = el('div', undefined, 'pc-found');
      for (const p of this.found) list.append(button(`Use ${p.name}${p.connected ? ' (already connected)' : ''}`, () => this.choose(p), 'go'));
      bt.append(list);
      bt.append(button('Stop searching', () => this.plugin?.stopFinding()));
    } else {
      bt.append(el('p', 'Connect it once here and the app will reconnect it by itself whenever the piano is switched on.', 'pc-about'));
      if (this.found.length) {
        const list = el('div', undefined, 'pc-found');
        for (const p of this.found) list.append(button(`Use ${p.name}${p.connected ? ' (already connected)' : ''}`, () => this.choose(p), 'go'));
        bt.append(list);
      }
      const buttons = el('div', undefined, 'pc-buttons');
      buttons.append(button(this.searchResult ? 'Search again' : 'Find my piano', () => this.find(), this.found.length ? '' : 'go'));
      bt.append(buttons);
      if (this.searchResult && this.searchResult.pianos === 0) bt.append(el('p', nothingFoundAdvice(this.searchResult.others), 'pc-advice'));
    }

    const problem = this.localProblem ?? s?.problem ?? null;
    if (problem) {
      const advice = bluetoothAdvice(problem, s ?? undefined, caps ?? undefined);
      const box = el('div', undefined, 'pc-advice');
      box.setAttribute('role', 'alert');
      box.append(el('p', advice.text));
      if (advice.fixes.length) {
        const buttons = el('div', undefined, 'pc-buttons');
        for (const f of advice.fixes) buttons.append(button(f.label, () => this.fix(f.action)));
        box.append(buttons);
      }
      bt.append(box);
    }

    const help = el('details') as HTMLDetailsElement;
    help.open = !s?.piano && !this.connected.length;
    help.append(el('summary', 'Before you search, and if the piano won’t connect'));
    const ol = el('ol');
    for (const item of BLUETOOTH_CHECKLIST) ol.append(el('li', item));
    help.append(ol);
    bt.append(help);

    this.replaceChildren(root);
  }
}

function stateText(s: BluetoothStatus): string {
  switch (s.state) {
    case 'connected':
      return 'connected ✓';
    case 'connecting':
      return 'connecting…';
    case 'waiting':
      return 'waiting for it to be switched on…';
    case 'searching':
      return 'searching…';
    default:
      return 'will connect when Digital piano is the input.';
  }
}

export function definePianoConnect(): void {
  if (!customElements.get('pianomg-piano-connect')) customElements.define('pianomg-piano-connect', PianoConnectElement);
}
