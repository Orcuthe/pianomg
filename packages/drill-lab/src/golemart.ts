import type { TapResult } from '@pianomg/keyquest-core';

/** The golem: rough grey blocks, moss on the shoulders, rune marks and eyes glowing blue. */
const GOLEM = `<svg viewBox="0 0 40 48" aria-hidden="true">
  <rect class="leg" x="11" y="34" width="7" height="13" rx="2"/>
  <rect class="leg" x="22" y="34" width="7" height="13" rx="2"/>
  <rect class="arm" x="2" y="15" width="7" height="18" rx="3"/>
  <rect class="arm" x="31" y="15" width="7" height="18" rx="3"/>
  <rect class="body" x="8" y="13" width="24" height="23" rx="4"/>
  <path class="moss" d="M8 17q4-5 8-1q4-4 8 0q4-4 8 1v-2q-4-4-8-1q-4-3-8 0q-4-3-8 1z"/>
  <rect class="body" x="12" y="2" width="16" height="12" rx="3"/>
  <circle class="eye" cx="17" cy="8" r="1.8"/><circle class="eye" cx="23" cy="8" r="1.8"/>
  <path class="rune" d="M17 21l3 4 3-4M20 25v6"/>
</svg>`;

/** The war drum on its frame. */
const DRUM = `<svg viewBox="0 0 32 28" aria-hidden="true">
  <path class="frame" d="M4 27l6-10M28 27l-6-10"/>
  <ellipse class="skin" cx="16" cy="9" rx="12" ry="4"/>
  <path class="shell" d="M4 9v8c0 2.2 5.4 4 12 4s12-1.8 12-4V9c0 2.2-5.4 4-12 4S4 11.2 4 9z"/>
</svg>`;

/**
 * The Golem Yard: a stretch of the village wall with a slot for each note to play, the stone golem
 * that lays the stones, and the war drum. A note on time lays its stone square; a wobble lays it a
 * little askew; a missed note leaves a gap. A stomp where no note starts makes the golem stumble.
 * When the drum falls silent it stops beating, and the golem keeps marching on the child's beat.
 */
export class GolemScene {
  private slots: HTMLElement[] = [];
  private golem: HTMLElement | null = null;
  private drumEl: HTMLElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  start(count: number): void {
    this.host.replaceChildren();
    this.host.classList.remove('quiet');
    const wall = document.createElement('div');
    wall.className = 'wallrow';
    this.slots = Array.from({ length: count }, () => {
      const s = document.createElement('i');
      s.className = 'course';
      wall.append(s);
      return s;
    });
    const golem = document.createElement('div');
    golem.className = 'golem';
    golem.innerHTML = GOLEM;
    golem.style.left = this.at(0, count);
    const drum = document.createElement('div');
    drum.className = 'drum';
    drum.innerHTML = DRUM;
    this.host.append(wall, golem, drum);
    this.golem = golem;
    this.drumEl = drum;
  }

  /** The drum beats once (a nudge in time with its click). */
  beat(): void {
    this.retrigger(this.drumEl, 'hit');
  }

  /** The drum falls silent, or starts again. */
  quiet(silent: boolean): void {
    this.host.classList.toggle('quiet', silent);
  }

  light(i: number, result: TapResult): void {
    const s = this.slots[i];
    if (!s) return;
    if (this.golem) this.golem.style.left = this.at(i, this.slots.length);
    if (result === 'missed') {
      s.classList.add('hole');
      this.retrigger(this.golem, 'stumble');
      return;
    }
    s.classList.add('laid', result);
    this.retrigger(this.golem, 'stomp');
  }

  /** A stomp where no note starts: the golem stumbles. */
  flicker(): void {
    this.retrigger(this.golem, 'stumble');
  }

  /** Where slot `i` of `count` sits, across the wall (4% to 88% of the yard). */
  private at(i: number, count: number): string {
    return `${4 + ((i + 0.5) / Math.max(1, count)) * 84}%`;
  }

  private retrigger(el: HTMLElement | null, cls: string): void {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
}
