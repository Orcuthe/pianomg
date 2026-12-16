/** Colours used to draw the roll. Any CSS colour string works. */
export interface RollColors {
  background: string;
  rightHand: string;
  leftHand: string;
  /** Text drawn on top of notes (fingering and note names). */
  noteText: string;
  /** Bar lines and key guides in the falling-notes area. */
  grid: string;
  /** Bar numbers and key labels. */
  label: string;
  whiteKey: string;
  blackKey: string;
  keyEdge: string;
  /** Shading over the bars of an A–B loop. */
  loop: string;
  /** Keys the learner is pressing, such as from a digital piano. */
  pressed: string;
  /** A key the learner played that wasn't due (see `RollFrame.wrong`). */
  wrong: string;
  /** A note played right and dead on time (see `RollFrame.marks`): drawn green like any right note; this gold is its sparkle, the small cloud at the keys. */
  perfect: string;
  /** A note played right, or the right note a little early or late. */
  hit: string;
  /** A note that was due and not played. */
  missed: string;
  /** The rest of a long note cut off very early (see `RollFrame.holds`). */
  short: string;
}

export const DEFAULT_COLORS: RollColors = {
  background: '#ffffff',
  rightHand: '#f2542d',
  leftHand: '#3b48d1',
  noteText: '#ffffff',
  grid: '#e3e3ea',
  label: '#5d5d6b',
  whiteKey: '#ffffff',
  blackKey: '#1d1d24',
  keyEdge: '#b9b9c6',
  loop: 'rgba(255, 214, 10, 0.18)',
  pressed: '#4a4a57',
  wrong: '#c2187a',
  perfect: '#e0a800',
  hit: '#17a34a',
  missed: '#b4b4c0',
  short: '#a3a3b2',
};

export const DARK_COLORS: RollColors = {
  background: '#121218',
  rightHand: '#ff7a57',
  leftHand: '#7d88ff',
  noteText: '#ffffff',
  grid: '#2a2a36',
  label: '#a4a4b4',
  whiteKey: '#ececf2',
  blackKey: '#1d1d24',
  keyEdge: '#55556a',
  loop: 'rgba(255, 214, 10, 0.12)',
  pressed: '#55556a',
  wrong: '#ff6ec7',
  perfect: '#f2be2a',
  hit: '#3ccf6e',
  missed: '#5e5e70',
  short: '#6c6c80',
};

const CSS_NAMES: Record<keyof RollColors, string> = {
  background: '--pianomg-background',
  rightHand: '--pianomg-right-hand',
  leftHand: '--pianomg-left-hand',
  noteText: '--pianomg-note-text',
  grid: '--pianomg-grid',
  label: '--pianomg-label',
  whiteKey: '--pianomg-white-key',
  blackKey: '--pianomg-black-key',
  keyEdge: '--pianomg-key-edge',
  loop: '--pianomg-loop',
  pressed: '--pianomg-pressed',
  wrong: '--pianomg-wrong',
  perfect: '--pianomg-perfect',
  hit: '--pianomg-hit',
  missed: '--pianomg-missed',
  short: '--pianomg-short',
};

/**
 * Reads colours from CSS custom properties such as `--pianomg-right-hand` on `element`,
 * so a page can theme the roll from its stylesheet (light-dark() and var() work too).
 * Properties that are not set keep their value from `fallback`.
 */
export function colorsFromCss(element: Element, fallback: RollColors = DEFAULT_COLORS): RollColors {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  if (!view) return { ...fallback };
  // Canvas can't use var() or light-dark(), so let the browser resolve each colour on a hidden probe.
  const probe = doc.createElement('span');
  probe.style.display = 'none';
  element.appendChild(probe);
  const result = { ...fallback };
  try {
    const declared = view.getComputedStyle(element);
    for (const key of Object.keys(CSS_NAMES) as Array<keyof RollColors>) {
      const name = CSS_NAMES[key];
      if (!declared.getPropertyValue(name).trim()) continue;
      probe.style.color = '';
      probe.style.color = `var(${name})`;
      const resolved = view.getComputedStyle(probe).color;
      if (resolved) result[key] = resolved;
    }
  } finally {
    probe.remove();
  }
  return result;
}
