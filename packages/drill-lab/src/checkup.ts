import type { MicRecording } from '@pianomg/mic-input';
import {
  BEATS,
  PACES,
  checkupPrompts,
  checkupReport,
  encodeWav,
  inAnswerTime,
  schedule,
  verdict,
  type CheckupEntry,
  type CheckupMeta,
  type HeardNote,
  type PaceId,
  type RangeId,
} from './diag.js';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { ShareFile } from './share.js';
import type { GrandStave } from './stave.js';
import { keyName } from './text.js';

const now = () => performance.now() / 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** After the last note, keep listening this long for notes the microphone reports late. */
const TAIL = 0.8;

export interface CheckupResult {
  report: string;
  summary: string;
  files: ShareFile[];
}

/**
 * Runs the guided microphone check-up: each note on a steady beat (the key lit, a count of three,
 * "Play!", hold, "Let go", a quiet gap), whatever the microphone hears, and records everything it
 * reported, and the sound. Notes are matched to the note being asked for by when they were struck,
 * not when they were reported.
 */
export class Checkup {
  active = false;
  private stopRequested = false;
  private rawAll: PlayedKey[] = [];
  private pickedAll: PlayedKey[] = [];
  private current: CheckupEntry | null = null;

  constructor(
    private readonly inputs: Inputs,
    private readonly stave: GrandStave,
    private readonly strip: KeyStrip,
    private readonly el: { prompt: HTMLElement; count: HTMLElement; heard: HTMLElement; beats: HTMLElement },
  ) {
    inputs.onRawMic = (n) => {
      if (this.active) this.rawAll.push(n);
    };
  }

  /** A note the games would have judged (one per strike). */
  picked(note: PlayedKey): void {
    if (!this.active || note.type !== 'on') return;
    this.pickedAll.push(note);
    const e = this.current;
    if (!e || note.time < e.readyAt) return;
    const right = note.midi === e.expected.pitch.midi;
    this.el.heard.textContent = `Heard: ${keyName(note.midi)}${right ? ' ✓' : ''}`;
    if (!right) this.strip.mark(note.midi, 'wrong');
  }

  stop(): void {
    this.stopRequested = true;
  }

  async run(range: RangeId, rounds: number, pace: PaceId, roomThreshold: number | null): Promise<CheckupResult | null> {
    await this.inputs.connect('mic');
    const mic = this.inputs.mic;
    if (!mic) throw new Error('The microphone could not be started. Check the app has permission to use it.');
    const prompts = checkupPrompts(range, rounds);
    this.strip.fit(prompts.map((n) => n.pitch.midi));
    this.stopRequested = false;
    this.rawAll = [];
    this.pickedAll = [];
    const beat = PACES[pace];
    const labels = ['3', '2', '1', 'Play!', 'Hold', 'Let go'];
    const pills = labels.map((text) => {
      const span = document.createElement('span');
      span.textContent = text;
      return span;
    });
    this.el.beats.replaceChildren(...pills);
    this.active = true;
    try {
      const { startedAt } = mic.startRecording();
      const times = schedule(prompts.length, now() + 0.5, beat);
      const entries: CheckupEntry[] = prompts.map((expected, index) => ({ index, expected, ...times[index]!, raw: [], picked: [] }));
      let shown = -1;
      let last = entries.length - 1;
      while (!this.stopRequested) {
        const t = now();
        const i = entries.findIndex((e) => t >= e.readyAt && t < e.endAt);
        if (i < 0 && t >= entries.at(-1)!.endAt) break;
        if (i >= 0 && i !== shown) {
          shown = i;
          const e = entries[i]!;
          this.current = e;
          this.el.count.textContent = `${i + 1} of ${entries.length}`;
          this.el.heard.textContent = '';
          this.stave.render({ item: { shape: 'single', notes: [e.expected] }, noteIndex: 0, landmarks: true });
          this.strip.clear();
          this.strip.mark(e.expected.pitch.midi, 'answer');
          this.inputs.expect([e.expected.pitch.midi]);
        }
        if (i >= 0) {
          const e = entries[i]!;
          const b = Math.floor((t - e.readyAt) / beat);
          // 0-2 counting in, 3 play, 4 hold, 5 let go and quiet.
          const step = Math.min(5, b);
          pills.forEach((p, k) => p.classList.toggle('on', k === step));
          this.el.prompt.textContent = step < BEATS.ready ? `Next: ${e.expected.pitch.name}` : step < BEATS.ready + BEATS.hold ? `Play ${e.expected.pitch.name}` : 'Let go';
        }
        await sleep(25);
      }
      if (this.stopRequested) last = Math.max(-1, shown - (now() < (entries[shown]?.cueAt ?? 0) ? 1 : 0));
      this.current = null;
      pills.forEach((p) => p.classList.remove('on'));
      this.el.prompt.textContent = 'Finishing…';
      await sleep(TAIL * 1000);
      this.inputs.expect([]);
      const recording = mic.stopRecording();
      const done = entries.slice(0, last + 1);
      if (!done.length) return null;
      this.assign(done);
      return this.result(done, recording, startedAt, {
        started: new Date(),
        device: navigator.userAgent,
        microphone: mic.label,
        sampleRate: mic.sampleRate,
        roomThreshold,
        range,
        rounds,
        pace,
      });
    } finally {
      this.active = false;
      this.current = null;
    }
  }

