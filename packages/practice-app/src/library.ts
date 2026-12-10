import type { DeviceTimings } from './device-timing.js';
import { findSections, loadScore, type Hand, type Score, type Section } from '@pianomg/score-model';
import { scoreSections, type Report, type Stars } from '@pianomg/performance-matcher';
import type { MicCalibration } from '@pianomg/mic-input';
import type { ShowMeResult, Started } from './show-me.js';
import type { LowNotes } from './speakers.js';
import type { ProblemKind } from '@pianomg/piece-diagnosis';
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
  /** The piece's id in the shared library, when it came from there. */
  sharedId?: string;
}

/**
 * Read a chosen file the way the app keeps it: MusicXML as text, .mxl and MIDI as bytes. The kind is
 * worked out from what is inside, not the name, because some sites hand out compressed MusicXML (a zip)
 * named ".musicxml". The returned name gets the extension that matches, so the shared library files it right.
 */
export function readPieceBytes(fileName: string, bytes: Uint8Array): { fileName: string; data: string | Uint8Array } {
  const base = fileName.replace(/\.[^.]+$/, '') || 'piece';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return { fileName: /\.mxl$/i.test(fileName) ? fileName : `${base}.mxl`, data: bytes };
  }
  if (bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64) {
    return { fileName: /\.midi?$/i.test(fileName) ? fileName : `${base}.mid`, data: bytes };
  }
  const text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, '');
  return { fileName: /\.(musicxml|xml)$/i.test(fileName) ? fileName : `${base}.musicxml`, data: text };
}

/** `readPieceBytes` for a file the learner picked. */
export async function readPieceFile(file: File): Promise<{ fileName: string; data: string | Uint8Array }> {
  return readPieceBytes(file.name, new Uint8Array(await file.arrayBuffer()));
}

/** How to listen to the learner. `off` makes the app a practice partner: it plays, the learner plays along. */
export type Listening = 'off' | 'piano' | 'mic' | 'keys';
export type PracticeMode = 'listen' | 'copy' | 'wait' | 'along';
export type HandChoice = 'right' | 'left' | 'both';
export type ViewMode = 'sheet' | 'both' | 'falling';
/** Which parts of the practice screen are open; each folds away on its own. */
export interface Shown {
  sheet: boolean;
  falling: boolean;
  keys: boolean;
}

/** The parts shown for a piece, from its own choice or else the older one-of-three view. */
export function shownFor(settings: Pick<PieceSettings, 'view' | 'shown'>): Shown {
  if (settings.shown) return { ...settings.shown };
  return { sheet: settings.view !== 'falling', falling: settings.view !== 'sheet', keys: true };
}
/** The backing band: off, drums only, bass and drums, or the full band with chords too. */
export type Backing = 'off' | 'drums' | 'bass' | 'band';

/** Whether the screen and computer keys make a sound: automatic (only with Screen keys), always or never. */
export type KeySound = 'auto' | 'on' | 'off';

/** Whether a press of the screen or computer keys sounds, for this setting and listening choice. */
export function keyMakesSound(setting: KeySound, listening: Listening): boolean {
  return setting === 'auto' ? listening === 'keys' : setting === 'on';
}

/** Where to show which wrong note was played: in Wait for Me only, in Play along too, or nowhere. */
export type WrongNotes = 'wait' | 'both' | 'off';

/** Remembered for each piece, so it opens as it was left. */
export interface PieceSettings {
  speed: number;
  loopBars: [number, number] | null;
  /** Before the modes were reworked (December 2026), the hands left out in Hear it. No longer used. */
  mutedHands?: Hand[];
  practice: PracticeMode;
  /** The hands played in the exercise now (the hand boxes). The trail sets them step by step. */
  youPlay: HandChoice;
  /**
   * The part being learnt: both hands (the trail takes each hand on its own where it has a part, then both
   * together), or one hand only, for a pupil who only ever plays that hand. Both when unset.
   */
  part?: HandChoice;
  /** No longer used: Listen plays the hands ticked (`hear`); to play along, Play Along. Kept for old saves. */
  joinIn: boolean;
  /** In Listen, the hands heard (the hand boxes there). Both when unset. */
  hear?: HandChoice;
  /**
   * Play Along at the pupil's own pace: the music waits for each note (this was Learn the Notes). Runs are kept as
   * notes runs (mode 'wait'), up to two stars. The trail sets it for a notes step.
   */
  ownPace?: boolean;
  /** In Play Along, play the pupil's own part quietly as a guide (not while the microphone could hear it). */
  guideNotes: boolean;
  /** The older choice of view, kept to read pieces saved before `shown`. */
  view: ViewMode;
  /** Which of sheet music, falling notes and keyboard are open. Unset: worked out from `view`. */
  shown?: Shown;
  metronome: boolean;
  backing: Backing;
  /** The pupil has chosen the backing themselves, so Casual no longer turns the band on for its runs. */
  backingChosen?: boolean;
  /** Backing band volume, 0 to 1. */
  backingVolume: number;
  /** When the piece was last opened. */
  openedAt?: number;
}

