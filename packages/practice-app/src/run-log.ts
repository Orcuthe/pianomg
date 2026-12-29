import type { HeardNote } from '@pianomg/performance-matcher';
import type { Score } from '@pianomg/score-model';
import type { Store } from './store.js';

/**
 * Recordings of real runs: what was due and what was played, when. Kept on the device (the last 20) and sent on
 * request, so how playing is marked can be tested and tuned against real playing rather than guesses: steady but
 * a different speed, drifting, hesitating, restarting.
 */
export interface RunLog {
  v: 1;
  id: string;
  pieceId: string;
  title: string;
  /** When the run started (ms since 1970). */
  at: number;
  /** What it was: Play Along, Learn the Notes, Show me, Perform, Play Along... */
  activity: string;
  speed: number;
  /** Which hands the pupil played. */
  hands: string;
  /** The input: "midi" (a digital piano), "mic", "keys". */
  source: string;
  /** The Carry on step it was part of (wait, along, through, showme, perform, shape…), if any. */
  step?: string;
  /** The pupil's id, so runs by different children can be told apart. */
  pupil?: string;
  /** The marked tempo map: [start beat, quarter notes per minute]. Seconds = beats at this, divided by `speed`. */
  tempos: Array<[number, number]>;
  /** The bars practised (0-based, inclusive), or null for the whole piece. */
  bars: [number, number] | null;
  /** The notes due, in the bars practised and the hands played: [id, key, start beat, length in beats, bar, hand]. */
  due: Array<[string, number, number, number, number, 'r' | 'l']>;
  /**
   * What was played: [key, seconds from the start of the run, the music's beat then (null if it wasn't playing),
   * velocity 0-127]. Releases: velocity -1.
   */
  played: Array<[number, number, number | null, number]>;
  /**
   * The app's own notes that went out late during the run (the device too busy to keep up, so they were heard late
   * or bunched together), and the latest by how much, in seconds. Absent in recordings made before it was counted.
   */
  late?: { notes: number; worst: number };
  /** How it was marked, when it ended. */
  result?: { overall: number; bars: Array<[number, number]>; note?: string };
}

const KEY = 'runLogs';
const KEEP = 20;

export class RunRecorder {
  readonly log: RunLog;
  private readonly start = performance.now() / 1000;

  constructor(score: Score, info: Pick<RunLog, 'pieceId' | 'title' | 'activity' | 'step' | 'pupil' | 'speed' | 'hands' | 'source' | 'bars'>, playedHands: readonly string[]) {
    const [lo, hi] = info.bars ?? [0, score.measures.length - 1];
    this.log = {
      v: 1,
      id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: Date.now(),
      tempos: score.tempos.map((t) => [round(t.start), round(t.bpm)]),
      ...info,
      due: score.notes
        .filter((n) => !n.grace && n.measureIndex >= lo && n.measureIndex <= hi && playedHands.includes(n.hand))
        .map((n) => [n.id, n.pitch.midi, round(n.start), round(n.duration), n.measureIndex, n.hand === 'right' ? 'r' : 'l']),
      played: [],
    };
  }

  /** A note (or release) heard, and the music's beat at that moment, if it's playing. */
  heard(note: HeardNote, beat: number | null): void {
    if (this.log.played.length > 20000) return;
    const velocity = note.type === 'off' ? -1 : Math.round((note.velocity ?? 0.7) * 127);
    this.log.played.push([note.midi, round(note.time - this.start), beat === null ? null : round(beat), velocity]);
  }

  get empty(): boolean {
    return !this.log.played.some((p) => p[3] >= 0);
  }
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Keep a finished run (if anything was played), dropping the oldest beyond 20. */
export async function keepRun(store: Store, recorder: RunRecorder, result: RunLog['result']): Promise<void> {
  if (recorder.empty) return;
  const logs = (await store.get<RunLog[]>('prefs', KEY)) ?? [];
  logs.push({ ...recorder.log, ...(result ? { result } : {}) });
  await store.put('prefs', KEY, logs.slice(-KEEP));
}

export async function keptRuns(store: Store): Promise<RunLog[]> {
  return (await store.get<RunLog[]>('prefs', KEY)) ?? [];
}

/** The kept runs as one JSON file, for the share sheet. */
export function runsFile(logs: readonly RunLog[]): { name: string; bytes: Uint8Array; mime: string } {
  const day = new Date().toISOString().slice(0, 10);
  return { name: `pianomg-runs-${day}.json`, bytes: new TextEncoder().encode(JSON.stringify({ app: 'PianOMG', kind: 'runs', v: 1, runs: logs })), mime: 'application/json' };
}
