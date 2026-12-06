import { audio } from './audio.js';

/**
 * A playback timing check, shown over the practice screen when turned on in Settings > Help. It measures what can make
 * music play late or in a rush on a slow device, so a screenshot says where the trouble is:
 * - the page: how long it went without a chance to run (a frame, or the scheduler's timer, held up);
 * - the sound: whether the audio clock stalls or jumps, and notes handed over too late to play on time;
 * - errors thrown while playing.
 */
const KEY = 'pianomg:timingCheck';

interface Stats {
  frames: number;
  slowFrames: number;
  worstFrame: number;
  timerGaps: number;
  worstTimer: number;
  notes: number;
  lateNotes: number;
  worstLate: number;
  clockStalls: number;
  worstStall: number;
  errors: number;
  lastError: string;
}

const fresh = (): Stats => ({ frames: 0, slowFrames: 0, worstFrame: 0, timerGaps: 0, worstTimer: 0, notes: 0, lateNotes: 0, worstLate: 0, clockStalls: 0, worstStall: 0, errors: 0, lastError: '' });

export function timingCheckOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setTimingCheck(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // no storage: on for this visit only
  }
  if (on) startTimingCheck();
  else stopTimingCheck();
}

let box: HTMLElement | null = null;
let stats = fresh();
let raf = 0;
let timer = 0;
let shown = 0;

export function startTimingCheck(): void {
  if (box) return;
  box = document.createElement('div');
  box.id = 'timingCheckBox';
  box.style.cssText =
    'position:fixed;z-index:9999;left:6px;bottom:6px;max-width:min(96vw,420px);padding:6px 8px;border-radius:8px;font:12px/1.35 ui-monospace,monospace;background:rgba(0,0,0,.78);color:#fff;white-space:pre-wrap;pointer-events:auto';
  box.title = 'Tap to reset';
  box.addEventListener('click', () => (stats = fresh()));
  document.body.append(box);
  stats = fresh();

  // Notes handed to the synth after the moment they should sound.
  const instrument = audio.instrument as unknown as { playNote: (n: { time: number }) => void; __timed?: boolean };
  if (!instrument.__timed) {
    const play = instrument.playNote;
    instrument.playNote = (n) => {
      if (box) {
        const now = audio.ctx?.currentTime ?? 0;
        stats.notes++;
        const late = now - n.time;
        if (late > 0.005) {
          stats.lateNotes++;
          stats.worstLate = Math.max(stats.worstLate, late);
        }
      }
      play(n);
    };
    instrument.__timed = true;
  }

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  // The page's frames, and the audio clock against the page's clock.
  let lastFrame = performance.now();
  let lastAudio = audio.ctx?.currentTime ?? 0;
  let audioStill = lastFrame;
  const frame = (t: number) => {
    const gap = t - lastFrame;
    lastFrame = t;
    stats.frames++;
    if (gap > 50) stats.slowFrames++;
    stats.worstFrame = Math.max(stats.worstFrame, gap);
    const ctx = audio.ctx;
    if (ctx && ctx.state === 'running') {
      const now = ctx.currentTime;
      if (now !== lastAudio) {
        if (t - audioStill > 80) {
          stats.clockStalls++;
          stats.worstStall = Math.max(stats.worstStall, t - audioStill);
        }
        audioStill = t;
        lastAudio = now;
      }
    }
    if (t - shown > 250) show(t);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  // A timer like the music scheduler's: how late it runs.
  let lastTick = performance.now();
  timer = window.setInterval(() => {
    const t = performance.now();
    const gap = t - lastTick - 25;
    lastTick = t;
    if (gap > 100) stats.timerGaps++;
    stats.worstTimer = Math.max(stats.worstTimer, gap);
  }, 25);
}

export function stopTimingCheck(): void {
  cancelAnimationFrame(raf);
  window.clearInterval(timer);
  window.removeEventListener('error', onError);
  window.removeEventListener('unhandledrejection', onRejection);
  box?.remove();
  box = null;
}

function onError(e: ErrorEvent) {
  stats.errors++;
  stats.lastError = String(e.message ?? e.error ?? '').slice(0, 120);
}

function onRejection(e: PromiseRejectionEvent) {
  stats.errors++;
  stats.lastError = String((e.reason as Error)?.message ?? e.reason ?? '').slice(0, 120);
}

function show(t: number) {
  shown = t;
  if (!box) return;
  const ms = (n: number) => `${Math.round(n)}ms`;
  const ctx = audio.ctx;
  const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? '?';
  box.textContent = [
    `Timing check (tap to reset) · WebView ${chrome}`,
    `Frames ${stats.frames}, slow ${stats.slowFrames}, worst ${ms(stats.worstFrame)}`,
    `Timer held up ${stats.timerGaps}×, worst ${ms(stats.worstTimer)}`,
    `Notes ${stats.notes}, late ${stats.lateNotes}, worst ${ms(stats.worstLate * 1000)}`,
    `Audio clock stalls ${stats.clockStalls}, worst ${ms(stats.worstStall)}${ctx ? ` · ${ctx.sampleRate}Hz, base ${ms((ctx.baseLatency ?? 0) * 1000)}, out ${ms((ctx.outputLatency ?? 0) * 1000)}` : ''}`,
    stats.errors ? `Errors ${stats.errors}: ${stats.lastError}` : 'No errors',
  ].join('\n');
}
