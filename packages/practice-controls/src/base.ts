import type { Hand, Score } from '@pianomg/score-model';

/**
 * The parts of a `@pianomg/practice-player` PracticePlayer the controls use.
 * Any object with these members works, so the controls can drive another engine too.
 */
export interface PlayerLike {
  readonly score: Score;
  readonly state: string;
  readonly isPlaying: boolean;
  readonly position: number;
  readonly measureIndex: number;
  readonly speed: number;
  readonly tempo: { targetBpm: number; currentBpm: number; percent: number };
  readonly loop: { start: number; end: number } | null;
  readonly metronomeOn: boolean;
  readonly countInBars: number;
  isHandMuted(hand: Hand): boolean;
  play(): void;
  pause(): void;
  toggle(): void;
  stop(): void;
  seekToBar(index: number): void;
  setSpeed(speed: number): void;
  setHandMuted(hand: Hand, muted: boolean): void;
  setLoopBars(from: number, to: number): void;
  clearLoop(): void;
  setMetronome(on: boolean): void;
  setCountIn(bars: number): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches PracticePlayer's typed events
  on(event: 'statechange' | 'change', listener: (value: any) => void): () => void;
}

/** Shared look. Every colour and size can be changed with a --pianomg-* custom property on the page. */
export const BASE_CSS = `
:host{
  --_ink:var(--pianomg-ink,light-dark(#16161d,#f1f1f5));
  --_muted:var(--pianomg-muted,light-dark(#5d5d6b,#a4a4b4));
  --_surface:var(--pianomg-surface,light-dark(#ffffff,#121218));
  --_panel:var(--pianomg-panel,light-dark(#f4f4f7,#1c1c25));
  --_edge:var(--pianomg-edge,light-dark(#dedee6,#2e2e3b));
  --_accent:var(--pianomg-accent,light-dark(#f2542d,#ff7a57));
  --_on-accent:var(--pianomg-on-accent,#ffffff);
  --_focus:var(--pianomg-focus,light-dark(#3b48d1,#7d88ff));
  --_radius:var(--pianomg-radius,14px);
  --_target:var(--pianomg-target-size,48px);
  display:block;box-sizing:border-box;color:var(--_ink);
  font:var(--pianomg-font,500 16px/1.4 system-ui,sans-serif);
  -webkit-tap-highlight-color:transparent;
}
:host([hidden]){display:none}
*{box-sizing:border-box;min-width:0}
.panel{background:var(--_panel);border:1px solid var(--_edge);border-radius:var(--_radius);padding:14px 16px;height:100%}
h3{font-size:15px;font-weight:650;margin:0 0 10px}
button{font:inherit;font-weight:650;cursor:pointer;color:var(--_ink);background:var(--_surface);border:1px solid var(--_edge);border-radius:calc(var(--_radius) - 2px);min-height:var(--_target);padding:0 16px;touch-action:manipulation}
button:hover{border-color:var(--_muted)}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--_focus);outline-offset:2px}
button[aria-pressed=true],button[aria-checked=true]{background:var(--_ink);border-color:var(--_ink);color:var(--_surface)}
select{font:inherit;color:var(--_ink);background:var(--_surface);border:1px solid var(--_edge);border-radius:10px;min-height:40px;padding:0 8px}
.toggle{display:flex;align-items:center;gap:10px;min-height:40px;cursor:pointer}
.toggle input{width:22px;height:22px;margin:0;accent-color:var(--_focus)}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:4px;background:var(--_surface);border:1px solid var(--_edge);border-radius:var(--_radius)}
.seg button{border:0;min-height:calc(var(--_target) - 8px);background:transparent;padding:0 8px}
.seg button[aria-checked=true]{background:var(--_ink);color:var(--_surface)}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.row + .row{margin-top:8px}
.muted{color:var(--_muted)}
`;

/** A custom element that follows a player: set `element.player = player`. */
export abstract class PlayerElement extends HTMLElement {
  private _player: PlayerLike | undefined;
  private unsubscribe: Array<() => void> = [];
  protected root: ShadowRoot | undefined;

  get player(): PlayerLike | undefined {
    return this._player;
  }

  set player(player: PlayerLike | undefined) {
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this._player = player;
    if (player) {
      this.unsubscribe.push(
        player.on('statechange', () => this.refresh()),
        player.on('change', () => this.refresh()),
      );
    }
    this.playerChanged();
    this.refresh();
  }

  connectedCallback(): void {
    // A player set before the element was defined lands on the instance; move it to the setter.
    if (Object.prototype.hasOwnProperty.call(this, 'player')) {
      const early = (this as { player?: PlayerLike }).player;
      delete (this as { player?: PlayerLike }).player;
      this.player = early;
    }
    if (!this.root) {
      this.root = this.attachShadow({ mode: 'open' });
      this.root.innerHTML = `<style>${BASE_CSS}${this.styles()}</style>${this.template()}`;
      this.wire();
      this.playerChanged();
    }
    this.refresh();
  }

  disconnectedCallback(): void {
    this.stopped();
  }

  /** Bring the element up to date with the player. Called on every player event; call it yourself after other changes. */
  refresh(): void {
    if (this.root) this.update();
  }

  protected abstract template(): string;
  protected styles(): string {
    return '';
  }
  protected abstract wire(): void;
  protected abstract update(): void;
  protected playerChanged(): void {}
  protected stopped(): void {}

  protected $<T extends Element = HTMLElement>(selector: string): T {
    const found = this.root?.querySelector(selector);
    if (!found) throw new Error(`${this.localName}: missing ${selector}`);
    return found as T;
  }
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