export const DEFAULT_SETTINGS: PieceSettings = {
  speed: 1,
  loopBars: null,
  practice: 'listen',
  youPlay: 'right',
  joinIn: false,
  guideNotes: false,
  view: 'both',
  // New pieces start with the sheet music only; falling notes and the keyboard are a tap away.
  shown: { sheet: true, falling: false, keys: false },
  metronome: false,
  backing: 'off',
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
  /** Each bar's score; `flawless` when every note was right and tightly in time (see `barFlawless`). */
  bars: Array<{ measureIndex: number; measureNumber: string; score: number; flawless?: true }>;
  loopBars: [number, number] | null;
  /** Who played it (a `Pupil` id). Runs from before pupils were added belong to the first pupil. */
  pupil?: string;
  /** An old Perform run (Perform was stood down, then folded into Play Along in December 2026): read, not written. */
  perform?: boolean;
  /** What went wrong, from the diagnosis (Play Along): kinds and the bars they're about. */
  problems?: Array<{ kind: ProblemKind; bars: [number, number]; hand?: Hand }>;
}

/** Someone who practises on this device, known by a first name or nickname. */
export interface Pupil {
  id: string;
  name: string;
}

/** App-wide choices. */
export interface Prefs {
  listening: Listening;
  theme: 'system' | 'light' | 'dark';
  /** Seconds to take off note times, per input: the last timing check, for devices not checked themselves. */
  latency: { piano: number; mic: number };
  /** Each piano's and microphone's own timing check. */
  deviceTimings: DeviceTimings;
  /** Devices (by `deviceKey`) whose offer of a timing check was turned down with "Not now". */
  timingDeclined: string[];
  /**
   * The sound delay on this tablet, from lining up the sound and the picture: the place marker is held back by it.
   * `reported` is what the device said at the time, so a big change (headphones, a speaker) can prompt another go.
   */
  soundDelay?: { seconds: number; reported: number; at: number } | null;
  /** "Not now" to lining up the sound and the picture. */
  soundDelayDeclined?: boolean;
  /** Note names have been chosen (either way), so they no longer follow the learning style (on in Casual). */
  noteNamesChosen?: boolean;
  /**
   * Play Along speeds a loop up as it goes round: each good round a step faster, a poor one a step slower, up to
   * full speed. `style`: on in Casual, off in Traditional.
   */
  loopSpeedUp: 'style' | 'on' | 'off';
  /** `suggestFingers` fills in finger numbers the score leaves out (shown slanted), when `fingering` is on. */
  look: { colorByHand: boolean; fingering: boolean; suggestFingers: boolean; noteNames: boolean; pinClefs: boolean };
  /** Show which wrong note was played, in pink on the keyboard and the music. */
  wrongNotes: WrongNotes;
  /**
   * Play Along waits for the pupil ("wait for me"): on learning runs below full speed (`learning`), on every run,
   * or never. A full-speed run keeps a steady tempo by default, as it's the run for stars.
   */
  waitInTime: 'learning' | 'always' | 'off';
  /** Copy Me waits for the pupil in their turn. */
  waitInCopy: boolean;
  /** How the sheet music is laid out: as the piece's learning style suggests (Casual: scrolling line), a page, or a scrolling line. */
  sheetLayout: SheetLayout;
  /** What the microphone check found, or null before it has been run. */
  micCheck: MicCheck | null;
  /** Whether tapping the drawn keyboard (or the letter keys) makes a sound. */
  keySound: KeySound;
  /** Boost very low notes, which small speakers can't play: automatically on the tablet's own speakers, always, or never. */
  lowNotes: LowNotes;
  /** Bars of clicks before the music starts after Play: 0 (off), 1 or 2. */
  countIn: number;
  /** True once wrong notes have been chosen in Options, so a later change of default leaves it alone. */
  wrongNotesChosen?: boolean;
  /** True once the count-in has been chosen in Options, so a later change of default leaves it alone. */
  countInChosen?: boolean;
  /** Who practises on this device, in the order they were added. */
  pupils: Pupil[];
  /** Who is practising now (a `Pupil` id), or null with nobody added. */
  pupil: string | null;
  /** Show percentage scores (for grown-ups). Off: pupils see words and stars. */
  showScores: boolean;
  /** Show the KeyQuest button (KeyQuest, the game, lives inside PianOMG). A parent can hide it. */
  keyquest: boolean;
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
  deviceTimings: {},
  timingDeclined: [],
  look: { colorByHand: true, fingering: true, suggestFingers: true, noteNames: false, pinClefs: false },
  wrongNotes: 'both',
  waitInTime: 'learning',
  waitInCopy: true,
  loopSpeedUp: 'style',
  sheetLayout: 'style',
  micCheck: null,
  keySound: 'auto',
  lowNotes: 'auto',
  countIn: 2,
  pupils: [],
  pupil: null,
  showScores: false,
  keyquest: true,
};

