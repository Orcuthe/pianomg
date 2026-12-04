import type { MicRecording } from '@pianomg/mic-input';
import { checkupPrompts, checkupReport, encodeWav, verdict, type CheckupEntry, type CheckupMeta, type RangeId } from './diag.js';
import type { Inputs, PlayedKey } from './inputs.js';
import type { KeyStrip } from './keys.js';
import type { ShareFile } from './share.js';
import type { GrandStave } from './stave.js';
import { keyName } from './text.js';

const now = () => performance.now() / 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** After the first note judged for a prompt, wait this long for any stragglers before moving on. */
const SETTLE = 1.0;
/** Move on after this long with nothing heard. */
const GIVE_UP = 5;

export interface CheckupResult {
  report: string;
  summary: string;
  files: ShareFile[];
}

/** Runs the microphone check-up: prompts each note, records what the microphone said, and the sound. */
export class Checkup {
  active = false;
  private current: CheckupEntry | null = null;
  private stopRequested = false;

  constructor(
    private readonly inputs: Inputs,
    private readonly stave: GrandStave,
    private readonly strip: KeyStrip,
    private readonly el: { prompt: HTMLElement; count: HTMLElement; heard: HTMLElement },
  ) {
    inputs.onRawMic = (n) => {
      if (this.active && this.current) this.current.raw.push(this.heard(n));
    };
  }

  private heard(n: PlayedKey) {
    return { midi: n.midi, at: n.time - this.current!.shownAt, confidence: n.confidence, velocity: n.velocity ?? 0 };
  }

  /** A note the games would have judged (one per strike). */
  picked(note: PlayedKey): void {
    if (!this.current || note.type !== 'on') return;
    this.current.picked.push(this.heard(note));
    this.el.heard.textContent = `Heard: ${this.current.picked.map((p) => keyName(p.midi)).join(', ')}`;
  }

  stop(): void {
    this.stopRequested = true;
  }

  async run(range: RangeId, rounds: number, roomThreshold: number | null): Promise<CheckupResult | null> {
    await this.inputs.connect('mic');
    const mic = this.inputs.mic;
    if (!mic) throw new Error('The microphone could not be started. Check the app has permission to use it.');
    const prompts = checkupPrompts(range, rounds);
    this.strip.fit(prompts.map((n) => n.pitch.midi));
    this.stopRequested = false;
    const entries: CheckupEntry[] = [];
    this.active = true;
    try {
      for (const n of ['3', '2', '1']) {
        if (this.stopRequested) return null;
        this.el.prompt.textContent = `Get ready… ${n}`;
        this.el.count.textContent = '';
        this.el.heard.textContent = 'Play each note when it appears. Wait for the next one before playing again.';
        this.stave.render({ item: null, noteIndex: 0, landmarks: true });
        this.strip.clear();
        await sleep(1000);
      }
      const { startedAt } = mic.startRecording();
      for (const [index, expected] of prompts.entries()) {
        if (this.stopRequested) break;
        const entry: CheckupEntry = { index, expected, shownAt: now(), raw: [], picked: [] };
        this.current = entry;
        entries.push(entry);
        this.el.prompt.textContent = `Play ${expected.pitch.name}`;
        this.el.count.textContent = `${index + 1} of ${prompts.length}`;
        this.el.heard.textContent = 'Listening…';
        this.stave.render({ item: { shape: 'single', notes: [expected] }, noteIndex: 0, landmarks: true });
        this.strip.clear();
        this.strip.mark(expected.pitch.midi, 'answer');
        this.inputs.expect([expected.pitch.midi]);
        while (!this.stopRequested) {
          await sleep(50);
          const first = entry.picked[0];
          if (first && now() - (entry.shownAt + first.at) >= SETTLE) break;
          if (!first && now() - entry.shownAt >= GIVE_UP) break;
        }
      }
      this.current = null;
      const recording = mic.stopRecording();
      if (entries.length === 0) return null;
      return this.result(entries, recording, startedAt, { started: new Date(), device: navigator.userAgent, microphone: mic.label, sampleRate: mic.sampleRate, roomThreshold, range, rounds });
    } finally {
      this.active = false;
      this.current = null;
    }
  }

  private result(entries: CheckupEntry[], recording: MicRecording, startedAt: number, meta: CheckupMeta): CheckupResult {
    const report = checkupReport(entries, meta);
    const right = entries.filter((e) => verdict(e) === 'right').length;
    const summary = `${right} of ${entries.length} notes heard right first time. The report below lists every note, and what the microphone heard for each.`;
    const stamp = meta.started.toISOString().slice(0, 16).replace('T', ' ').replace(':', '');
    const base = `KeyQuest mic check-up ${stamp}`;
    const json = {
      meta: { ...meta, started: meta.started.toISOString() },
      // Seconds into the recording when each prompt appeared, to find it in the audio.
      entries: entries.map((e) => ({ ...e, expected: e.expected.key, audioAt: Math.max(0, e.shownAt - startedAt), verdict: verdict(e) })),
    };
    const files: ShareFile[] = [
      { name: `${base}.txt`, bytes: new TextEncoder().encode(report), mime: 'text/plain' },
      { name: `${base}.json`, bytes: new TextEncoder().encode(JSON.stringify(json)), mime: 'application/json' },
    ];
    if (recording.mic.length) files.push({ name: `${base}.wav`, bytes: encodeWav(recording.mic, recording.sampleRate), mime: 'audio/wav' });
    return { report, summary, files };
  }
}
