import { parseMusicXml } from '@pianomg/score-model';
import { PracticePlayer } from '@pianomg/practice-player';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defineControls, describePosition, type PlayerLike } from '../src/index.js';

// Three bars of 3/4 at 120 bpm.
const bar = (n: number) =>
  `<measure number="${n}">${n === 1 ? '<attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>' : ''}<note><pitch><step>C</step><octave>5</octave></pitch><duration>3</duration></note></measure>`;
const score = parseMusicXml(
  `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${bar(1)}${bar(2)}${bar(3)}</part></score-partwise>`,
);

let clock: { currentTime: number };
let player: PracticePlayer;

beforeAll(() => defineControls());
beforeEach(() => {
  document.body.innerHTML = '';
  clock = { currentTime: 0 };
  player = new PracticePlayer(score, {
    clock,
    instrument: { playNote() {}, stopAll() {} },
    metronome: { click() {} },
    ticker: { start() {}, stop() {} },
  });
});

function mount<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] & { player?: PlayerLike } {
  const el = document.createElement(tag) as HTMLElementTagNameMap[K] & { player?: PlayerLike };
  document.body.append(el);
  el.player = player;
  return el;
}
const q = <T extends Element = HTMLElement>(el: Element, selector: string) => el.shadowRoot!.querySelector(selector) as T;

describe('position text', () => {
  it('says the bar and beat in the time signature', () => {
    player.seek(4); // bar 2, beat 2 in 3/4
    expect(describePosition(player)).toBe('Bar 2, beat 2');
  });

  it('says when counting in and when finished', () => {
    player.setCountIn(1);
    player.play();
    expect(describePosition(player)).toBe('Get ready…');
  });
});

describe('<pianomg-transport>', () => {
  it('plays and pauses, and shows where it is', () => {
    const el = mount('pianomg-transport');
    const play = q<HTMLButtonElement>(el, '#play');
    expect(play.textContent).toBe('Play');
    play.click();
    expect(player.state).toBe('playing');
    expect(play.textContent).toBe('Pause');
    expect(play.getAttribute('aria-pressed')).toBe('true');
    play.click();
    expect(player.state).toBe('paused');
    player.seekToBar(2);
    el.refresh();
    expect(q(el, '#status').textContent).toBe('Bar 3, beat 1');
    q<HTMLButtonElement>(el, '#stop').click();
    expect(player.position).toBe(0);
  });
});