  /** Give each note what was struck in its time. */
  private assign(entries: CheckupEntry[]): void {
    const heard = (e: CheckupEntry, n: PlayedKey): HeardNote => ({ midi: n.midi, at: n.time - e.cueAt, confidence: n.confidence ?? 1, velocity: n.velocity ?? 0 });
    const owner = (n: PlayedKey) => entries.find((e) => n.time >= e.readyAt && n.time < e.endAt);
    for (const n of this.rawAll) owner(n)?.raw.push(heard(owner(n)!, n));
    for (const n of this.pickedAll) if (n.type === 'on') owner(n)?.picked.push(heard(owner(n)!, n));
  }

  private result(entries: CheckupEntry[], recording: MicRecording, startedAt: number, meta: CheckupMeta): CheckupResult {
    const report = checkupReport(entries, meta);
    const right = entries.filter((e) => verdict(e) === 'right').length;
    const gaps = entries.reduce((sum, e) => sum + e.picked.filter((p) => !inAnswerTime(e, p)).length, 0);
    const summary = `${right} of ${entries.length} notes heard right. ${gaps === 0 ? 'Nothing heard in the quiet gaps.' : `${gaps} ${gaps === 1 ? 'note' : 'notes'} heard in the quiet gaps.`} The report below lists every note, and what the microphone heard for each.`;
    const stamp = meta.started.toISOString().slice(0, 16).replace('T', ' ').replace(':', '');
    const base = `KeyQuest mic check-up ${stamp}`;
    const json = {
      meta: { ...meta, started: meta.started.toISOString() },
      // Seconds into the recording: the key lit (audioAt), "Play!", "Let go" and the end of the gap.
      entries: entries.map((e) => ({
        index: e.index,
        expected: e.expected.key,
        audioAt: e.readyAt - startedAt,
        cueAt: e.cueAt - startedAt,
        letGoAt: e.letGoAt - startedAt,
        endAt: e.endAt - startedAt,
        raw: e.raw,
        picked: e.picked,
        verdict: verdict(e),
      })),
    };
    const files: ShareFile[] = [
      { name: `${base}.txt`, bytes: new TextEncoder().encode(report), mime: 'text/plain' },
      { name: `${base}.json`, bytes: new TextEncoder().encode(JSON.stringify(json)), mime: 'application/json' },
    ];
    if (recording.mic.length) files.push({ name: `${base}.wav`, bytes: encodeWav(recording.mic, recording.sampleRate), mime: 'audio/wav' });
    return { report, summary, files };
  }
}
