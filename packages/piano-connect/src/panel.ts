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
  type PianoCheck,
} from '@pianomg/native-midi';
import { checkLines, checkReport, diagnose, wantsKeyTest } from './check.js';
import { forgottenText, letGoText } from './words.js';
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
/** How long the check listens for a key press. */
const KEY_TEST_MS = 8000;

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
.pc .pc-check{border-left:4px solid #888;padding:8px 12px;border-radius:6px;background:color-mix(in srgb,currentColor 6%,transparent)}
.pc .pc-check.pc-good{border-left-color:#1d9a52}
.pc .pc-check.pc-bad{border-left-color:#c0392b}
.pc .pc-check ul{margin:6px 0 0;padding-left:1.2em;font-size:.88em;opacity:.85}
.pc .pc-check strong{display:block}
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
  private searchResult: { pianos: number; heard?: number; others: number } | null = null;
  /** What happened when the piano was last forgotten. */
  private forgotten: { name: string; released: boolean } | null = null;
  /** What happened when the piano was last let go for another tablet. */
  private letGoResult: { name: string; released: boolean } | null = null;
  private lettingGo = false;
  private localProblem: BluetoothProblem | null = null;
  private waitingSince = 0;
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private handles: PluginListenerHandle[] = [];
  /** The Bluetooth check: where it's got to, and what it found. */
  private checking: 'idle' | 'looking' | 'key' | 'done' = 'idle';
  private checkResult: { check: PianoCheck; keyHeard: boolean | null } | null = null;
  private copied = false;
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
        // A piano listed as connected and then heard announcing itself comes again: replace it.
        const i = this.found.findIndex((f) => f.address === p.address);
        if (i >= 0) this.found[i] = p;
        else this.found.push(p);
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
    this.forgotten = null;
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

  /**
   * The Bluetooth check: ask the plug-in what's really going on, then, if this tablet is linked,
   * ask for a key press and see whether it arrives.
   */
  async runCheck(): Promise<void> {
    const plugin = this.plugin;
    if (!plugin || this.checking === 'looking' || this.checking === 'key') return;
    this.checking = 'looking';
    this.checkResult = null;
    this.copied = false;
    this.render();
    let check: PianoCheck;
    try {
      check = await plugin.checkPiano();
    } catch {
      this.checking = 'idle';
      this.render();
      return;
    }
    let keyHeard: boolean | null = null;
    if (wantsKeyTest(check)) {
      this.checking = 'key';
      this.render();
      keyHeard = await new Promise<boolean>((resolve) => {
        let handle: PluginListenerHandle | null = null;
        let settled = false;
        const end = (heard: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          void handle?.remove();
          resolve(heard);
        };
        const timer = setTimeout(() => end(false), KEY_TEST_MS);
        void plugin
          .addListener('message', ({ data }) => {
            if ((data[0]! & 0xf0) === 0x90 && (data[2] ?? 0) > 0) end(true);
          })
          .then((h) => {
            handle = h;
            if (settled) void h.remove();
          });
      });
    }
    this.checkResult = { check, keyHeard };
    this.checking = 'done';
    await this.refresh();
  }

  /** The check and the Bluetooth log, to the share sheet (email, messages), or copied if that fails. */
  private async copyCheck(): Promise<void> {
    if (!this.checkResult) return;
    let text = checkReport(this.checkResult.check, this.checkResult.keyHeard);
    try {
      const log = (await this.plugin?.report())?.log ?? [];
      if (log.length) text += `\n\nBluetooth log (newest last):\n${log.join('\n')}`;
    } catch {
      // The check alone, then.
    }
    try {
      if (this.plugin) {
        await this.plugin.shareText({ text, title: `Bluetooth check: ${this.checkResult.check.tablet}` });
        return;
      }
    } catch {
      // No share sheet: copy instead.
    }
    try {
      await navigator.clipboard.writeText(text);
      this.copied = true;
    } catch {
      // No clipboard: show the text to select by hand.
      window.prompt('Copy the results:', text);
    }
    this.render();
  }

  /** Let go of the piano for another tablet (still remembered), then say whether it's really free. */
  async letGo(): Promise<void> {
    const plugin = this.plugin;
    const name = this.bluetooth?.piano?.name ?? 'The piano';
    if (!plugin || this.lettingGo) return;
    this.lettingGo = true;
    this.checking = 'idle';
    this.letGoResult = null;
    this.render();
    try {
      const result = await plugin.releasePiano();
      this.letGoResult = { name, released: result?.released ?? true };
    } finally {
      this.lettingGo = false;
    }
    await this.refresh();
  }

  /** Connect again after letting go (or reconnect). */
  async connectAgain(): Promise<void> {
    this.letGoResult = null;
    await this.fix('reconnect');
  }

  /** Forget the piano, then say whether it was really let go. */
  async forget(): Promise<void> {
    const plugin = this.plugin;
    const name = this.bluetooth?.piano?.name ?? 'The piano';
    if (!plugin) return;
    this.checking = 'idle';
    this.forgotten = null;
    this.found = [];
    this.searchResult = null;
    const result = await plugin.forgetBluetoothPiano();
    this.forgotten = { name, released: result?.released ?? true };
    await this.refresh();
  }

  private async choose(piano: FoundPiano): Promise<void> {
    if (!this.plugin) return;
    this.found = [];
    this.searchResult = null;
    await this.plugin.useBluetoothPiano({ address: piano.address, name: piano.name });
    await this.refresh();
  }

  /** The check in progress, or its result: a verdict, what to do, the facts, and buttons. */
  private renderCheck(el: PanelParts['el'], button: PanelParts['button']): HTMLElement | null {
    if (this.checking === 'idle') return null;
    const box = el('div', undefined, 'pc-check');
    box.setAttribute('aria-live', 'polite');
    if (this.checking === 'looking') {
      box.append(el('p', 'Checking… (up to five seconds)'));
      return box;
    }
    if (this.checking === 'key') {
      box.append(el('strong', 'Now press any key on the piano.'), el('p', 'Listening for eight seconds…', 'pc-about'));
      return box;
    }
    const r = this.checkResult;
    if (!r) return null;
    const d = diagnose(r.check, r.keyHeard);
    box.classList.add(d.ok ? 'pc-good' : 'pc-bad');
    box.append(el('strong', d.headline));
    if (d.steps.length) {
      const ol = el('ol');
      for (const step of d.steps) ol.append(el('li', step));
      box.append(ol);
    }
    const facts = el('details') as HTMLDetailsElement;
    facts.append(el('summary', 'What the check found'));
    const ul = el('ul');
    for (const line of checkLines(r.check, r.keyHeard)) ul.append(el('li', line));
    facts.append(ul);
    box.append(facts);
    const buttons = el('div', undefined, 'pc-buttons');
    for (const f of d.fixes) buttons.append(button(f.label, async () => {
      await this.fix(f.action);
      this.checking = 'idle';
      this.render();
    }));
    buttons.append(
      button('Check again', () => this.runCheck()),
      button(this.copied ? 'Copied ✓' : 'Send the results', () => this.copyCheck()),
    );
    box.append(buttons);
    return box;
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
      if (this.lettingGo) bt.append(el('p', 'Letting go…', 'pc-about'));
      else if (this.letGoResult && s.released) bt.append(el('p', letGoText(this.letGoResult.name, this.letGoResult.released), this.letGoResult.released ? 'pc-about' : 'pc-advice'));
      const buttons = el('div', undefined, 'pc-buttons');
      if (s.released) buttons.append(button(`Connect ${s.piano.name}`, () => this.connectAgain(), 'go'));
      else if (s.state === 'connected') buttons.append(button('Let go of the piano', () => this.letGo(), 'go'));
      else buttons.append(button('Reconnect', () => this.fix('reconnect')));
      buttons.append(
        button('Bluetooth check', () => this.runCheck()),
        button('Find a different piano', () => this.find()),
        button('Forget this piano', () => this.forget()),
      );
      bt.append(buttons);
      const checkBox = this.renderCheck(el, button);
      if (checkBox) bt.append(checkBox);
      if (s.state === 'waiting' && !s.problem && Date.now() - this.waitingSince >= STILL_WAITING_MS)
        bt.append(el('p', stillWaitingText(s.piano.name), 'pc-advice'));
    } else if (searching) {
      bt.append(el('p', 'Searching… Switch the piano on and keep it close to the tablet.'));
      const list = el('div', undefined, 'pc-found');
      for (const p of this.found) list.append(button(`Use ${p.name}${foundLabel(p)}`, () => this.choose(p), 'go'));
      bt.append(list);
      bt.append(button('Stop searching', () => this.plugin?.stopFinding()));
    } else {
      if (this.forgotten) bt.append(el('p', forgottenText(this.forgotten.name, this.forgotten.released), this.forgotten.released ? 'pc-about' : 'pc-advice'));
      bt.append(el('p', 'Connect it once here and the app will reconnect it by itself whenever the piano is switched on.', 'pc-about'));
      if (this.found.length) {
        const list = el('div', undefined, 'pc-found');
        for (const p of this.found) list.append(button(`Use ${p.name}${foundLabel(p)}`, () => this.choose(p), 'go'));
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

export interface PanelParts {
  el: (tag: string, text?: string, className?: string) => HTMLElement;
  button: (label: string, act: () => unknown, extra?: string) => HTMLButtonElement;
}

/** How a found piano is offered: heard announcing itself, or already connected to this tablet. */
export function foundLabel(p: FoundPiano): string {
  if (!p.connected) return '';
  return p.heldBy === 'anotherApp' ? ' (connected to this tablet by another app)' : ' (already connected to this tablet)';
}

function stateText(s: BluetoothStatus): string {
  if (s.released && s.state !== 'connected' && s.state !== 'connecting') return 'let go, for another tablet. Tap Connect to use it here.';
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
