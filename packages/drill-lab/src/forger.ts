/**
 * The Master Forger: the smith who keeps the Forge, and the rules of it: greets new smiths,
 * explains what each step needs, and says, at every locked door, what is still to do.
 */

import { face as paintedFace } from './art.js';

const PORTRAIT = `<svg viewBox="0 0 96 96" aria-hidden="true">
<defs>
<radialGradient id="fgGlow" cx=".5" cy=".75" r=".7"><stop offset="0" stop-color="#ffb35c"/><stop offset=".55" stop-color="#b4512a"/><stop offset="1" stop-color="#3a1f16"/></radialGradient>
<linearGradient id="fgSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0c49a"/><stop offset="1" stop-color="#d79a6c"/></linearGradient>
<linearGradient id="fgBeard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9e6e1"/><stop offset="1" stop-color="#b9b3aa"/></linearGradient>
<clipPath id="fgClip"><circle cx="48" cy="48" r="46"/></clipPath>
</defs>
<circle cx="48" cy="48" r="47" fill="#2b1a12"/>
<g clip-path="url(#fgClip)">
<rect width="96" height="96" fill="url(#fgGlow)"/>
<g opacity=".55" fill="#ffd27a"><circle cx="14" cy="70" r="1.4"/><circle cx="20" cy="58" r="1"/><circle cx="82" cy="64" r="1.3"/><circle cx="76" cy="52" r="1"/></g>
<path d="M70 14 L86 30" stroke="#6b4a2b" stroke-width="5" stroke-linecap="round"/>
<rect x="76" y="6" width="20" height="12" rx="2" transform="rotate(45 86 12)" fill="#5d6670" stroke="#2f3439" stroke-width="1.5"/>
<path d="M8 96 Q10 70 30 64 L48 70 L66 64 Q86 70 88 96 Z" fill="#4a3426"/>
<path d="M28 96 V72 Q48 80 68 72 V96 Z" fill="#7a4e2c" stroke="#4e3019" stroke-width="1.5"/>
<path d="M33 68 L30 96 M63 68 L66 96" stroke="#3b2414" stroke-width="3"/>
<circle cx="48" cy="86" r="3" fill="#c9a24a" stroke="#7a5a1c" stroke-width="1"/>
<path d="M36 56 Q48 62 60 56 V66 Q48 72 36 66 Z" fill="#d79a6c"/>
<ellipse cx="48" cy="36" rx="17" ry="19" fill="url(#fgSkin)"/>
<ellipse cx="31" cy="38" rx="3.5" ry="5" fill="#d79a6c"/><ellipse cx="65" cy="38" rx="3.5" ry="5" fill="#d79a6c"/>
<path d="M31 30 Q30 20 36 16 Q34 24 35 30 Z M65 30 Q66 20 60 16 Q62 24 61 30 Z" fill="#cfcac2"/>
<path d="M36 22 Q48 18 60 22" stroke="#c98d63" stroke-width="1" fill="none" opacity=".6"/>
<path d="M37 31 Q41 27 45 30" stroke="#d8d3cb" stroke-width="3.4" stroke-linecap="round" fill="none"/>
<path d="M51 30 Q55 27 59 31" stroke="#d8d3cb" stroke-width="3.4" stroke-linecap="round" fill="none"/>
<ellipse cx="41.5" cy="35" rx="2.3" ry="2" fill="#fff"/><ellipse cx="54.5" cy="35" rx="2.3" ry="2" fill="#fff"/>
<circle cx="42" cy="35.3" r="1.4" fill="#2a3b4d"/><circle cx="54" cy="35.3" r="1.4" fill="#2a3b4d"/>
<path d="M48 35 Q46 42 44 44 Q48 46 52 44 Q50 42 48 35 Z" fill="#c98d63"/>
<path d="M34 42 Q36 64 48 74 Q60 64 62 42 Q58 50 48 49 Q38 50 34 42 Z" fill="url(#fgBeard)"/>
<path d="M44 47 Q48 44 52 47 Q48 49 44 47 Z" fill="#cfc9c0"/>
<path d="M40 50 Q42 58 44 62 M48 51 V66 M56 50 Q54 58 52 62" stroke="#a8a198" stroke-width="1" fill="none"/>
<rect x="44.5" y="66" width="7" height="4" rx="1.5" fill="#c9a24a" stroke="#7a5a1c" stroke-width=".8"/>
<path d="M58 30 Q61 33 60 37" stroke="#3a2a20" stroke-width="1.2" fill="none" opacity=".35"/>
<ellipse cx="57" cy="42" rx="3" ry="1.6" fill="#3a2a20" opacity=".18"/>
</g>
<circle cx="48" cy="48" r="46" fill="none" stroke="#c9a24a" stroke-width="2"/>
</svg>`;

