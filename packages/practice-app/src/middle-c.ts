import type { HeardNote } from './listening.js';

/** Middle C. */
export const MIDDLE_C = 60;
/** A button must have been showing this long before middle C presses it, so a note still sounding from the music can't. */
const SETTLE_MS = 800;

/** Whether a button can be pressed now: on screen, enabled, and not behind an open dialog it isn't part of. */
function pressable(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || !el.getClientRects().length) return false;
  const dialog = el.closest('dialog');
  if (dialog) return dialog.open;
  return !document.querySelector('dialog[open]');
}

/**
 * Middle C presses the button the pupil would tap next (any button marked `data-middle-c`: Start, Next,
 * Carry on), so their hands can stay on the keys. Not while the music plays or the pupil is being marked
 * (`busy`), and only once the button has been showing for a moment. While a piano or microphone is
 * listening, `body.keysOn` shows the "tap here or press middle C" hints.
 */
export function middleCPresses(listening: { onNote(listener: (note: HeardNote) => void): unknown; readonly judging: boolean }, busy: () => boolean): void {
  let current: HTMLElement | null = null;
  let since = 0;
  const find = () => [...document.querySelectorAll<HTMLElement>('[data-middle-c]')].find(pressable) ?? null;
  const check = () => {
    const el = find();
    if (el !== current) {
      current = el;
      since = performance.now();
    }
    document.body.classList.toggle('keysOn', listening.judging);
  };
  window.setInterval(check, 200);
  listening.onNote((note) => {
    if (note.type !== 'on' || note.midi !== MIDDLE_C || busy()) return;
    check();
    if (current && performance.now() - since >= SETTLE_MS) current.click();
  });
}
