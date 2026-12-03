import type { Hand } from '@pianomg/score-model';
import { PlayerElement, escapeHtml, type PlayerLike } from './base.js';

/** Where the player is, in words a learner understands: "Bar 3, beat 2". */
export function describePosition(player: PlayerLike): string {
  switch (player.state) {
    case 'counting-in':
      return 'Get ready…';
    case 'ended':
      return 'Finished! Press Play to go again.';
  }
  const measures = player.score.measures;
  const m = measures[player.measureIndex];
  if (!m) return '';
  const beatLength = 4 / m.timeSignature.beatType;
  const beat = Math.floor((player.position - m.start) / beatLength + 1e-6) + 1;
  return `Bar ${m.number}, beat ${Math.max(1, beat)}`;
}

// ---- <pianomg-transport> ------------------------------------------------------

/** Play/Pause, Back to start, and where we are. */
export class TransportElement extends PlayerElement {
  private frame = 0;

  protected override template() {
    return `<div class="panel" part="panel"><h3 part="heading">Play</h3>
      <div class="row"><button id="play" part="play-button" aria-pressed="false">Play</button>
      <button id="stop" part="button">Back to start</button></div>
      <p id="status" part="status" class="muted" aria-live="polite"></p></div>`;
  }

  protected override styles() {
    return `#play{background:var(--_accent);border-color:var(--_accent);color:var(--_on-accent);font-size:19px;min-width:128px}
      #play[aria-pressed=true]{background:var(--_ink);border-color:var(--_ink);color:var(--_surface)}
      #status{margin:10px 0 0;font-size:15px;font-variant-numeric:tabular-nums;min-height:1.4em}`;
  }

  protected override wire() {
    this.$('#play').addEventListener('click', () => this.player?.toggle());
    this.$('#stop').addEventListener('click', () => this.player?.stop());
  }

  protected override update() {
    const p = this.player;
    const play = this.$<HTMLButtonElement>('#play');
    const playing = !!p?.isPlaying;
    play.textContent = playing ? 'Pause' : 'Play';
    play.setAttribute('aria-pressed', String(playing));
    play.disabled = !p;
    this.$<HTMLButtonElement>('#stop').disabled = !p;
    this.showStatus();
    // Keep the bar and beat current: while playing, and after jumps made elsewhere (a tap on the music).
    if (p && !this.frame && typeof requestAnimationFrame === 'function') {
      const tick = () => {
        this.frame = 0;
        if (!this.player || !this.isConnected) return;
        this.showStatus();
        this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    }
  }

  private showStatus() {
    const text = this.player ? describePosition(this.player) : '';
    const status = this.$('#status');
    if (status.textContent !== text) status.textContent = text;
  }

  protected override stopped() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}

// ---- <pianomg-tempo> ----------------------------------------------------------

/**
 * Practice speed as a percentage of the written tempo, with a slider and quick presets.
 * Attributes: `min` (default 30), `max` (150), `step` (5), `presets` ("50,75,100").
 */
export class TempoElement extends PlayerElement {
  static get observedAttributes() {
    return ['min', 'max', 'step', 'presets'];
  }

  attributeChangedCallback() {
    if (this.root) {
      this.root.innerHTML = `<style>${this.root.querySelector('style')?.textContent ?? ''}</style>${this.template()}`;
      this.wire();
      this.refresh();
    }
  }

  private get presets(): number[] {
    return (this.getAttribute('presets') ?? '50,75,100')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
  }

  protected override template() {
    const min = Number(this.getAttribute('min') ?? 30);
    const max = Number(this.getAttribute('max') ?? 150);
    const step = Number(this.getAttribute('step') ?? 5);
    const presets = this.presets.map((p) => `<button data-speed="${p}" part="preset" aria-pressed="false">${p}%</button>`).join('');
    return `<div class="panel" part="panel"><div class="top"><h3 part="heading">Speed</h3><span id="bpm" class="muted" part="bpm"></span></div>
      <div id="pct" part="percent">100%</div>
      <input id="speed" type="range" min="${min}" max="${max}" step="${step}" value="100" aria-label="Practice speed in percent" part="slider">
      <div class="presets">${presets}</div></div>`;
  }