let copies = 0;
/**
 * A copy of the portrait with its own gradient and clip ids: copies sharing ids lose their colours
 * whenever the first copy is on a hidden screen.
 */
export function portrait(): string {
  const id = `fg${++copies}`;
  return PORTRAIT.replace(/fg(Glow|Skin|Beard|Clip)/g, `${id}$1`);
}

/** The Master Forger saying something: the painted face (or the drawn one), and a speech bubble. */
export function forgerSays(text: string | Node[], extra?: Node[]): HTMLElement {
  const box = document.createElement('div');
  box.className = 'forger';
  const face = paintedFace('forger', portrait);
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  const name = document.createElement('b');
  name.textContent = 'The Master Forger';
  bubble.append(name);
  if (typeof text === 'string') bubble.append(Object.assign(document.createElement('p'), { textContent: text }));
  else bubble.append(...text);
  if (extra) bubble.append(...extra);
  box.append(face, bubble);
  return box;
}

/**
 * The Master Forger as an overlay, over whatever was tapped: closed by its button, by tapping
 * outside it, or by the Escape key.
 */
export function forgerPop(text: string | Node[], extra?: Node[], closeLabel = 'OK'): void {
  document.querySelector('.forgerpop')?.remove();
  const back = document.createElement('div');
  back.className = 'forgerpop';
  back.setAttribute('role', 'dialog');
  back.setAttribute('aria-modal', 'true');
  const card = document.createElement('div');
  card.className = 'card';
  const close = Object.assign(document.createElement('button'), { className: 'small close', textContent: closeLabel });
  const shut = () => {
    back.remove();
    document.removeEventListener('keydown', esc);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') shut();
  };
  close.addEventListener('click', shut);
  back.addEventListener('click', (e) => {
    if (e.target === back) shut();
  });
  document.addEventListener('keydown', esc);
  const row = Object.assign(document.createElement('div'), { className: 'row' });
  row.append(close);
  card.append(forgerSays(text, [...(extra ?? []), row]));
  back.append(card);
  document.body.append(back);
  close.focus();
}

/** A checklist of what's needed, ticked or not. */
export function checklist(checks: ReadonlyArray<{ label: string; done: boolean }>): HTMLElement {
  const ul = document.createElement('ul');
  ul.className = 'checks';
  for (const c of checks) {
    const li = document.createElement('li');
    li.className = c.done ? 'done' : 'todo';
    li.textContent = c.label;
    ul.append(li);
  }
  return ul;
}

/** The three steps, for a new smith (and for "?"). */
export const INTRO: readonly string[] = [
  "Welcome to my Forge. Here's how it works. First, practise. Practice is cold metal: no clock, no hurry. Play every note right first time and the practice passes.",
  'Pass enough practices and I let you near the fire. Hot forging makes the real thing, against the clock, from ingots of metal. The better you play, the finer it comes out. Forge it Fine and you have the skill for the next one, once you have its blueprint.',
  "Forge something Flawless, and the master forge opens for it: no landmark lines, a fiercer heat, no potions. Master-forged pieces are the finest there are. Now: weapons, armour or something special?",
];
