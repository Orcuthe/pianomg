import { loadScore, type Hand, type Score } from '@pianomg/score-model';
import type { Report } from '@pianomg/performance-matcher';
import type { MicCalibration } from '@pianomg/mic-input';
import type { Store } from './store.js';

/** A piece in the learner's library. The file itself is kept, so nothing is lost if the app changes how it reads files. */
export interface PieceRecord {
  id: string;
  title: string;
  composer?: string;
  /** The file's name when it was added, or the built-in piece's name. */
  fileName: string;
  /** MusicXML text, or the bytes of an .mxl or .mid file. */
  data: string | Uint8Array;
  bars: number;
  addedAt: number;
  builtIn?: boolean;
}

/** How to listen to the learner. `off` makes the app a practice partner: it plays, the learner plays along. */
export type Listening = 'off' | 'piano' | 'mic' | 'keys';
export type PracticeMode = 'listen' | 'wait' | 'along';
export type HandChoice = 'right' | 'left' | 'both';
export type ViewMode = 'sheet' | 'both' | 'falling';
/** The backing band: off, drums only, bass and drums, or the full band with chords too. */
export type Backing = 'off' | 'drums' | 'bass' | 'band';

/** Whether the screen and computer keys make a sound: automatic (only with Screen keys), always or never. */
export type KeySound = 'auto' | 'on' | 'off';

/** Whether a press of the screen or computer keys sounds, for this setting and listening choice. */
export function keyMakesSound(setting: KeySound, listening: Listening): boolean {
  return setting === 'auto' ? listening === 'keys' : setting === 'on';
}

/** Where to show which wrong note was played: in Wait for me only, in Play along too, or nowhere. */
export type WrongNotes = 'wait' | 'both' | 'off';

/** Remembered for each piece, so it opens as it was left. */
export interface PieceSettings {
  speed: number;
  loopBars: [number, number] | null;
  mutedHands: Hand[];
  practice: PracticeMode;
  youPlay: HandChoice;
  view: ViewMode;
  metronome: boolean;
  backing: Backing;
  /** In Play along, also play the learner's own part, quietly, as a guide. */
  hearMyPart: boolean;
  /** Backing band volume, 0 to 1. */
  backingVolume: number;
  /** When the piece was last opened. */
  openedAt?: number;
}

export const DEFAULT_SETTINGS: PieceSettings = {
  speed: 1,
  loopBars: null,
  mutedHands: [],
  practice: 'listen',
  youPlay: 'right',
  view: 'both',
  metronome: false,
  backing: 'off',
  hearMyPart: false,
  backingVolume: 0.6,
};

/** One run through in Wait mode or Play along, with its report. */
export interface Session {
  id: string;
  pieceId: string;
  at: number;
  mode: 'wait' | 'along';
  hands: HandChoice;
  listening: Listening;
  speed: number;
  overall: number;
  bars: Array<{ measureIndex: number; measureNumber: string; score: number }>;
  loopBars: [number, number] | null;
}

/** App-wide choices. */
export interface Prefs {
  listening: Listening;
  theme: 'system' | 'light' | 'dark';
  /** Seconds to take off note times, measured with the timing check, per input. */
  latency: { piano: number; mic: number };
  look: { colorByHand: boolean; fingering: boolean; noteNames: boolean };
  /** Show which wrong note was played, in pink on the keyboard and the music. */
  wrongNotes: WrongNotes;
  /** What the microphone check found, or null before it has been run. */
  micCheck: MicCheck | null;
  /** Whether tapping the drawn keyboard (or the letter keys) makes a sound. */
  keySound: KeySound;
}

/** The microphone check's findings, used whenever the microphone listens. */
export interface MicCheck extends MicCalibration {
  /** When it was run (ms since 1970). */
  at: number;
  /** Which microphone it was run with, so the app can say when it has changed. */
  micLabel: string;
  /** Middle Cs heard, of those asked for, in the last step. */
  heard: number;
  asked: number;
}

export const DEFAULT_PREFS: Prefs = {
  listening: 'keys',
  theme: 'system',
  latency: { piano: 0, mic: 0 },
  look: { colorByHand: true, fingering: true, noteNames: false },
  wrongNotes: 'wait',
  micCheck: null,
  keySound: 'auto',
};

/** A piece with what the library knows about practising it. */
export interface PieceSummary {
  piece: PieceRecord;
  lastPractised?: number;
  sessions: number;
  best?: number;
  last?: number;
}

export interface BuiltInPiece {
  id: string;
  fileName: string;
  data: string;
}

let counter = 0;
function newId(prefix: string): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** The learner's pieces, their settings and results, kept in a `Store`. */
export class Library {
  constructor(
    readonly store: Store,
    private readonly builtIns: readonly BuiltInPiece[] = [],
  ) {}

  /** Add the built-in pieces the first time, and any new ones in later versions. Removed ones stay removed. */
  async ensureBuiltIns(): Promise<void> {
    const seen = (await this.store.get<string[]>('prefs', 'builtInsSeen')) ?? [];
    for (const b of this.builtIns) {
      if (seen.includes(b.id)) continue;
      const score = loadScore(b.data);
      await this.store.put<PieceRecord>('pieces', b.id, {
        id: b.id,
        title: score.title?.trim() || b.fileName,
        composer: score.composer?.trim() || undefined,
        fileName: b.fileName,
        data: b.data,
        bars: score.measures.length,
        addedAt: Date.now() - 1000 * this.builtIns.indexOf(b),
        builtIn: true,
      });
      seen.push(b.id);
    }
    await this.store.put('prefs', 'builtInsSeen', seen);
  }