  protected override styles() {
    return `.top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
      #bpm{font-size:14px;white-space:nowrap}
      #pct{font-size:30px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;line-height:1.2}
      input[type=range]{width:100%;height:36px;margin:4px 0 8px;accent-color:var(--_accent)}
      .presets{display:flex;gap:6px}.presets button{flex:1;min-height:40px;padding:0 4px;font-size:15px}`;
  }

  protected override wire() {
    const slider = this.$<HTMLInputElement>('#speed');
    slider.addEventListener('input', () => this.player?.setSpeed(Number(slider.value) / 100));
    for (const b of this.root!.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      b.addEventListener('click', () => this.player?.setSpeed(Number(b.dataset.speed) / 100));
    }
  }

  protected override update() {
    const p = this.player;
    const percent = p ? Math.round(p.speed * 100) : 100;
    this.$('#pct').textContent = `${percent}%`;
    const slider = this.$<HTMLInputElement>('#speed');
    if (slider.value !== String(percent) && this.root?.activeElement !== slider) slider.value = String(percent);
    slider.disabled = !p;
    if (p) {
      const t = p.tempo;
      this.$('#bpm').textContent = `${Math.round(t.currentBpm)} of ${Math.round(t.targetBpm)} bpm`;
    } else {
      this.$('#bpm').textContent = '';
    }
    for (const b of this.root!.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === percent));
      b.disabled = !p;
    }
  }
}

// ---- <pianomg-hands> ----------------------------------------------------------

export type HandsChoice = 'both' | 'right' | 'left';

/** Which hands to hear: left only, both or right only, in the order they sit at the piano. */
export class HandsElement extends PlayerElement {
  protected override template() {
    return `<div class="panel" part="panel"><h3 part="heading" id="label">Hands</h3>
      <div class="seg" role="radiogroup" aria-labelledby="label" part="choices">
        <button role="radio" data-hands="left" part="choice">Left</button>
        <button role="radio" data-hands="both" part="choice">Both</button>
        <button role="radio" data-hands="right" part="choice">Right</button>
      </div></div>`;
  }

  /** The current choice. */
  get value(): HandsChoice {
    const p = this.player;
    if (!p) return 'both';
    const left = p.isHandMuted('left');
    const right = p.isHandMuted('right');
    if (left && !right) return 'right';
    if (right && !left) return 'left';
    return 'both';
  }

  set value(choice: HandsChoice) {
    const p = this.player;
    if (!p) return;
    p.setHandMuted('left', choice === 'right');
    p.setHandMuted('right', choice === 'left');
  }

  protected override wire() {
    const buttons = [...this.root!.querySelectorAll<HTMLButtonElement>('[data-hands]')];
    buttons.forEach((b, i) => {
      b.addEventListener('click', () => (this.value = b.dataset.hands as HandsChoice));
      // Arrow keys move between choices, as in any radio group.
      b.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = buttons[(i + step + buttons.length) % buttons.length]!;
        this.value = next.dataset.hands as HandsChoice;
        next.focus();
      });
    });
  }

  protected override update() {
    const value = this.value;
    for (const b of this.root!.querySelectorAll<HTMLButtonElement>('[data-hands]')) {
      const on = b.dataset.hands === value;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      b.disabled = !this.player;
    }
  }
}

// ---- <pianomg-loop> -----------------------------------------------------------

/**
 * Repeat a range of bars. The range is kept while the loop is off, ready to turn back on.
 * With the `compact` attribute the bar choices only show while the loop is on.
 */
export class LoopElement extends PlayerElement {
  private from = 0;
  private to = 1;

  protected override template() {
    return `<div class="panel" part="panel"><h3 part="heading">Loop</h3>
      <div class="row"><label class="toggle"><input type="checkbox" id="on" part="checkbox">Loop bars</label></div>
      <div class="row" id="range" part="range"><select id="from" aria-label="Loop from bar" part="select"></select><span class="muted">to</span>
      <select id="to" aria-label="Loop to bar" part="select"></select></div></div>`;
  }