/** `style` follows the piece's learning style: a scrolling line for Casual, a page for Traditional. */
export type SheetLayout = 'style' | 'page' | 'line';

/** How one pupil is learning one piece. */
export interface PiecePlan {
  /** Traditional or Casual; unset until the pupil chooses. */
  style?: 'traditional' | 'casual';
  /** Sections (by index) listened to all the way through, for Carry on. */
  listened: number[];
  /** Traditional: "Have you started learning this?", once answered. */
  started?: Started;
  /** Traditional: what Show me what you can do found. */
  showMe?: ShowMeResult;
  /** Traditional: Shape it's checklist, once ticked. */
  shaped?: boolean;
  /** The piece's info card has been seen (after the Preview's listen). */
  cardSeen?: boolean;
  /** Tap the rhythm: the best score on each phrase, by hands and bars ("both:0-7"). */
  rhythm?: Record<string, number>;
}

/** A piece with what the library knows about practising it. */
export interface PieceSummary {
  piece: PieceRecord;
  lastPractised?: number;
  sessions: number;
  best?: number;
  last?: number;
  /** Stars earned (best in each section, for the hands last practised) out of the stars there are. */
  stars?: { earned: number; total: number };
  /** When it was last played (a marked run), as opposed to opened. */
  lastPlayed?: number;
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

  /** Who is practising: their runs and stars are kept apart from everyone else's. Null with nobody added. */
  pupil: string | null = null;

  /** Whether a run belongs to the pupil practising now. */
  private mine(run: Session): boolean {
    return this.pupil === null || run.pupil === this.pupil;
  }

  /** Add someone who practises here. The first one added takes over the runs already on the device. */
  async addPupil(name: string): Promise<Pupil> {
    const prefs = await this.prefs();
    const pupil: Pupil = { id: newId('pupil'), name: name.trim().slice(0, 24) };
    if (!pupil.name) throw new Error('A name is needed');
    if (!prefs.pupils.length) {
      for (const run of await this.store.all<Session>('sessions')) if (!run.pupil) await this.store.put('sessions', run.id, { ...run, pupil: pupil.id });
    }
    await this.savePrefs({ pupils: [...prefs.pupils, pupil], pupil: prefs.pupil ?? pupil.id });
    return pupil;
  }

  /** Remove a pupil, and their runs with them. */
  async removePupil(id: string): Promise<void> {
    const prefs = await this.prefs();
    for (const run of await this.store.all<Session>('sessions')) if (run.pupil === id) await this.store.delete('sessions', run.id);
    const pupils = prefs.pupils.filter((p) => p.id !== id);
    await this.savePrefs({ pupils, pupil: prefs.pupil === id ? (pupils[0]?.id ?? null) : prefs.pupil });
    if (this.pupil === id) this.pupil = pupils[0]?.id ?? null;
  }

