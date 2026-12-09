import { Capacitor, registerPlugin } from '@capacitor/core';
import { $ } from './ui.js';

/** The app's own screen plug-in (Android): dims the screen while the app sleeps. */
const Screen = registerPlugin<{ dim(options: { on: boolean }): Promise<unknown> }>('Screen');

/** Nothing happening for this long (no notes, taps or music): the app goes to sleep. */
export const SLEEP_MINUTES = 10;

export interface SleepHost {
  /** The music is playing or the pupil is being marked: never asleep then. */
  busy(): boolean;
  /** Going to sleep: let go of what uses power (the piano, the microphone, the sound). Returns how to wake. */
  sleep(): Promise<() => Promise<void> | void>;
}

/**
 * Sleep when left alone: after `SLEEP_MINUTES` with no notes, taps or music, the screen dims to its lowest behind a
 * dark "Asleep" screen and the host lets go of the piano, the microphone and the sound. A tap wakes it. The tablet's
 * own timeout still turns the screen off; the app never keeps it on. Returns `noted`, to call on each note heard.
 */
export function watchSleep(host: SleepHost, minutes = SLEEP_MINUTES): { noted(): void } {
  let last = performance.now();
  let asleep = false;
  let wake: (() => Promise<void> | void) | null = null;
  const overlay = $('sleep');

  const goToSleep = async () => {
    asleep = true;
    overlay.hidden = false;
    if (Capacitor.isNativePlatform()) void Screen.dim({ on: true }).catch(() => undefined);
    wake = await host.sleep();
  };
  const wakeUp = async () => {
    asleep = false;
    overlay.hidden = true;
    last = performance.now();
    if (Capacitor.isNativePlatform()) void Screen.dim({ on: false }).catch(() => undefined);
    const w = wake;
    wake = null;
    await w?.();
  };
  const noted = () => {
    last = performance.now();
    if (asleep) void wakeUp();
  };
  // While asleep, a tap wakes the app and does nothing else: it lands on the dark screen, which is only taken away
  // once the tap is over, so nothing underneath is pressed by it.
  const touched = (e: Event) => {
    if (!asleep) {
      last = performance.now();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'keydown') void wakeUp();
  };
  for (const type of ['pointerdown', 'keydown', 'wheel'] as const) document.addEventListener(type, touched, { capture: true });
  overlay.addEventListener('click', (e) => {
    e.stopPropagation();
    void wakeUp();
  });
  window.setInterval(() => {
    if (asleep || document.hidden) return;
    if (host.busy()) last = performance.now();
    else if (performance.now() - last > minutes * 60_000) void goToSleep();
  }, 15_000);
  return { noted };
}