  protected override wire() {
    const on = this.$<HTMLInputElement>('#on');
    const from = this.$<HTMLSelectElement>('#from');
    const to = this.$<HTMLSelectElement>('#to');
    on.addEventListener('change', () => this.apply(on.checked));
    const pick = (which: 'from' | 'to') => () => {
      this.from = Number(from.value);
      this.to = Number(to.value);
      // Keep the range the right way round.
      if (this.to < this.from) {
        if (which === 'from') this.to = this.from;
        else this.from = this.to;
      }
      this.apply(true);
    };
    from.addEventListener('change', pick('from'));
    to.addEventListener('change', pick('to'));
  }

  protected override playerChanged() {
    const p = this.player;
    if (!this.root) return;
    const options = (p?.score.measures ?? []).map((m) => `<option value="${m.index}">${escapeHtml(m.number)}</option>`).join('');
    this.$('#from').innerHTML = options;
    this.$('#to').innerHTML = options;
    const count = p?.score.measures.length ?? 0;
    this.from = 0;
    this.to = Math.min(1, Math.max(0, count - 1));
  }

  /** Turn the loop on over the chosen bars, or off. */
  private apply(on: boolean) {
    const p = this.player;
    if (!p) return;
    if (on) p.setLoopBars(this.from, this.to);
    else p.clearLoop();
    this.refresh();
  }

  protected override update() {
    const p = this.player;
    const loop = p?.loop;
    if (p && loop) {
      // Show the player's loop, even if something else set it.
      const measures = p.score.measures;
      const first = measures.findIndex((m) => m.start + m.duration > loop.start + 1e-6);
      let last = Math.max(first, 0);
      while (last + 1 < measures.length && measures[last + 1]!.start < loop.end - 1e-6) last++;
      this.from = Math.max(first, 0);
      this.to = last;
    }
    this.$<HTMLInputElement>('#on').checked = !!loop;
    this.$('#range').style.display = this.hasAttribute('compact') && !loop ? 'none' : '';
    this.$<HTMLSelectElement>('#from').value = String(this.from);
    this.$<HTMLSelectElement>('#to').value = String(this.to);
    for (const id of ['#on', '#from', '#to']) this.$<HTMLInputElement>(id).disabled = !p;
  }
}

// ---- <pianomg-click> ----------------------------------------------------------

/** Metronome and count-in. Attribute `count-in-bars` sets how many bars to count in (default 1). */
export class ClickElement extends PlayerElement {
  protected override template() {
    const bars = Number(this.getAttribute('count-in-bars') ?? 1);
    return `<div class="panel" part="panel"><h3 part="heading">Click</h3>
      <label class="toggle"><input type="checkbox" id="metro" part="checkbox">Metronome</label>
      <label class="toggle"><input type="checkbox" id="count" part="checkbox">Count in ${bars === 1 ? '1 bar' : `${bars} bars`}</label></div>`;
  }

  protected override wire() {
    const metro = this.$<HTMLInputElement>('#metro');
    const count = this.$<HTMLInputElement>('#count');
    metro.addEventListener('change', () => this.player?.setMetronome(metro.checked));
    count.addEventListener('change', () => this.player?.setCountIn(count.checked ? Number(this.getAttribute('count-in-bars') ?? 1) : 0));
  }

  protected override update() {
    const p = this.player;
    const metro = this.$<HTMLInputElement>('#metro');
    const count = this.$<HTMLInputElement>('#count');
    metro.checked = !!p?.metronomeOn;
    count.checked = (p?.countInBars ?? 0) > 0;
    metro.disabled = count.disabled = !p;
  }
}

// ---- <pianomg-view-mode> ------------------------------------------------------

/**
 * A switch between ways of showing the music. It doesn't need a player: listen for its `change` event.
 * Attribute `options` lists `value:Label` pairs, default "sheet:Sheet music,both:Both,falling:Falling notes".
 * Attribute `value` is the selected option.
 */
export class ViewModeElement extends HTMLElement {
  static get observedAttributes() {
    return ['options', 'value'];
  }

  private root: ShadowRoot | undefined;

  get value(): string {
    return this.getAttribute('value') ?? this.options[0]?.[0] ?? '';
  }

  set value(value: string) {
    this.setAttribute('value', value);
  }

  private get options(): Array<[string, string]> {
    const raw = this.getAttribute('options') ?? 'sheet:Sheet music,both:Both,falling:Falling notes';
    return raw.split(',').map((pair) => {
      const [value, label] = pair.split(':');
      return [value!.trim(), (label ?? value!).trim()];
    });
  }