  /** Choose who is practising. */
  async choosePupil(id: string): Promise<void> {
    this.pupil = id;
    await this.savePrefs({ pupil: id });
  }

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
  /** Add a file. `from` gives a shared-library piece's id and the title and composer it is listed with there. */
  async add(
    fileName: string,
    data: string | Uint8Array,
    from?: { sharedId: string; title?: string; composer?: string },
  ): Promise<{ piece: PieceRecord; score: Score }> {
    const score = loadScore(data);
    const piece: PieceRecord = {
      id: newId('piece'),
      title: from?.title?.trim() || score.title?.trim() || fileName.replace(/\.[^.]+$/, ''),
      composer: from?.composer?.trim() || score.composer?.trim() || undefined,
      ...(from ? { sharedId: from.sharedId } : {}),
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
    for (const s of await this.store.all<Session>('sessions')) if (s.pieceId === id) await this.store.delete('sessions', s.id);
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
        const mine = sessions.filter((s) => s.pieceId === piece.id && this.mine(s)).sort((a, b) => a.at - b.at);
        const last = mine.at(-1);
        const when = Math.max(last?.at ?? 0, opened[i]?.openedAt ?? 0);
        let stars: PieceSummary['stars'];
        if (last) {
          const progress = sectionProgress(mine, this.sections(piece), last.hands);
          stars = { earned: progress.reduce((n, p) => n + p.best, 0), total: progress.length * 3 };
        }
        return {
          piece,
          sessions: mine.length,
          lastPractised: when || undefined,
          lastPlayed: last?.at,
          best: mine.length ? Math.max(...mine.map((s) => s.overall)) : undefined,
          last: last?.overall,
          ...(stars ? { stars } : {}),
        };
      })
      .sort((a, b) => (b.lastPractised ?? b.piece.addedAt) - (a.lastPractised ?? a.piece.addedAt));
  }

  private readonly sectionCache = new Map<string, Section[]>();

  /** A piece's sections, worked out once per piece. */
  sections(piece: PieceRecord): Section[] {
    let found = this.sectionCache.get(piece.id);
    if (!found) {
      try {
        found = findSections(loadScore(piece.data));
      } catch {
        found = [];
      }
      this.sectionCache.set(piece.id, found);
    }
    return found;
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
    // Before December 2026 the count-in defaulted to 1 bar, too short to get ready in 2/4 or 3/4: move up to 2.
    if (saved && saved.countIn === 1 && !saved.countInChosen) saved.countIn = 2;
    // Before December 2026 wrong keys showed only in Learn the Notes: now in every marked mode, unless chosen.
    if (saved && saved.wrongNotes === 'wait' && !saved.wrongNotesChosen) saved.wrongNotes = 'both';
    const prefs = { ...DEFAULT_PREFS, ...saved, latency: { ...DEFAULT_PREFS.latency, ...saved?.latency }, look: { ...DEFAULT_PREFS.look, ...saved?.look } };
    // A pupil who was removed elsewhere is not left chosen.
    if (!prefs.pupils.some((p) => p.id === prefs.pupil)) prefs.pupil = prefs.pupils[0]?.id ?? null;
    return prefs;
  }

  async savePrefs(prefs: Partial<Prefs>): Promise<Prefs> {
    const next = { ...(await this.prefs()), ...prefs };
    await this.store.put('prefs', 'app', next);
    return next;
  }

  /** Keep a run's report. */
  async record(pieceId: string, report: Report, run: Pick<Session, 'mode' | 'hands' | 'listening' | 'speed' | 'loopBars' | 'perform' | 'problems'>): Promise<Session> {
    const session: Session = {
      id: newId('run'),
      pieceId,
      at: Date.now(),
      ...run,
      ...(this.pupil ? { pupil: this.pupil } : {}),
      overall: report.overall,
      bars: report.bars.map((b) => ({ measureIndex: b.measureIndex, measureNumber: b.measureNumber, score: b.score, ...(barFlawless(b) ? { flawless: true as const } : {}) })),
    };
    await this.store.put('sessions', session.id, session);
    return session;
  }

  private copyKey(pieceId: string, hands: HandChoice) {
    return `copy2:${this.pupil ?? 'anyone'}:${pieceId}:${hands}`;
  }

  /** Where Copy Me got to on a piece, for the pupil practising now and these hands. */
  async copyState<T>(pieceId: string, hands: HandChoice): Promise<T | undefined> {
    return this.store.get<T>('prefs', this.copyKey(pieceId, hands));
  }

  async saveCopyState<T>(pieceId: string, hands: HandChoice, state: T): Promise<void> {
    await this.store.put('prefs', this.copyKey(pieceId, hands), state);
  }

  private planKey(pieceId: string) {
    return `plan:${this.pupil ?? 'anyone'}:${pieceId}`;
  }

  /** How the pupil practising now is learning a piece: their learning style and the sections they have listened to. */
  async plan(pieceId: string): Promise<PiecePlan> {
    const saved = await this.store.get<PiecePlan>('prefs', this.planKey(pieceId));
    return { listened: [], ...saved };
  }

  async savePlan(pieceId: string, change: Partial<PiecePlan>): Promise<PiecePlan> {
    const next = { ...(await this.plan(pieceId)), ...change };
    await this.store.put('prefs', this.planKey(pieceId), next);
    return next;
  }

  /** Note sections as listened to all the way through. */
  async markListened(pieceId: string, sections: readonly number[]): Promise<void> {
    if (!sections.length) return;
    const plan = await this.plan(pieceId);
    const listened = [...new Set([...plan.listened, ...sections])].sort((a, b) => a - b);
    if (listened.length !== plan.listened.length) await this.savePlan(pieceId, { listened });
  }

  /** A piece's runs by the pupil practising now, oldest first. */
  async sessions(pieceId: string): Promise<Session[]> {
    return (await this.store.all<Session>('sessions')).filter((s) => s.pieceId === pieceId && this.mine(s)).sort((a, b) => a.at - b.at);
  }
}

