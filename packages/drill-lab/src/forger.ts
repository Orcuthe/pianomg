/**
 * The Master Forger: the old smith who keeps the Forge, and the rules of it. He greets new smiths,
 * explains what each step needs, and says, at every locked door, what is still to do.
 */

const PORTRAIT = `<svg viewBox="0 0 64 64" aria-hidden="true">
<circle cx="32" cy="32" r="31" fill="#3a2a20"/>
<path d="M10 64 Q12 44 32 42 Q52 44 54 64 Z" fill="#6b4a2b"/>
<path d="M22 64 V48 H42 V64 Z" fill="#8a5a33"/>
<circle cx="32" cy="27" r="13" fill="#e8b48a"/>
<path d="M19 26 Q18 12 32 11 Q46 12 45 26 Q42 18 32 18 Q22 18 19 26 Z" fill="#c9c9c9"/>
<path d="M20 30 Q22 48 32 50 Q42 48 44 30 Q40 38 32 38 Q24 38 20 30 Z" fill="#dcdcdc"/>
<path d="M26 33 Q32 36 38 33" stroke="#9a6b4a" stroke-width="1.5" fill="none"/>
<circle cx="27" cy="26" r="1.6" fill="#1b1d22"/><circle cx="37" cy="26" r="1.6" fill="#1b1d22"/>
<path d="M23 22 L30 23 M34 23 L41 22" stroke="#9a9a9a" stroke-width="2.2" stroke-linecap="round"/>
</svg>`;

/** The Master Forger saying something: his face, and a speech bubble. */
export function forgerSays(text: string | Node[], extra?: Node[]): HTMLElement {
  const box = document.createElement('div');
  box.className = 'forger';
  const face = document.createElement('div');
  face.className = 'face';
  face.innerHTML = PORTRAIT;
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
