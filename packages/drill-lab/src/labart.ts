import { potionKind, type Potion, type PotionId } from '@pianomg/keyquest-core';

/** A potion bottle, filled with its colour; fuller and brighter the stronger it is. */
export function bottle(p: Potion | { potion: PotionId; strength: null }, size = 44): string {
  const colour = potionKind(p.potion).colour;
  const fill = p.strength === 'strong' ? 0.92 : p.strength === 'good' ? 0.72 : p.strength === 'weak' ? 0.5 : 0;
  const top = 58 - 40 * fill;
  const sparkle = p.strength === 'strong' ? `<path d="M30 20 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z" fill="#fff" opacity=".9"/>` : '';
  return `<svg viewBox="0 0 48 64" width="${size}" height="${(size * 64) / 48}" aria-hidden="true">
<clipPath id="b${p.potion}${p.strength}"><path d="M18 6 h12 v12 q12 6 12 22 q0 20 -18 20 q-18 0 -18 -20 q0 -16 12 -22 Z"/></clipPath>
<rect x="0" y="${top.toFixed(1)}" width="48" height="64" fill="${colour}" clip-path="url(#b${p.potion}${p.strength})"/>
<path d="M18 6 h12 v12 q12 6 12 22 q0 20 -18 20 q-18 0 -18 -20 q0 -16 12 -22 Z" fill="none" stroke="#3d434d" stroke-width="2.4"/>
<rect x="16" y="2" width="16" height="6" rx="2" fill="#8a5a33"/>
<path d="M12 34 q-2 10 4 16" stroke="#fff" stroke-opacity=".5" stroke-width="2.5" fill="none" stroke-linecap="round"/>${sparkle}</svg>`;
}

/**
 * The cauldron at the Lab: the brew rises with each ingredient, in the potion's colour, and
 * fizzes when a wrong key goes in.
 */
export class Cauldron {
  private level = 0;
  private colour = '#888';

  constructor(private readonly host: HTMLElement) {}

  start(potion: PotionId, ingredients: number): void {
    this.colour = potionKind(potion).colour;
    this.level = 0;
    this.total = ingredients;
    this.draw();
  }
  private total = 8;

  add(): void {
    this.level = Math.min(this.total, this.level + 1);
    this.draw();
    this.host.classList.remove('plop');
    void this.host.offsetWidth;
    this.host.classList.add('plop');
  }

  fizz(): void {
    this.host.classList.remove('fizz');
    void this.host.offsetWidth;
    this.host.classList.add('fizz');
  }

  private draw() {
    const share = this.level / this.total;
    const surface = 64 - 34 * share;
    const bubbles = [0, 1, 2, 3]
      .map((i) => `<circle class="bubble b${i}" cx="${70 + i * 18}" cy="${surface + 3}" r="${3 + (i % 2)}" fill="${this.colour}"/>`)
      .join('');
    this.host.innerHTML = `<svg viewBox="0 0 200 110" role="img" aria-label="The cauldron, ${this.level} of ${this.total} ingredients in">
<path d="M60 104 l-10 6 M140 104 l10 6" stroke="#2b2b33" stroke-width="5" stroke-linecap="round"/>
<g class="flames"><path d="M78 108 q6 -14 12 0 q6 -12 12 0 q6 -14 12 0 q6 -10 10 0 Z" fill="#ff8a2a"/><path d="M86 108 q4 -8 8 0 q4 -9 8 0 q4 -8 8 0 Z" fill="#ffd56a"/></g>
<clipPath id="pot"><path d="M38 30 h124 q6 70 -62 72 q-68 -2 -62 -72 Z"/></clipPath>
<rect x="0" y="${surface.toFixed(1)}" width="200" height="110" fill="${this.colour}" opacity=".9" clip-path="url(#pot)"/>
${share > 0 ? bubbles : ''}
<path d="M38 30 h124 q6 70 -62 72 q-68 -2 -62 -72 Z" fill="none" stroke="#2b2b33" stroke-width="5"/>
<rect x="30" y="24" width="140" height="10" rx="5" fill="#3d434d"/>
<g class="fizzes" fill="#fff">${[0, 1, 2, 3, 4].map((i) => `<circle cx="${62 + i * 19}" cy="20" r="${2 + (i % 3)}"/>`).join('')}</g>
</svg>`;
  }
}