/**
 * The most stars a run can earn. Three stars means playing the section in time at full speed, so
 * that is only open to Play along at 100% speed or faster; Wait for Me and slower runs earn up to two.
 */
export function starLimit(run: Pick<Session, 'mode' | 'speed'>): Stars {
  return run.mode === 'along' && run.speed >= 0.995 ? 3 : 2;
}

/**
 * A bar played flawlessly: every note right and tightly in time (Perfect or Good: none early or late), none missed
 * or wrong, no long note cut short. Above "Great!", like KeyQuest's Flawless victory.
 */
export function barFlawless(b: { right: number; wrong: number; missed: number; offBeat: number; shortHeld?: number }): boolean {
  return b.right > 0 && !b.wrong && !b.missed && !b.offBeat && !b.shortHeld;
}

/**
 * How a run went in each section, with the star limit for its mode and speed. `flawless`: three stars, with every bar
 * of the section that has notes played flawlessly, which earns the section a gold mark.
 */
export function runSections(run: Pick<Session, 'mode' | 'speed' | 'loopBars' | 'bars'>, sections: readonly Section[]) {
  // A repeat of an earlier section (the same printed bars again) counts for that section: it is learnt once.
  return scoreSections(run.bars, sections, { played: run.loopBars, maxStars: starLimit(run) }).map((r) => {
    const mine = run.bars.filter((b) => b.measureIndex >= r.section.from && b.measureIndex <= r.section.to);
    // A saved run says so per bar; a run just played (its report's bars) is worked out from its counts.
    const clean = (b: (typeof run.bars)[number]) => b.flawless ?? ('right' in b && barFlawless(b as unknown as Parameters<typeof barFlawless>[0]));
    // Every bar with notes in it (an empty bar has none to judge), as the section's stars are.
    const flawless = r.stars === 3 && mine.length > 0 && mine.every(clean);
    const section = r.section.repeatOf !== undefined && sections[r.section.repeatOf] ? sections[r.section.repeatOf]! : r.section;
    return { ...r, section, flawless };
  });
}

/** The sections to learn: a repeat of an earlier one (the same printed bars) is left out, as it is learnt with it. */
export function learnableSections(sections: readonly Section[]): Section[] {
  return sections.filter((s) => s.repeatOf === undefined);
}

/** How each section is going, for one hands choice: best stars so far, and the latest score. */
export interface SectionProgress {
  section: Section;
  /** Best stars earned, 0 to 3 (0 also when it hasn't been played yet). */
  best: Stars;
  /** Latest score, 0 to 100, or undefined if not played yet. */
  last?: number;
  /** Times the section has been played all the way through. */
  runs: number;
  /** Played flawlessly at least once (a gold mark). */
  flawless?: boolean;
}

/** Each section's best stars and latest score over a piece's runs (oldest first) with these hands. */
export function sectionProgress(sessions: readonly Session[], sections: readonly Section[], hands: HandChoice): SectionProgress[] {
  const progress = learnableSections(sections).map<SectionProgress>((section) => ({ section, best: 0, runs: 0 }));
  const bySection = new Map(progress.map((p) => [p.section.index, p]));
  for (const run of sessions) {
    if (run.hands !== hands) continue;
    for (const r of runSections(run, sections)) {
      const p = bySection.get(r.section.index);
      if (!p) continue;
      p.best = Math.max(p.best, r.stars) as Stars;
      if (r.flawless) p.flawless = true;
      p.last = r.score;
      p.runs++;
    }
  }
  return progress;
}

/**
 * The section to work on next: a played one with one star or none (the weakest first), then the
 * first one not played yet, then the one furthest from three stars. Undefined once all have three.
 */
export function nextSection(progress: readonly SectionProgress[]): SectionProgress | undefined {
  const weakest = (list: readonly SectionProgress[]) =>
    list.reduce<SectionProgress | undefined>((a, b) => (!a || b.best < a.best || (b.best === a.best && (b.last ?? 0) < (a.last ?? 0)) ? b : a), undefined);
  const played = progress.filter((p) => p.runs > 0 && p.best < 3);
  return weakest(played.filter((p) => p.best <= 1)) ?? progress.find((p) => p.runs === 0) ?? weakest(played);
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
