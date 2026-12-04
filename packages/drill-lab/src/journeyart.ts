import type { RouteId, StepResult } from '@pianomg/keyquest-core';
import { RUNNER } from './dashrun.js';

const STONE: Record<StepResult | 'todo', string> = { todo: '#9aa3ad', sure: '#1d7a46', wobble: '#d48a00', stumble: '#d0312d', splash: '#5b9bd5' };

/**
 * The journey: a stone for each of the child's notes, across water, a path or a hillside, and
 * the traveller stepping from stone to stone. A wobble rocks them; a splash wets their feet.
 * Nobody falls in, and nothing is lost.
 */
export class JourneyScene {
  private stones: HTMLElement[] = [];
  private traveller: HTMLElement | null = null;

  constructor(private readonly host: HTMLElement) {}

  start(routeId: RouteId, steps: number): void {
    this.host.dataset.route = routeId;
    this.host.replaceChildren();
    const ground = document.createElement('div');
    ground.className = 'ground';
    this.host.append(ground);
    this.stones = Array.from({ length: steps }, (_, i) => {
      const s = document.createElement('i');
      s.className = 'stone';
      s.style.left = `${((i + 1) / (steps + 1)) * 100}%`;
      s.style.background = STONE.todo;
      this.host.append(s);
      return s;
    });
    const t = document.createElement('b');
    t.className = 'traveller';
    t.innerHTML = RUNNER;
    t.style.left = '0%';
    this.host.append(t);
    this.traveller = t;
  }

  /** The step onto stone `i`: coloured by how it went, and the traveller moves there. */
  step(i: number, result: StepResult): void {
    const stone = this.stones[i];
    const t = this.traveller;
    if (!stone || !t) return;
    stone.style.background = STONE[result];
    t.style.left = `calc(${((i + 1) / (this.stones.length + 1)) * 100}% - 17px)`;
    t.classList.remove('hop', 'wobble', 'splash');
    void t.offsetWidth;
    t.classList.add(result === 'sure' ? 'hop' : result === 'splash' ? 'splash' : 'wobble');
  }

  /** The far bank. */
  arrive(): void {
    if (this.traveller) this.traveller.style.left = 'calc(100% - 34px)';
  }
}
