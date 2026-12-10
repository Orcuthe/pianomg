/**
 * PianOMG with KeyQuest inside: two pages of one app, sharing the device's storage. PianOMG writes
 * what KeyQuest needs (the pupils, who's practising, the input) before opening it; KeyQuest writes
 * back who's playing, which PianOMG takes up when it opens again.
 */

export interface SharedPupil {
  id: string;
  name: string;
}

export interface Shared {
  pupils: SharedPupil[];
  /** Who's practising (PianOMG) or playing (KeyQuest). */
  current: string | null;
  /** PianOMG's input: KeyQuest uses the same. */
  input: 'piano' | 'mic' | 'keys' | 'off';
  /**
   * How late a note played in time with what is heard arrives, in seconds, for that input: the sound's delay
   * reaching the pupil and the piano's (or microphone's) own, from PianOMG's timing check. `checked` is false while
   * either is still a guess. KeyQuest uses it rather than a check of its own.
   */
  timing?: { seconds: number; checked: boolean };
}

const KEY = 'pianomg-shared';
/** KeyQuest's page inside the PianOMG app, beside PianOMG's own index.html. */
export const KEYQUEST_PAGE = 'keyquest.html';

/** True on KeyQuest's page inside the PianOMG app (as opposed to the standalone KeyQuest app). */
export function insidePianomg(path = typeof location === 'undefined' ? '' : location.pathname): boolean {
  return path.endsWith(`/${KEYQUEST_PAGE}`) || path === KEYQUEST_PAGE;
}

export function readShared(): Shared | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Shared> | null;
    if (!d || !Array.isArray(d.pupils)) return null;
    const pupils = d.pupils.filter((p): p is SharedPupil => !!p && typeof p.id === 'string' && typeof p.name === 'string');
    const input = d.input === 'piano' || d.input === 'mic' || d.input === 'keys' || d.input === 'off' ? d.input : 'keys';
    const t = d.timing;
    const timing = t && typeof t.seconds === 'number' && Number.isFinite(t.seconds) ? { seconds: Math.max(0, t.seconds), checked: !!t.checked } : undefined;
    return { pupils, current: typeof d.current === 'string' ? d.current : null, input, ...(timing ? { timing } : {}) };
  } catch {
    return null;
  }
}

const BACK = 'pianomg-from-keyquest';

/** KeyQuest, about to go back to PianOMG: so PianOMG takes up who played, this once. */
export function handBack(): void {
  try {
    sessionStorage.setItem(BACK, '1');
  } catch {
    // Without it, PianOMG simply opens as it was.
  }
}

/** PianOMG, opening: true (once) when KeyQuest has just handed back. */
export function handedBack(): boolean {
  try {
    const back = sessionStorage.getItem(BACK) === '1';
    sessionStorage.removeItem(BACK);
    return back;
  } catch {
    return false;
  }
}

export function writeShared(shared: Shared): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(shared));
  } catch {
    // Storage full or private: KeyQuest then starts with no pupils and says so.
  }
}