  connectedCallback() {
    if (!this.root) {
      this.root = this.attachShadow({ mode: 'open' });
      this.render();
    }
  }

  attributeChangedCallback(name: string) {
    if (!this.root) return;
    if (name === 'options') this.render();
    else this.sync();
  }

  private render() {
    const label = escapeHtml(this.getAttribute('label') ?? 'Show');
    const buttons = this.options
      .map(([v, l]) => `<button role="radio" data-value="${escapeHtml(v)}" part="choice">${escapeHtml(l)}</button>`)
      .join('');
    this.root!.innerHTML = `<style>${BASE_STYLES}</style><div class="seg" role="radiogroup" aria-label="${label}" part="choices">${buttons}</div>`;
    const all = [...this.root!.querySelectorAll<HTMLButtonElement>('button')];
    all.forEach((b, i) => {
      b.addEventListener('click', () => this.choose(b.dataset.value!));
      b.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = all[(i + step + all.length) % all.length]!;
        this.choose(next.dataset.value!);
        next.focus();
      });
    });
    this.sync();
  }

  private choose(value: string) {
    if (value === this.value) return;
    this.value = value;
    this.dispatchEvent(new CustomEvent('change', { detail: { value }, bubbles: true, composed: true }));
  }

  private sync() {
    const value = this.value;
    for (const b of this.root?.querySelectorAll<HTMLButtonElement>('button') ?? []) {
      const on = b.dataset.value === value;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
}

// ---- <pianomg-practice-controls> ----------------------------------------------

/** All the practice controls in one responsive row of panels: transport, speed, hands, loop and click. */
export class PracticeControlsElement extends HTMLElement {
  private _player: PlayerLike | undefined;
  private root: ShadowRoot | undefined;

  get player(): PlayerLike | undefined {
    return this._player;
  }

  set player(player: PlayerLike | undefined) {
    this._player = player;
    for (const el of this.root?.querySelectorAll<PlayerElement>('[data-part]') ?? []) el.player = player;
  }

  connectedCallback() {
    if (Object.prototype.hasOwnProperty.call(this, 'player')) {
      const early = (this as { player?: PlayerLike }).player;
      delete (this as { player?: PlayerLike }).player;
      this._player = early;
    }
    if (this.root) return;
    this.root = this.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>:host{display:block}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;align-items:stretch}</style>
      <div class="grid" part="grid">
        <pianomg-transport data-part exportparts="panel,heading,play-button,button,status"></pianomg-transport>
        <pianomg-tempo data-part exportparts="panel,heading,percent,slider,preset,bpm"></pianomg-tempo>
        <pianomg-hands data-part exportparts="panel,heading,choices,choice"></pianomg-hands>
        <pianomg-loop data-part exportparts="panel,heading,checkbox,select"></pianomg-loop>
        <pianomg-click data-part exportparts="panel,heading,checkbox"></pianomg-click>
      </div>`;
    this.player = this._player;
  }
}

/** The common styles for the light, stand-alone view switch. */
const BASE_STYLES = `:host{display:inline-block;max-width:100%;color:var(--pianomg-ink,light-dark(#16161d,#f1f1f5));font:var(--pianomg-font,600 15px/1.3 system-ui,sans-serif)}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:4px;background:var(--pianomg-surface,light-dark(#fff,#121218));border:1px solid var(--pianomg-edge,light-dark(#dedee6,#2e2e3b));border-radius:var(--pianomg-radius,14px)}
button{font:inherit;cursor:pointer;color:inherit;background:transparent;border:0;border-radius:calc(var(--pianomg-radius,14px) - 4px);min-height:calc(var(--pianomg-target-size,48px) - 8px);padding:4px 12px;line-height:1.2;touch-action:manipulation}
@media (max-width:420px){button{padding:4px 8px}}
button[aria-checked=true]{background:var(--pianomg-ink,light-dark(#16161d,#f1f1f5));color:var(--pianomg-surface,light-dark(#fff,#121218))}
button:focus-visible{outline:3px solid var(--pianomg-focus,light-dark(#3b48d1,#7d88ff));outline-offset:2px}`;

export type { Hand };