describe('<pianomg-tempo>', () => {
  it('sets the speed from the slider and presets, and shows the tempo', () => {
    const el = mount('pianomg-tempo');
    const slider = q<HTMLInputElement>(el, '#speed');
    slider.value = '60';
    slider.dispatchEvent(new Event('input'));
    expect(player.speed).toBe(0.6);
    expect(q(el, '#pct').textContent).toBe('60%');
    expect(q(el, '#bpm').textContent).toBe('72 of 120 bpm');
    q<HTMLButtonElement>(el, '[data-speed="75"]').click();
    expect(player.speed).toBe(0.75);
    expect(q(el, '[data-speed="75"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('follows speed changes made elsewhere', () => {
    const el = mount('pianomg-tempo');
    player.setSpeed(0.5);
    expect(q(el, '#pct').textContent).toBe('50%');
    expect(q<HTMLInputElement>(el, '#speed').value).toBe('50');
  });

  it('takes its own presets and range', () => {
    const el = document.createElement('pianomg-tempo');
    el.setAttribute('presets', '40,60');
    el.setAttribute('min', '20');
    document.body.append(el);
    el.player = player;
    expect([...el.shadowRoot!.querySelectorAll('[data-speed]')].map((b) => b.textContent)).toEqual(['40%', '60%']);
    expect(q<HTMLInputElement>(el, '#speed').min).toBe('20');
  });
});

describe('<pianomg-hands>', () => {
  it('mutes the other hand', () => {
    const el = mount('pianomg-hands');
    q<HTMLButtonElement>(el, '[data-hands="right"]').click();
    expect(player.isHandMuted('left')).toBe(true);
    expect(player.isHandMuted('right')).toBe(false);
    expect(q(el, '[data-hands="right"]').getAttribute('aria-checked')).toBe('true');
    q<HTMLButtonElement>(el, '[data-hands="both"]').click();
    expect(player.isHandMuted('left')).toBe(false);
  });

  it('moves with the arrow keys', () => {
    const el = mount('pianomg-hands');
    q(el, '[data-hands="both"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(el.value).toBe('right');
  });
});

describe('<pianomg-loop>', () => {
  it('loops the chosen bars and remembers them when turned off', () => {
    const el = mount('pianomg-loop');
    const from = q<HTMLSelectElement>(el, '#from');
    const to = q<HTMLSelectElement>(el, '#to');
    expect([...from.options].map((o) => o.textContent)).toEqual(['1', '2', '3']);
    to.value = '2';
    to.dispatchEvent(new Event('change'));
    expect(player.loop).toEqual({ start: 0, end: 9 });
    expect(q<HTMLInputElement>(el, '#on').checked).toBe(true);
    const on = q<HTMLInputElement>(el, '#on');
    on.checked = false;
    on.dispatchEvent(new Event('change'));
    expect(player.loop).toBeNull();
    on.checked = true;
    on.dispatchEvent(new Event('change'));
    expect(player.loop).toEqual({ start: 0, end: 9 });
  });

  it('keeps the range the right way round', () => {
    const el = mount('pianomg-loop');
    const from = q<HTMLSelectElement>(el, '#from');
    from.value = '2';
    from.dispatchEvent(new Event('change'));
    expect(player.loop).toEqual({ start: 6, end: 9 });
    expect(q<HTMLSelectElement>(el, '#to').value).toBe('2');
  });

  it('shows a loop set elsewhere', () => {
    const el = mount('pianomg-loop');
    player.setLoopBars(1, 1);
    expect(q<HTMLInputElement>(el, '#on').checked).toBe(true);
    expect(q<HTMLSelectElement>(el, '#from').value).toBe('1');
    expect(q<HTMLSelectElement>(el, '#to').value).toBe('1');
  });
});

describe('<pianomg-loop compact>', () => {
  it('shows the bar choices only while the loop is on', () => {
    const el = document.createElement('pianomg-loop') as HTMLElement & { player?: PlayerLike };
    el.setAttribute('compact', '');
    document.body.append(el);
    el.player = player;
    const range = q(el, '#range');
    expect(range.style.display).toBe('none');
    player.setLoopBars(0, 1);
    expect(range.style.display).toBe('');
    player.clearLoop();
    expect(range.style.display).toBe('none');
  });
});

describe('<pianomg-click>', () => {
  it('turns on the metronome and count-in', () => {
    const el = mount('pianomg-click');
    const metro = q<HTMLInputElement>(el, '#metro');
    metro.checked = true;
    metro.dispatchEvent(new Event('change'));
    expect(player.metronomeOn).toBe(true);
    const count = q<HTMLInputElement>(el, '#count');
    count.checked = true;
    count.dispatchEvent(new Event('change'));
    expect(player.countInBars).toBe(1);
  });
});

describe('<pianomg-view-mode>', () => {
  it('announces the chosen view', () => {
    const el = document.createElement('pianomg-view-mode');
    document.body.append(el);
    const seen: string[] = [];
    el.addEventListener('change', (e) => seen.push((e as CustomEvent).detail.value));
    expect(el.value).toBe('sheet');
    q<HTMLButtonElement>(el, '[data-value="falling"]').click();
    expect(seen).toEqual(['falling']);
    expect(el.getAttribute('value')).toBe('falling');
    expect(q(el, '[data-value="falling"]').getAttribute('aria-checked')).toBe('true');
  });
});

describe('<pianomg-practice-controls>', () => {
  it('passes the player to every control, even if set before it was added to the page', () => {
    const el = document.createElement('pianomg-practice-controls');
    el.player = player;
    document.body.append(el);
    const parts = [...el.shadowRoot!.querySelectorAll('[data-part]')] as Array<HTMLElement & { player?: PlayerLike }>;
    expect(parts).toHaveLength(5);
    expect(parts.every((p) => p.player === player)).toBe(true);
    const tempo = parts[1]!;
    player.setSpeed(0.8);
    expect(tempo.shadowRoot!.querySelector('#pct')!.textContent).toBe('80%');
  });
});
