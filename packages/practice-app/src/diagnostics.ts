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
  /** From long animation frames (over 50ms): time in scripts, in style and layout, and in drawing. */
  longFrames: number;
  scriptMs: number;
  layoutMs: number;
  renderMs: number;
  /** Time in scripts by where they started, biggest first. */
  culprits: Map<string, number>;
}

const fresh = (): Stats => ({ frames: 0, slowFrames: 0, worstFrame: 0, timerGaps: 0, worstTimer: 0, notes: 0, lateNotes: 0, worstLate: 0, clockStalls: 0, worstStall: 0, errors: 0, lastError: '', longFrames: 0, scriptMs: 0, layoutMs: 0, renderMs: 0, culprits: new Map() });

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
let observer: PerformanceObserver | null = null;

interface LongFrame {
  startTime: number;
  duration: number;
  renderStart: number;
  styleAndLayoutStart: number;
  scripts?: Array<{ startTime: number; duration: number; invoker: string; invokerType: string; sourceFunctionName: string; sourceCharPosition: number; forcedStyleAndLayoutDuration: number }>;
}

export function startTimingCheck(): void {
  if (box) return;
  box = document.createElement('div');
  box.id = 'timingCheckBox';
  box.style.cssText =
    'position:fixed;z-index:9999;left:6px;bottom:6px;max-width:min(96vw,420px);padding:6px 8px;border-radius:8px;font:11px/1.3 ui-monospace,monospace;background:rgba(0,0,0,.78);color:#fff;white-space:pre-wrap;pointer-events:none';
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

  // Where long frames go (Chrome 123+): scripts (and which), style and layout, or drawing.
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as LongFrame[]) {
        const end = entry.startTime + entry.duration;
        stats.longFrames++;
        // Drawing: from the start of rendering to the end, less animation-frame scripts and style and layout.
        const layout = entry.styleAndLayoutStart ? end - entry.styleAndLayoutStart : 0;
        const frameScripts = (entry.scripts ?? []).filter((x) => entry.renderStart && x.startTime >= entry.renderStart).reduce((t, x) => t + x.duration, 0);
        stats.renderMs += entry.renderStart ? Math.max(0, end - entry.renderStart - frameScripts - layout) : 0;
        stats.layoutMs += layout;
        for (const script of entry.scripts ?? []) {
          stats.scriptMs += script.duration;
          const where = `${script.invoker || script.invokerType || '?'} ${script.sourceFunctionName || ''}@${script.sourceCharPosition ?? '?'}`.slice(0, 70);
          stats.culprits.set(where, (stats.culprits.get(where) ?? 0) + script.duration);
          if (script.forcedStyleAndLayoutDuration) stats.layoutMs += script.forcedStyleAndLayoutDuration;
        }
      }
    });
    observer.observe({ type: 'long-animation-frame', buffered: false });
  } catch {
    observer = null;
  }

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
  observer?.disconnect();
  observer = null;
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
    `Playback check · WebView ${chrome}`,
    `Frames ${stats.frames}, slow ${stats.slowFrames}, worst ${ms(stats.worstFrame)}`,
    `Timer held up ${stats.timerGaps}×, worst ${ms(stats.worstTimer)}`,
    `Notes ${stats.notes}, late ${stats.lateNotes}, worst ${ms(stats.worstLate * 1000)}`,
    `Audio clock stalls ${stats.clockStalls}, worst ${ms(stats.worstStall)}${ctx ? ` · ${ctx.sampleRate}Hz, base ${ms((ctx.baseLatency ?? 0) * 1000)}, out ${ms((ctx.outputLatency ?? 0) * 1000)}` : ''}`,
    stats.errors ? `Errors ${stats.errors}: ${stats.lastError}` : 'No errors',
    `Long frames ${stats.longFrames}: scripts ${ms(stats.scriptMs)}, layout ${ms(stats.layoutMs)}, drawing ${ms(stats.renderMs)}`,
    ...[...stats.culprits].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([where, t]) => `  ${ms(t)} ${where}`),
  ].join('\n');
}

/** What the playback check box shows, to copy and send; empty when it's off. */
export function timingCheckText(): string {
  if (!box) return '';
  show(performance.now());
  return box.textContent ?? '';
}
