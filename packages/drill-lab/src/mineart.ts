import type { StepResult } from '@pianomg/keyquest-core';
import type { TrackScene } from './traversalrun.js';

const CART = `<svg viewBox="0 0 60 44" aria-hidden="true">
<rect class="load" x="9" y="6" width="42" height="12" rx="6"/>
<path class="body" d="M5 14 H55 L50 34 H10 Z"/>
<path class="band" d="M7 21 H53"/>
<circle class="wheel" cx="17" cy="37" r="6"/><circle class="wheel" cx="43" cy="37" r="6"/>
<circle class="hub" cx="17" cy="37" r="2"/><circle class="hub" cx="43" cy="37" r="2"/>
<path class="lamp" d="M52 12 l6 -4 v8 z"/>
</svg>`;

/**
 * The Mine Rails: a mine cart on a track through a dark tunnel, a lump of ore on the rails for each
 * note. A note played right drops its ore into the cart (gold glints if it was right on time); a
 * slip jolts the cart and leaves the lump behind. The cart always rolls on: nothing stops it.
 */
export class MineScene implements TrackScene {
  private lumps: HTMLElement[] = [];
  private cart: HTMLElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  start(_seam: string, steps: number): void {
    this.host.replaceChildren();
    const rails = document.createElement('div');
    rails.className = 'rails';
    this.host.append(rails);
    this.lumps = Array.from({ length: steps }, (_, i) => {
      const l = document.createElement('i');
      l.className = 'ore';
      l.style.left = `${((i + 1) / (steps + 1)) * 100}%`;
      this.host.append(l);
      return l;
    });
    const cart = document.createElement('b');
    cart.className = 'cart';
    cart.innerHTML = CART;
    cart.style.left = '0%';
    this.host.append(cart);
    this.cart = cart;
  }

  step(i: number, result: StepResult): void {
    const lump = this.lumps[i];
    const cart = this.cart;
    if (!lump || !cart) return;
    lump.className = `ore ${result === 'sure' || result === 'wobble' ? `taken ${result}` : 'left'}`;
    cart.style.left = `calc(${((i + 1) / (this.lumps.length + 1)) * 100}% - 22px)`;
    cart.classList.remove('roll', 'jolt', 'glint');
    void cart.offsetWidth;
    cart.classList.add(result === 'sure' ? 'glint' : result === 'wobble' ? 'roll' : 'jolt');
  }

  arrive(): void {
    if (this.cart) this.cart.style.left = 'calc(100% - 44px)';
  }
}