  /**
   * Read a file and add it. Throws `ScoreParseError` (from score-model) when it can't be read, so
   * nothing broken is stored. Returns the record and the score, ready to check.
   */
  async add(fileName: string, data: string | Uint8Array): Promise<{ piece: PieceRecord; score: Score }> {
    const score = loadScore(data);
    const piece: PieceRecord = {
      id: newId('piece'),
      title: score.title?.trim() || fileName.replace(/\.[^.]+$/, ''),
      composer: score.composer?.trim() || undefined,
      fileName,
      data,
      bars: score.measures.length,
      addedAt: Date.now(),
    };
    await this.store.put('pieces', piece.id, piece);
    return { piece, score };
  }

  async remove(id: string): Promise<void> {
    await this.store.delete('pieces', id);
    await this.store.delete('settings', id);
    for (const s of await this.sessions(id)) await this.store.delete('sessions', s.id);
  }

  async rename(id: string, title: string): Promise<void> {
    const piece = await this.piece(id);
    if (piece && title.trim()) await this.store.put('pieces', id, { ...piece, title: title.trim() });
  }

  piece(id: string): Promise<PieceRecord | undefined> {
    return this.store.get<PieceRecord>('pieces', id);
  }

  /** Every piece, most recently opened (or added) first. */
  async list(): Promise<PieceSummary[]> {
    const [pieces, sessions] = await Promise.all([this.store.all<PieceRecord>('pieces'), this.store.all<Session>('sessions')]);
    const opened = await Promise.all(pieces.map((p) => this.store.get<Partial<PieceSettings>>('settings', p.id)));
    return pieces
      .map((piece, i) => {
        const mine = sessions.filter((s) => s.pieceId === piece.id).sort((a, b) => a.at - b.at);
        const last = mine.at(-1);
        const when = Math.max(last?.at ?? 0, opened[i]?.openedAt ?? 0);
        return {
          piece,
          sessions: mine.length,
          lastPractised: when || undefined,
          best: mine.length ? Math.max(...mine.map((s) => s.overall)) : undefined,
          last: last?.overall,
        };
      })
      .sort((a, b) => (b.lastPractised ?? b.piece.addedAt) - (a.lastPractised ?? a.piece.addedAt));
  }

  /** Note that a piece was opened, so it moves to the top of the list. */
  async touch(id: string): Promise<void> {
    await this.saveSettings(id, { openedAt: Date.now() });
  }

  async settings(id: string): Promise<PieceSettings> {
    const saved = await this.store.get<Partial<PieceSettings>>('settings', id);
    return { ...DEFAULT_SETTINGS, ...saved };
  }

  async saveSettings(id: string, settings: Partial<PieceSettings>): Promise<void> {
    await this.store.put('settings', id, { ...(await this.settings(id)), ...settings });
  }

  async prefs(): Promise<Prefs> {
    const saved = await this.store.get<Partial<Prefs>>('prefs', 'app');
    return { ...DEFAULT_PREFS, ...saved, latency: { ...DEFAULT_PREFS.latency, ...saved?.latency }, look: { ...DEFAULT_PREFS.look, ...saved?.look } };
  }

  async savePrefs(prefs: Partial<Prefs>): Promise<Prefs> {
    const next = { ...(await this.prefs()), ...prefs };
    await this.store.put('prefs', 'app', next);
    return next;
  }

  /** Keep a run's report. */
  async record(pieceId: string, report: Report, run: Pick<Session, 'mode' | 'hands' | 'listening' | 'speed' | 'loopBars'>): Promise<Session> {
    const session: Session = {
      id: newId('run'),
      pieceId,
      at: Date.now(),
      ...run,
      overall: report.overall,
      bars: report.bars.map((b) => ({ measureIndex: b.measureIndex, measureNumber: b.measureNumber, score: b.score })),
    };
    await this.store.put('sessions', session.id, session);
    return session;
  }

  /** A piece's runs, oldest first. */
  async sessions(pieceId: string): Promise<Session[]> {
    return (await this.store.all<Session>('sessions')).filter((s) => s.pieceId === pieceId).sort((a, b) => a.at - b.at);
  }
}

/**
 * How each bar has gone across a piece's recent runs (up to the last `recent`), for the history
 * panel: the average score per bar and whether it is improving.
 */
export function barProgress(sessions: readonly Session[], recent = 5): Array<{ measureIndex: number; measureNumber: string; average: number; trend: 'up' | 'down' | 'same'; runs: number }> {
  const runs = sessions.slice(-recent);
  const bars = new Map<number, { measureNumber: string; scores: number[] }>();
  for (const s of runs) {
    for (const b of s.bars) {
      const entry = bars.get(b.measureIndex) ?? { measureNumber: b.measureNumber, scores: [] };
      entry.scores.push(b.score);
      bars.set(b.measureIndex, entry);
    }
  }
  return [...bars.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([measureIndex, { measureNumber, scores }]) => {
      const first = scores[0]!;
      const last = scores.at(-1)!;
      return {
        measureIndex,
        measureNumber,
        average: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
        trend: scores.length < 2 || Math.abs(last - first) < 5 ? 'same' : last > first ? 'up' : 'down',
        runs: scores.length,
      };
    });
}
