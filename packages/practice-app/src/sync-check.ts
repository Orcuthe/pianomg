import { audio } from './audio.js';
import { $ } from './ui.js';

/** Clicks per minute while lining up: slow enough to judge each one. */
const BPM = 80;
/** Each tap of Earlier or Later moves the marker by this much, in seconds. */
const STEP = 0.01;
const MAX = 0.6;

/**
 * Line up the sound and the picture: clicks play on a steady beat while a marker sweeps across four lines, one per
 * click, drawn as if the sound took `start` seconds to be heard. The person moves the marker earlier or later until
 * it crosses each line just as they hear the click. Resolves with the sound delay found, in seconds, or null if
 * cancelled. Nothing needs the piano: it is the tablet's own speaker that is being timed.
 */
export function lineUp(start: number): Promise<number | null> {
  const ctx = audio.ensure();
  const sheet = $<HTMLDialogElement>('syncSheet');
  const marker = $('syncMarker');
  const spb = 60 / BPM;
  let delay = Math.min(MAX, Math.max(0, start));
  // The first click a moment from now; then one every beat, scheduled a little ahead.
  const t0 = ctx.currentTime + 0.5;
  let next = 0;
  let raf = 0;
  const show = () => ($('syncValue').textContent = `${Math.round(delay * 1000)} ms`);
  const frame = () => {
    while (t0 + next * spb < ctx.currentTime + 0.3) {
      audio.metronome?.click(t0 + next * spb, next % 4 === 0);
      next++;
    }
    // The beat being heard now, over a bar of four: the marker crosses line k as click k is heard.
    const heard = (ctx.currentTime - delay - t0) / spb;
    const along = (((heard + 0.5) % 4) + 4) % 4;
    marker.style.left = `${(along / 4) * 100}%`;
    raf = requestAnimationFrame(frame);
  };
  show();
  raf = requestAnimationFrame(frame);
  sheet.showModal();
  return new Promise((resolve) => {
    const done = (value: number | null) => {
      cancelAnimationFrame(raf);
      for (const off of offs) off();
      sheet.close();
      resolve(value);
    };
    const on = (id: string, fn: () => void) => {
      const el = $(id);
      el.addEventListener('click', fn);
      return () => el.removeEventListener('click', fn);
    };
    const nudge = (by: number) => () => {
      delay = Math.min(MAX, Math.max(0, Math.round((delay + by) * 1000) / 1000));
      show();
    };
    const cancel = () => done(null);
    const offs = [
      // A later marker means the sound takes longer to be heard.
      on('syncLater', nudge(STEP)),
      on('syncEarlier', nudge(-STEP)),
      on('syncSave', () => done(delay)),
      on('syncCancel', cancel),
      () => sheet.removeEventListener('cancel', cancel),
    ];
    sheet.addEventListener('cancel', cancel);
  });
}
