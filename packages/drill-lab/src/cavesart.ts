import type { TapResult } from '@pianomg/keyquest-core';

const GLOW: Record<TapResult, string> = { sure: '#7ef0ff', wobble: '#ffd36b', missed: '#4a4f63' };

/**
 * The Crystal Caves: a dark cave with a crystal for each note to tap. A tap on time lights its
 * crystal bright blue, a wobble amber; a missed note leaves it dark. When the rhythm's done, the
 * cave glows as brightly as the crystals lit.
 */
export class CaveScene {
  private crystals: HTMLElement[] = [];
  private lit = 0;

  constructor(private readonly host: HTMLElement) {}

  start(count: number): void {
    this.host.replaceChildren();
    this.host.style.setProperty('--glow', '0');
    this.lit = 0;
    // Smaller crystals when there are many and the cave is narrow (a phone), so they don't overlap.
    const fit = Math.min(1, (this.host.clientWidth || 600) / (count * 22));
    this.crystals = Array.from({ length: count }, (_, i) => {
      const c = document.createElement('i');
      c.className = 'crystal';
      // Along the cave floor, in a gentle wave, a little bigger now and then.
      c.style.left = `${((i + 0.5) / count) * 100}%`;
      c.style.bottom = `${8 + 10 * Math.abs(Math.sin(i * 1.7))}%`;
      c.style.setProperty('--size', `${(0.8 + (0.4 * ((i * 7) % 3)) / 2) * fit}`);
      this.host.append(c);
      return c;
    });
  }

  light(i: number, result: TapResult): void {
    const c = this.crystals[i];
    if (!c) return;
    c.style.setProperty('--colour', GLOW[result]);
    c.classList.add(result === 'missed' ? 'dark' : 'lit');
    if (result !== 'missed') this.lit++;
    this.host.style.setProperty('--glow', (this.lit / Math.max(1, this.crystals.length)).toFixed(2));
  }

  /** A tap where no note starts: the cave flickers. */
  flicker(): void {
    this.host.classList.remove('flicker');
    void this.host.offsetWidth;
    this.host.classList.add('flicker');
  }
}
