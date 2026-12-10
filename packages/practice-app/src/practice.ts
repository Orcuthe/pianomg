import { loadScore, type Hand, type Score, type Section } from '@pianomg/score-model';
import { PracticePlayer } from '@pianomg/practice-player';
import { ScoreView } from '@pianomg/score-view';
import { PianoRoll, colorsFromCss } from '@pianomg/piano-roll';
import { Accompaniment, type BackingParts } from '@pianomg/accompaniment';
import { suggestFingering, type FingeringResult } from '@pianomg/fingering';
import { FlowScorer, WaitMode, flowReport, playerTimeline, waitReport, type Report } from '@pianomg/performance-matcher';
import { audio } from './audio.js';
import type { AudioOutput } from '@pianomg/native-midi';
import { boostLowNotes, outputWords, watchOutput, type LowNotes } from './speakers.js';
import { barProgress, learnableSections, nextSection, runSections, sectionProgress, shownFor, starLimit, type Backing, type HandChoice, type KeySound, type Library, type Listening, type PieceRecord, type PieceSettings, type PracticeMode, type Prefs, type Shown } from './library.js';
import type { HeardNote, ListeningSwitch } from './listening.js';
import { keepRun, RunRecorder, type RunLog } from './run-log.js';
import { notesAt, TAP_KEY, tapScore } from './tap-rhythm.js';
import { rhythmKey } from './trail.js';
import { $, esc, noteName, cssColour, timeAgo } from './ui.js';
import { LISTENING_OFF_LINE, MODES, MODE_ORDER, goalLine, modeLine, roundAgainLine } from './modes.js';
import { CopyMeCoach, type CopyMeState } from '@pianomg/practice-coach';
import { CopyMeSession } from './copy-me.js';
import { GOOD, type Step } from './next-step.js';
import { SLOWEST_STEP, roundSpeed, speedStep, stepSpeed } from './speed.js';
import { diagnoseSection, type ProblemKind, type SectionDiagnosis } from '@pianomg/piece-diagnosis';
import { copyMeSections, silentBars } from './structure.js';
import { cardFor, lightFormStrip, openCard, showFormStrip } from './card-view.js';
import { barSeconds, LEVEL_WORDS, SECURED, showMeScores, startLevel, STEADY_ENOUGH, TOGETHER, type BarPace, type ShowMeResult } from './show-me.js';
import { perfectLine, percentNote, scoreTone, scoreWord } from './score-words.js';
import { carryOn, stepWords, timeWords } from './piece-page.js';
import { WRONG_NOTE_SECONDS, describeWrong, showsWrongNotes, type WrongNote } from './wrong-notes.js';
import { HearingGuard, LEARN_NOTES, PLAY_IN_TIME, cantHear } from './hearing.js';
import type { NoteResult } from '@pianomg/performance-matcher';

interface ViewModeElement extends HTMLElement {
  value: string;
}

/** Three stars, filled up to `n`, read out as "2 of 3 stars". */
const starsHtml = (n: number) => `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('')}</span>`;
const barsText = (s: Section) => (s.firstNumber === s.lastNumber ? `bar ${esc(s.firstNumber)}` : `bars ${esc(s.firstNumber)}–${esc(s.lastNumber)}`);
/** The whole piece as one section, for a piece with none marked. */
const wholePiece = (score: Score): Section => ({ index: 0, label: '1', from: 0, to: score.measures.length - 1, firstNumber: score.measures[0]?.number ?? '1', lastNumber: score.measures.at(-1)?.number ?? '1' });
const sectionName = (s: Section) => (/^\d+$/.test(s.label) ? `Section ${esc(s.label)}` : esc(s.label));
const HANDS_NAMES: Record<HandChoice, string> = { right: 'Right hand', left: 'Left hand', both: 'Both hands' };

/** How far, in beats, Learn the notes lets the music run on past a note not yet played, slowing as it goes. */
const WAIT_SLACK = 0.5;

const handsFor = (choice: HandChoice): Hand[] => (choice === 'both' ? ['right', 'left'] : [choice]);

/** An element of package 5 that drives the player. */
interface PlayerControl extends HTMLElement {
  player: PracticePlayer | undefined;
}

const LISTENING_NAMES: Record<Listening, string> = { off: 'None', keys: 'Screen keys', piano: 'Digital piano', mic: 'Microphone' };
const PART_NAMES: Record<keyof Shown, string> = { sheet: 'Sheet music', falling: 'Falling notes', keys: 'Keyboard' };
const BACKING_NAMES: Record<Backing, string> = { off: 'Off', drums: 'Drums', bass: 'Bass and drums', band: 'Full band' };

/** Which parts of the band play for each backing choice. */
const BACKING_PARTS: Record<Backing, BackingParts> = {
  off: { bass: false, chords: false, drums: false },
  drums: { bass: false, chords: false, drums: true },
  bass: { bass: true, chords: false, drums: true },
  band: { bass: true, chords: true, drums: true },
};

/** The practice screen: sheet music, falling notes, controls, Wait mode, Play along, the report and history. */
/** Speeds the pupil can start Copy me at. */
const COPY_SPEEDS = [0.5, 0.6, 0.75, 0.9, 1];

export class PracticeScreen {
  piece: PieceRecord | null = null;
  score: Score | null = null;
  player: PracticePlayer | null = null;
  backing: Accompaniment | null = null;
  private sheet: ScoreView | null = null;
  /** The open piece's learning style, which the sheet music's layout can follow. */
  private style: 'traditional' | 'casual' = 'traditional';
  private roll: PianoRoll | null = null;
  private settings: PieceSettings | null = null;
  private stopFollowing: Array<() => void> = [];
  private unhook: Array<() => void> = [];
  private wait: WaitMode | null = null;
  private scorer: FlowScorer | null = null;
  private loadId = 0;
  private lastReport: Report | null = null;
  /** The piece's sections, each scored out of three stars. */
  private sections: Section[] = [];
  /** Finger numbers for notes the score leaves without one. */
  private fingering: FingeringResult | null = null;
  private saveTimer = 0;
  private roundTimer = 0;
  /** The step Carry on (or the piece page) opened the piece on, if any. */
  private step: Step | undefined;
  /** Show me what you can do is running: nothing marked or said, and how to end it. Holds the metronome to put back. */
  private showMe: { metronome: boolean; end: (atEnd: boolean) => void } | null = null;
  /** What Next does on the report: the step after this one, once it has been worked out. */
  private nextOffer: Step | null = null;
  /** The wrong note on show, and until when (performance.now() ms). */
  private wrongNote: { note: WrongNote; until: number } | null = null;
  /** Which parts of the screen are open. */
  private shown: Shown = { sheet: true, falling: false, keys: false };
  /** While choosing a loop by tapping bars: which bar the next tap sets. */
  private loopPick: 'first' | 'last' | null = null;
  /** A sheet redraw put off while the music played. */
  private layoutWaiting = false;
  /** Counts presses of Play, so only the latest starts the music once the sheet is ready. */
  private starting = 0;
  private loopFrom = 0;
  private isMidi = false;
  /** The mode's "who does what" line is showing, until Play or the first note replaces it with a prompt. */
  private intro = false;
  /** Copy me's turns, and the coach deciding what comes next. */
  private copy: CopyMeSession | null = null;
  private coach: CopyMeCoach | null = null;
  /** Copy me was started for this section (from the piece page): begin there if it isn't there already. */
  private copySectionWanted: number | undefined;
  /** Copy me's sections (each learnt chunk's bars), for choosing one to practise whole. */
  private copySections: Array<{ from: number; to: number }> = [];
  /** The name of who is practising, to talk to them; null when nobody has been added. */
  pupilName: string | null = null;
  /** Notices when nothing at all is arriving from the input while the pupil should be playing. */
  private guard = new HearingGuard(PLAY_IN_TIME);
  /** Play in time slowed down because nothing was heard: the speed it was at, to go back to. */
  private slowedFrom: number | null = null;
  /** "I can't hear you" is showing. */
  private cantHearShown = false;

  constructor(
    private readonly library: Library,
    private readonly listening: ListeningSwitch,
    private prefs: Prefs,
  ) {
    listening.onNote((note) => this.heard(note));
    listening.onStatus((status) => {
      $('listenStatus').textContent = status.text;
      $('listenStatus').dataset.problem = String(status.problem);
      // A problem (no microphone, piano unplugged) shows on the practice screen too, not only in Options.
      this.alert(status.problem ? status.text : '', true);
      document.body.dataset.listening = status.mode;
      // The microphone could take the band's chords for the learner's notes, so they drop out.
      if (this.settings) this.setBacking(this.settings.backing, false);
      const mode = $<ViewModeElement>('listening');
      if (mode.value !== status.mode) mode.value = status.mode;
      // With listening off there is nothing to judge, so it is plain practice with the music.
      if (status.mode === 'off' && this.mode !== 'listen') this.setPractice('listen');
      else {
        this.applyHands();
        this.updateExpected();
      }
      this.summarise();
    });
    listening.onLevel((level) => {
      for (const bar of document.querySelectorAll<HTMLElement>('.meter > i')) bar.style.width = `${Math.round(level * 100)}%`;
    });
    this.wire();
    this.setPrefs(prefs);
    window.setInterval(() => this.checkHearing(), 500);
  }

  get mode(): PracticeMode {
    return this.settings?.practice ?? 'listen';
  }

  /** The roll's key under a point, for taps on the drawn keyboard. */
  keyAt(x: number, y: number): number | null {
    return this.roll?.keyAt(x, y) ?? null;
  }

  /** Where the sound is going (null in a browser, or before Android has said). */
  private output: AudioOutput | null = null;

  /** Boost low notes or not, from the setting and where the sound is going; and say so in Settings. */
  private applyLowNotes() {
    const setting = this.prefs?.lowNotes ?? 'auto';
    const on = boostLowNotes(setting, this.output);
    audio.lowBoost = on;
    $('lowNotesNow').textContent =
      setting === 'auto' && this.output ? `Now ${outputWords(this.output)}, so low notes are ${on ? 'boosted' : 'left as they are'}.` : '';
  }

  setPrefs(prefs: Prefs): void {
    this.prefs = prefs;
    this.listening.keySound = prefs.keySound;
    $<ViewModeElement>('keySound').value = prefs.keySound;
    $<ViewModeElement>('lowNotes').value = prefs.lowNotes;
    this.applyLowNotes();
    $<ViewModeElement>('countIn').value = String(prefs.countIn);
    this.player?.setCountIn(prefs.countIn);
    this.summarise();
    if (!showsWrongNotes(prefs.wrongNotes, this.feel())) this.clearWrong();
    this.restyle();
  }

  /** Open a piece, as it was left. */
  async open(piece: PieceRecord, startBar?: { measureIndex: number; action: 'listen' | 'show' }, step?: Step): Promise<void> {
    const id = ++this.loadId;
    this.close();
    this.piece = piece;
    this.step = undefined;
    this.score = loadScore(piece.data);
    this.fingering = suggestFingering(this.score);
    this.sections = this.library.sections(piece);
    this.settings = await this.library.settings(piece.id);
    // The learning style decides some defaults: scrolling music, note names, speed steps, a loop speeding up.
    this.style = (await this.library.plan(piece.id)).style ?? 'traditional';
    void this.library.touch(piece.id);
    if (id !== this.loadId) return;
    const score = this.score;
    const s = this.settings;
    // Learn the notes is now Play in time at the pupil's own pace (December 2026).
    if (s.practice === 'wait') {
      s.practice = 'along';
      s.ownPace = true;
    }

    // A little more time in hand than the player's defaults: phones and tablets can stall the page for
    // a moment (a redraw, tidying memory), and notes handed over too late play late, out of time.
    this.player = new PracticePlayer(score, { clock: audio.clock, instrument: audio.instrument, metronome: audio.click, lookahead: 0.25, startDelay: 0.08 });
    this.player.setSpeed(s.speed);
    // A loop kept from last time, except in Listen, which starts with looping off.
    if (s.loopBars && s.practice !== 'listen') this.player.setLoopBars(s.loopBars[0], s.loopBars[1]);
    this.player.setMetronome(s.metronome);
    this.player.setCountIn(this.prefs.countIn);
    // A bar's lead-in each time a loop comes round, so there's time to get ready again.
    this.player.setLoopCountIn(1);
    this.backing = new Accompaniment(score, { instrument: audio.band });
    this.player.addTrack(this.backing);
    this.setBacking(s.backing, false);
    this.setBackingVolume(s.backingVolume, false);
    this.showChord();
    for (const id of ['tempo', 'loop']) $<PlayerControl>(id).player = this.player;
    // Remember speed, loop, hands and metronome as they change.
    // Settings can change while the music is being scheduled (Copy me mutes a hand as a loop comes
    // round), so the screen catches up on the next frame, once, however many changed.
    let changeFrame = 0;
    this.player.on('change', () => {
      if (changeFrame) return;
      changeFrame = requestAnimationFrame(() => {
        changeFrame = 0;
        if (!this.player) return;
        this.rememberPlayer();
        // A loop on or off changes what success is.
        this.showGoal();
        this.showHands();
        this.showSpeedLoop();
        this.showLoopOnly();
        this.showTransport();
        this.summarise();
      });
    });
    let lastState = this.player.state;
    this.player.on('statechange', (state) => {
      // Starting afresh from a loop's start (not carrying on after a pause): a written-out loop starts at its first round.
      const player = this.player;
      const fresh = (lastState === 'stopped' || lastState === 'paused' || lastState === 'ended') && (state === 'playing' || state === 'counting-in');
      if (fresh && player?.loop && player.position <= player.loop.start + 1e-3) this.sheet?.restartLoop();
      lastState = state;
      // A redraw put off while the music played.
      if (this.layoutWaiting && !player?.isPlaying) this.showLoopOnly();
      this.showTransport();
      this.showCountdown();
    });
    this.showTransport();
    this.loopPick = null;
    this.showSpeedLoop();

    const look = this.look();
    const isMidi = score.source === 'midi';
    this.isMidi = isMidi;
    this.shown = shownFor(s);
    this.roll = new PianoRoll($<HTMLCanvasElement>('roll'), score, {
      colors: this.rollColours(),
      showFingering: look.fingering,
      suggestedFingering: this.suggested('all'),
      showNoteNames: look.noteNames,
      mode: this.rollMode(),
    });

    $('pieceTitle').textContent = piece.title;
    $('composer').textContent = piece.composer ? `by ${piece.composer}` : '';
    $('sheetNote').hidden = !isMidi;
    this.showParts();
    this.setPractice(this.listening.judging ? s.practice : 'listen', false);
    this.hideReport();
    void this.showHistory();

    if (!isMidi) {
      $('sheet').replaceChildren();
      try {
        const view = await ScoreView.create($('sheet'), piece.data, { ...look, layout: this.sheetLayout(), lineLeadIn: Math.max(1, this.prefs.countIn), suggestedFingering: this.suggested('marked'), colors: this.sheetColours(), scrollContainer: $('sheetScroll') });
        if (id !== this.loadId) return view.dispose();
        this.sheet = view;
        this.labelLayoutToggle();
        this.follow();
        view.onBarClick((bar) => {
          if (this.loopPick !== null) return this.pickLoopBar(bar);
          if (this.copy) return this.copySection(this.sections.findIndex((sec) => bar >= sec.from && bar <= sec.to));
          if (!this.wait) return this.player?.seekToBar(bar);
          this.wait.seekToBar(bar);
          this.syncMusic(true);
          this.updateExpected();
          this.prompt();
        });
      } catch (error) {
        $('sheet').textContent = `The sheet music could not be drawn: ${(error as Error).message}`;
      }
    }
    if (id !== this.loadId) return;
    if (startBar) this.goToBar(startBar.measureIndex, startBar.action === 'listen');
    else if (step) this.startStep(step);
  }

  /**
   * Set up a step the piece page chose (Carry on, Play it through, or an activity): its bars, speed and
   * mode, then say who does what, with one tap to begin. Without listening, a marked step becomes Listen:
   * the pupil can still play along on their own piano, unmarked.
   */
  private startStep(step: Step, now = false) {
    const player = this.player;
    const s = this.settings;
    if (!player || !s) return;
    // Show me waits for the pupil for now (see show-me.ts), so drifting off the beat can't wreck it.
    // A notes step ('wait') is Play in time at the pupil's own pace.
    let mode: PracticeMode = step.activity === 'showme' ? 'wait' : step.activity === 'through' || step.activity === 'perform' || step.activity === 'shape' || step.activity === 'rhythm' || step.activity === 'wait' ? 'along' : step.activity;
    if (MODES[mode].marked && !this.listening.judging) mode = 'listen';
    // Listen, from a step, starts with both hands heard.
    if (mode === 'listen' && (s.hear ?? 'both') !== 'both') {
      s.hear = 'both';
      this.save({ hear: 'both' });
    }
    player.pause();
    this.sheet?.clearNoteMarks();
    this.clearWrong();
    // Let go of the mode before first: leaving Copy me puts back the piece's own loop and speed, which
    // mustn't undo this step's.
    for (const off of this.unhook) off();
    this.unhook = [];
    this.step = step;
    // At the pupil's own pace on a notes step, in time otherwise (they can still switch it).
    const own = step.activity === 'wait';
    if (!!s.ownPace !== own) {
      s.ownPace = own;
      this.save({ ownPace: own });
      this.showOwnPace();
    }
    // The hands for this step: one hand on its own, or the part being learnt. The hand boxes show it.
    const hands = step.hands ?? s.part ?? 'both';
    if (hands !== s.youPlay) {
      s.youPlay = hands;
      this.save({ youPlay: hands });
      this.showHands();
    }
    if (step.bars) player.setLoopBars(step.bars[0], step.bars[1]);
    else player.clearLoop();
    player.seekToBar(step.bars?.[0] ?? 0);
    if (mode !== 'copy') player.setSpeed(step.speed);
    this.copySectionWanted = mode === 'copy' ? step.section : undefined;
    this.tapWanted = step.activity === 'rhythm' && mode === 'along';
    this.setPractice(mode);
    // Up to speed with the band: turned on just for this step, if it's off, and back as it was after.
    // Casual's runs leave the backing alone once the pupil has chosen it.
    if (step.band && s.backing === 'off' && !(this.style === 'casual' && s.backingChosen)) {
      this.bandWas = 'off';
      this.setBacking(this.listening.mode === 'mic' ? 'drums' : 'band', false);
    }
    const words = this.score ? stepWords(step, this.score, s.youPlay) : '';
    if (step.activity === 'showme' && mode === 'wait') return this.startShowMe(words);
    if (step.activity === 'perform' && mode === 'along') return this.startPerform(words);
    if (now) {
      // Straight on (Next, in the same activity): say what's happening and go, with the usual count-in.
      this.say(`${words}. ${step.why ? `${step.why}. ` : ''}${this.modeLine()}`, '');
      this.togglePlay();
      return;
    }
    this.showIntro(words);
    this.showWhy(step);
    if (this.tapping) {
      $('introIcon').textContent = '🥁';
      $('introName').textContent = 'Tap the rhythm';
      $('introLine').textContent = 'Tap the rhythm of these bars on any key: one tap where each note starts (both hands together are one tap). The click keeps the beat. On rests and long notes, wait.';
    }
    const dialog = $<HTMLDialogElement>('modes');
    if (!dialog.open) dialog.showModal();
  }

  /** On the start card: why this step (a drop-back, a tricky spot, just the new bits…). */
  private showWhy(step: Step) {
    $('introWhy').textContent = step.why;
    $('introWhy').hidden = !step.why;
  }

  /**
   * A step is done (or a run on it ended): work out what Carry on does next, and offer it on the report's
   * Next button, so the pupil goes straight on without going back to the piece page. With no report (Listen,
   * Copy me), the sheet opens with just `big` and `line`.
   */
  private async offerNext(big?: string, line?: string) {
    const piece = this.piece;
    const score = this.score;
    const s = this.settings;
    if (!piece || !score || !s || !this.step) return;
    const { step } = await carryOn(this.library, piece, score, s.part ?? 'both');
    if (piece !== this.piece) return;
    this.nextOffer = step;
    $('reportNext').innerHTML = `Next: ${esc(stepWords(step, score, s.youPlay))} ›${step.why ? `<span class="why">${esc(step.why)}</span>` : ''}<small class="midC">tap here or press middle C</small>`;
    // Casual: a tricky section (or Copy me on it) to choose instead, in place of "Loop those bars".
    const offer = step.offer;
    $('reportOffer').hidden = !offer;
    if (offer) {
      $('reportOffer').innerHTML = `${esc(offer.why)}<span class="why">${esc(stepWords(offer, score, s.youPlay))}</span>`;
      $('tryLoop').hidden = true;
    }
    if (big === undefined) return;
    this.lastReport = null;
    $('overall').textContent = big;
    $('overall').dataset.tone = 'good';
    $('summary').textContent = line ?? '';
    $('sectionStars').innerHTML = '';
    $('bars').innerHTML = '';
    $('starHint').textContent = '';
    $('tryLoop').hidden = true;
    const sheet = $<HTMLDialogElement>('reportSheet');
    if (!sheet.open) sheet.showModal();
  }

  /** Leave the piece: stop playing and let go of everything. */
  close(): void {
    this.endRecording();
    this.restoreBand();
    this.leaveTapping();
    this.leaveShowMe();
    this.leavePerform();
    this.player?.pause();
    for (const off of this.unhook) off();
    this.unhook = [];
    for (const stop of this.stopFollowing) stop();
    this.stopFollowing = [];
    this.player?.dispose();
    this.sheet?.dispose();
    this.player = null;
    this.backing = null;
    this.sheet = null;
    this.roll = null;
    this.wait = null;
    this.scorer = null;
    this.wrongNote = null;
    this.showCountdown();
    window.clearTimeout(this.saveTimer);
  }

  /** Jump to a bar; with `play`, loop it so it can be heard. */
  goToBar(measureIndex: number, play: boolean): void {
    if (!this.player) return;
    if (play) {
      this.player.setLoopBars(measureIndex, measureIndex);
      this.player.seekToBar(measureIndex);
      audio.ensure();
      const player = this.player;
      void this.layoutReady().then(() => {
        if (this.player === player && !player.isPlaying) player.play();
      });
      this.say(`Looping bar ${this.score?.measures[measureIndex]?.number ?? measureIndex + 1}. Clear the loop to play on.`, '');
    } else {
      this.player.seekToBar(measureIndex);
    }
  }

  // ---- practising --------------------------------------------------------------

  setPractice(next: PracticeMode, save = true): void {
    this.endRecording();
    this.restoreBand();
    this.leaveTapping();
    this.leaveShowMe();
    this.leavePerform();
    this.showMeEnd = null;
    for (const off of this.unhook) off();
    this.unhook = [];
    this.wait = null;
    this.scorer = null;
    this.player?.holdAt(null);
    this.clearWrong();
    // Every exercise starts with the music unmarked: no colours left from an earlier one (or from Show me).
    this.sheet?.clearNoteMarks();
    if (!this.listening.judging) next = 'listen';
    if (this.settings) this.settings.practice = next;
    if (save) this.save({ practice: next });
    document.body.dataset.practice = next;
    this.showMode();
    this.showHands();
    this.showOwnPace();
    this.summarise();
    const player = this.player;
    const score = this.score;
    if (!player || !score || !this.settings) return;
    player.pause();
    const learner = handsFor(this.settings.youPlay);
    this.applyHands();
    // Listen starts with looping off (Loop can still be turned on while listening).
    if (next === 'listen' && player.loop) player.clearLoop();
    // The sheet shows a loop written out, or not (Listen), once this mode is set up.
    requestAnimationFrame(() => this.showLoopOnly());

    if (next === 'wait') {
      const loop = player.loop;
      const wait = new WaitMode(score, { hands: learner, loopBars: loop ? this.loopBars(loop) : null });
      this.wait = wait;
      /** The learner finished the loop, and the music is playing on to its end before going round. */
      let wrapping = false;
      let rounds = 0;
      /** Steps where a wrong key came first: green once found (it's the right note); right first time is gold. */
      const stumbled = new Set<number>();
      // Show me: nothing marked or said while playing, just a count of notes heard; the marks go on at the end.
      let quietHeard = 0;
      const quietMarks: Array<[number, number, 'perfect' | 'hit']> = [];
      this.heardQuietly(0);
      this.unhook.push(
        wait.on('correct', (e) => {
          if (this.showMe) {
            quietMarks.push([e.step.beat, e.midi, stumbled.has(e.step.index) ? 'hit' : 'perfect']);
            return this.heardQuietly(++quietHeard);
          }
          this.sheet?.markNote(e.step.beat, e.midi, stumbled.has(e.step.index) ? 'hit' : 'perfect');
          this.clearWrong();
          if (e.remaining.length) this.say(`Yes! And ${e.remaining.map(noteName).join(' and ')}.`, 'good');
        }),
        wait.on('wrong', (e) => {
          stumbled.add(e.step.index);
          if (this.showMe) return this.heardQuietly(++quietHeard);
          const due = e.step.notes.filter((n) => wait.waitingFor.includes(n.pitch.midi)).map((n) => n.pitch);
          const wrong = describeWrong(e.midi, due, score.measures[e.step.measureIndex]?.keyFifths);
          this.showWrong(wrong, 'wait');
          this.say(`That was ${wrong.label}. Try ${wait.waitingFor.map(noteName).join(' and ')}.`, 'bad');
        }),
        wait.on('step', (e) => {
          this.clearWrong();
          // Played before the music got there: the music jumps to where they are.
          if (player.isPlaying && e.step.beat > player.position + 0.25) player.seek(e.step.beat);
          if (!wrapping) this.syncMusic();
          this.updateExpected();
          if (e.next && !this.showMe) this.say(`Yes! Now ${wait.waitingFor.map(noteName).join(' and ')}.`, 'good');
        }),
        wait.on('loop', () => {
          const report = waitReport(score, wait.results);
          rounds++;
          wait.reset();
          stumbled.clear();
          this.sheet?.clearNoteMarks();
          // Round and round until mastered (a Carry on step's pass mark, otherwise every note right first time), or Pause.
          const target = this.stepTarget('wait');
          if (report.overall >= target) {
            player.pause();
            this.finishRun(report, 'wait');
            this.say(target < 100 ? `Mastered!${this.pct(report.overall)} Round ${rounds}.` : `Perfect! Every note right, round ${rounds}.`, 'good');
            this.showRound(rounds, report, true);
            return;
          }
          this.finishRun(report, 'wait', false);
          this.showRound(rounds, report, false);
          // The music plays on to the end of the loop, counts in a bar, and waits again once it comes round.
          if (player.isPlaying) {
            wrapping = true;
            player.holdAt(null);
          }
          this.say(`Round ${rounds}: ${scoreWord(report.overall)}${this.pct(report.overall)} ${roundAgainLine('wait', target)}`, report.overall >= 80 ? 'good' : 'meh');
        }),
        wait.on('finished', (e) => {
          if (this.showMe) return this.showMe.end(true);
          this.say('You reached the end!', 'good');
          this.finishRun(waitReport(score, e.bars), 'wait');
        }),
        player.on('loop', () => {
          if (!wrapping) return;
          wrapping = false;
          this.syncMusic();
        }),
        player.on('change', () => {
          const l = player.loop;
          const before = wait.position;
          wait.setLoopBars(l ? this.loopBars(l) : null);
          if (wait.position !== before) this.syncMusic(true);
          this.prompt();
        }),
        () => player.holdAt(null),
      );
      // How Show me ends: at the end of the piece, or "That's as far as I've got" (the bar waiting isn't counted).
      this.showMeEnd = (atEnd) => {
        player.pause();
        const waitingIn = score.measures.findIndex((m) => m.start + m.duration > wait.position + 1e-6);
        const reachedTo = atEnd || waitingIn < 0 ? score.measures.length - 1 : waitingIn - 1;
        const results = wait.results.filter((b) => b.measureIndex <= reachedTo);
        const pace = new Map(results.filter((b) => b.steps > 0).map((b) => [b.measureIndex, { seconds: b.seconds, expected: barSeconds(score, b.measureIndex, player.speed) }]));
        const right = results.reduce((n, b) => n + b.steps, 0);
        const wrong = results.reduce((n, b) => n + b.wrong, 0);
        this.finishShowMe(waitReport(score, results).bars, reachedTo, { pace, right, wrong, marks: quietMarks.filter(([beat]) => beat < (score.measures[reachedTo]?.start ?? 0) + (score.measures[reachedTo]?.duration ?? 0)) });
      };
    } else if (next === 'listen') {
      this.noteListening(player, score);
    } else if (next === 'copy') {
      this.startCopy(player, score, learner);
    } else if (next === 'along') {
      // Tap the rhythm: marked on one note per onset, any key counting; the click on while tapping.
      const tap = this.tapWanted;
      this.tapWanted = false;
      if (tap) {
        this.tapping = { metronome: player.metronomeOn };
        player.setMetronome(true);
      }
      // "Wait for me": below full speed (as set), the music slows and waits for a note the pupil hasn't played; at
      // full speed it keeps going, as that's the run for stars. Never while tapping, or in Show me or Perform.
      const waits = () =>
        !tap && !this.showMe && !this.performing && (!!this.settings?.ownPace || this.prefs.waitInTime === 'always' || (this.prefs.waitInTime === 'learning' && player.speed < 0.995));
      const scorer = new FlowScorer(tap ? tapScore(score, learner) : score, playerTimeline(player, undefined, () => audio.soundDelay), {
        hands: tap ? ['right'] : learner,
        waiting: () => waits() && player.waiting,
      });
      this.scorer = scorer;
      const barAt = (beat: number) => Math.max(0, score.measures.findIndex((m) => m.start + m.duration > beat + 1e-6));
      // What this attempt (or this round of a loop) is marked on: only its own results, and only the bars
      // being practised. Notes before where the pupil started (or before a loop, such as its lead-in bar)
      // aren't theirs to play, so they mustn't count as missed.
      let passFrom = 0;
      let fromBar = barAt(player.position);
      const practised = (r: { measureIndex: number }) => {
        const loop = player.loop;
        const [lo, hi] = loop ? this.loopBars(loop) : [fromBar, Infinity];
        return r.measureIndex >= lo && r.measureIndex <= hi;
      };
      let quietHeard = 0;
      this.heardQuietly(0);
      const attempt = () => {
        const results = scorer.results.slice(passFrom).filter(practised);
        this.runResults = results;
        return flowReport(score, results);
      };
      const words = { perfect: 'Perfect!', good: 'Good', early: 'A bit early', late: 'A bit late', missed: 'Missed one', wrong: 'Wrong note' } as const;
      this.unhook.push(
        scorer.onResult((r) => {
          // Notes outside the bars being practised (such as before a loop) aren't the pupil's to play: say nothing.
          if (!practised(r)) return;
          if (r.grade === 'missed') this.guard.missed();
          // Show me measures, it doesn't teach: no marks or words while playing.
          if (this.showMe || this.performing) {
            // Nothing marked or said, but the pupil can see it's listening: a count of the notes heard.
            if (r.grade !== 'missed') this.heardQuietly(++quietHeard);
            return;
          }
          if (tap) {
            if (r.grade === 'wrong') return this.say('Only tap where a note starts', 'bad');
            const mark = r.grade === 'perfect' ? 'perfect' : r.grade === 'good' ? 'hit' : r.grade === 'missed' ? 'missed' : 'close';
            for (const n of notesAt(score, learner, r.beat)) this.sheet?.markNote(n.start, n.pitch.midi, mark);
            if (r.rightKey) return this.say(r.rightKey === 'late' ? 'A bit late' : 'A bit early', 'meh');
            return this.say(words[r.grade], r.grade === 'perfect' || r.grade === 'good' ? 'good' : r.grade === 'missed' ? 'bad' : 'meh');
          }
          this.markOnSheet(r);
          // The right key, just too early or late to count: say so, not "Wrong note".
          if (r.rightKey) return this.say(r.rightKey === 'late' ? 'Right note, a bit late' : 'Right note, a bit early', 'meh');
          this.say(words[r.grade], r.grade === 'perfect' || r.grade === 'good' ? 'good' : r.grade === 'missed' || r.grade === 'wrong' ? 'bad' : 'meh');
          if (r.grade === 'wrong') this.showWrong(describeWrong(r.midi, this.dueNear(r.beat), score.measures[r.measureIndex]?.keyFifths), this.feel() === 'wait' ? 'wait' : 'along');
        }),
        // The player says a loop is coming round a moment before it is heard; settle the pass when it is.
        player.on('loop', (l) => (comingRound = l)),
        player.on('statechange', (state) => {
          if (state === 'ended') {
            scorer.finish();
            if (this.showMe) this.showMe.end(true);
            else this.finishRun(attempt(), 'along');
          }
          if (state === 'playing') this.hideReport();
        }),
      );
      let comingRound: { start: number; end: number } | null = null;
      let rounds = 0;
      // A loop speeding up as it goes (Casual, or as chosen): the speed it started at, so a poor round can't slide far below.
      let loopStarted = player.speed;
      let last = player.position;
      let raf = 0;
      const tick = () => {
        const at = player.position;
        if (at < last - 1e-6) {
          // The music went back: round the loop, or back to the start, an earlier bar, or Play after the end.
          const loop = comingRound;
          comingRound = null;
          if (loop) {
            // Settle the round just played (its last notes too), then mark that round alone.
            scorer.newPass(loop.start, loop.end);
            this.sheet?.clearNoteMarks();
            const report = attempt();
            passFrom = scorer.results.length;
            rounds++;
            // Round and round, with a bar's lead-in each time, until it's mastered or Pause. A step Carry on
            // chose is mastered at its pass mark (then Carry on moves on); otherwise only all perfect stops it.
            const target = this.stepTarget('along');
            // Speeding up as it goes: a good round below full speed goes round again a step faster, a poor one slower.
            const speedTo = this.loopSpeedsUp() ? roundSpeed(player.speed, report.overall, speedStep(this.style), loopStarted) : null;
            if (speedTo !== null) {
              const faster = speedTo > player.speed;
              player.setSpeed(speedTo);
              this.finishRun(report, 'along', false);
              const pct = Math.round(speedTo * 100);
              this.say(`Round ${rounds}: ${scoreWord(report.overall)}${this.pct(report.overall)} ${faster ? (speedTo >= 0.995 ? 'Full speed now!' : `A little faster: ${pct}%.`) : `A little slower: ${pct}%.`}`, faster ? 'good' : 'meh');
              this.showRound(rounds, report, false);
            } else if (report.overall >= target) {
              player.pause();
              this.finishRun(report, 'along');
              this.say(`${target < 100 ? 'Mastered!' : scoreWord(report.overall, report.perfect === report.notes)}${this.pct(report.overall)} Round ${rounds}.`, 'good');
              this.showRound(rounds, report, true);
            } else {
              this.finishRun(report, 'along', false);
              this.say(`Round ${rounds}: ${scoreWord(report.overall)}${this.pct(report.overall)} ${roundAgainLine('along', target)}`, report.overall >= 80 ? 'good' : 'meh');
              this.showRound(rounds, report, false);
            }
          } else {
            // A fresh attempt from here: notes already played can be played again.
            scorer.rewind(at);
            passFrom = scorer.results.length;
            fromBar = barAt(at);
            loopStarted = player.speed;
            this.clearWrong();
            this.sheet?.clearNoteMarks();
            this.say('', '');
          }
        } else if (!player.isPlaying && at > last + 1e-6) {
          // Moved on while stopped (a tap on a later bar): a fresh attempt from there.
          scorer.rewind(at);
          passFrom = scorer.results.length;
          fromBar = barAt(at);
        }
        last = at;
        // Not during a count-in: the lead-in before a loop comes round counts down from before the loop.
        if (player.isPlaying && player.state !== 'counting-in') {
          // Missed only once the music as heard has passed a note.
          scorer.update(at - audio.soundDelay / (60 / Math.max(1, player.tempo.currentBpm)));
          this.updateExpected();
        }
        // Wait for me: hold the music at the pupil's next note, easing to a stop a little after it is due.
        if (waits()) {
          const loop = player.loop;
          const from = loop ? loop.start : (score.measures[fromBar]?.start ?? 0);
          const due = scorer.due(from);
          if (!due) player.holdAt(null);
          else player.holdAt(due.beat, Math.min(scorer.waitBuffer(), due.next === null ? Infinity : (due.next - due.beat) * 0.6));
        } else if (player.holdBeat !== null) player.holdAt(null);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      this.unhook.push(() => {
        cancelAnimationFrame(raf);
        player.holdAt(null);
      });
      // How Show me ends: at the end of the piece, or "That's as far as I've got" (the bar being played isn't counted).
      this.showMeEnd = (atEnd) => {
        if (!atEnd) {
          player.pause();
          scorer.update(player.position);
        }
        const reachedTo = atEnd ? score.measures.length - 1 : barAt(player.position) - 1;
        const report = attempt();
        this.finishShowMe(report.bars.filter((b) => b.measureIndex <= reachedTo), reachedTo);
      };
    }
    // Who does what, until Play or the first note.
    this.intro = true;
    this.showTransport();
    this.say(this.modeLine(), '');
    this.hideReport();
    this.follow();
    this.updateExpected();
    this.setBacking(this.settings.backing, false);
  }

  /** The music is playing or the pupil is being marked: middle C is a note then, not a button press. */
  get busy(): boolean {
    return !!this.player?.isPlaying || !!this.copy?.active;
  }

  private heard(note: HeardNote) {
    if (note.type !== 'on') {
      // Releases aren't marked yet, but they're recorded: how long notes are held matters for the timing work.
      if (note.type === 'off' && this.recorder) this.recorder.heard(note, this.player?.isPlaying ? this.player.position : null);
      return;
    }
    // Something arrived from the input, right or wrong: it can hear.
    this.guard.heard(performance.now() / 1000);
    if (this.cantHearShown) this.hideCantHear(true);
    // A sheet or card is open (Start, Next): a note there is for its button (middle C), not the music.
    if (document.querySelector('dialog[open]')) return;
    this.endIntro();
    if (this.wait || this.scorer) this.recordNote(note);
    if (this.copy) this.copy.heard(note);
    else if (this.wait) this.wait.heard(note);
    else if (this.scorer && this.player?.isPlaying) this.scorer.heard(this.tapping ? { ...note, midi: TAP_KEY } : note);
  }

  /**
   * Show which wrong note was played, if the setting allows it in this mode: the key turns pink
   * with its name, and in Wait for me the note is drawn in pink on the music beside the one due.
   */
  private showWrong(note: WrongNote, mode: 'wait' | 'along' | 'copy') {
    if (!showsWrongNotes(this.prefs.wrongNotes, mode)) return;
    this.wrongNote = { note, until: performance.now() + WRONG_NOTE_SECONDS[mode] * 1000 };
    // In Play along the music moves on, so the mark would land in the wrong place: the key is enough.
    if (mode === 'wait') this.sheet?.markPlayed({ pitch: note.pitch, near: note.near });
  }

  private clearWrong() {
    if (!this.wrongNote) return;
    this.wrongNote = null;
    this.sheet?.markPlayed(null);
  }

  /** The wrong key for the keyboard to show now, if any. */
  private wrongKeys(): Array<{ midi: number; label: string }> {
    const w = this.wrongNote;
    if (!w) return [];
    if (performance.now() > w.until) {
      this.clearWrong();
      return [];
    }
    return [{ midi: w.note.midi, label: w.note.label }];
  }

  /** The learner's notes due around a beat in Play along, to name a wrong note beside. */
  private dueNear(beat: number) {
    const score = this.score;
    if (!score || !this.settings) return [];
    const hands = handsFor(this.settings.youPlay);
    const mine = score.notes.filter((n) => hands.includes(n.hand));
    if (!mine.length) return [];
    const nearest = mine.reduce((best, n) => (Math.abs(n.start - beat) < Math.abs(best.start - beat) ? n : best));
    return mine.filter((n) => Math.abs(n.start - nearest.start) < 1e-6).map((n) => n.pitch);
  }

  /** Tell the microphone which notes are coming, so it hears them more readily. */
  private updateExpected() {
    if (this.listening.mode !== 'mic') return;
    if (this.wait) return this.listening.expect(this.wait.waitingFor);
    // Tapping: any key will do, so nothing in particular to listen for.
    if (this.tapping) return this.listening.expect([]);
    const player = this.player;
    const score = this.score;
    if ((!this.scorer && !this.copy?.trying) || !player || !score || !this.settings) return this.listening.expect([]);
    const hands = handsFor(this.settings.youPlay);
    const at = player.position;
    const soon = score.notes.filter((n) => hands.includes(n.hand) && n.start > at - 0.5 && n.start < at + 1).map((n) => n.pitch.midi);
    this.listening.expect([...new Set(soon)]);
  }

  /**
   * Wait for me with the music playing: the music (the other hand, the band and the click) plays in
   * time and waits at each note the learner is due to play until they play it. With `jump`, the
   * learner's place moved (a bar tapped, back to start), so the music goes there too.
   */
  private syncMusic(jump = false) {
    const wait = this.wait;
    const player = this.player;
    if (!wait || !player) return;
    if (jump && player.isPlaying) player.seek(wait.position);
    if (wait.finished) return player.holdAt(null);
    // A little slack past each note: the music runs on, slowing, for up to half a beat (less where the next
    // note comes sooner), so a note played a little late meets music still moving, not one stopped dead.
    const at = wait.position;
    const next = wait.allSteps.find((st) => st.beat > at + 1e-6)?.beat;
    const buffer = Math.max(0, Math.min(WAIT_SLACK, next === undefined ? WAIT_SLACK : (next - at) * 0.6));
    player.holdAt(at, buffer);
  }

  /** Where the music is: in Wait for me, the music's place while it plays, or else the note waited for. */
  private musicPosition(): number {
    const wait = this.wait;
    const player = this.player;
    if (wait && player?.isPlaying) {
      // Playing on freely (to the end of a loop, or of the piece): follow the music.
      if (player.holdBeat === null) return player.position;
      return Math.min(player.position, wait.position);
    }
    return wait?.position ?? player?.position ?? 0;
  }

  /** Play or pause. In Wait for me, the music starts from the note being waited for. */
  private togglePlay() {
    const player = this.player;
    if (!player) return;
    audio.ensure();
    if (!player.isPlaying) this.endIntro();
    // Copy me plays turn by turn: Play starts a turn (the example, then the pupil's try), Pause stops it.
    if (this.copy) {
      if (player.isPlaying) this.copy.stop();
      else this.copy.startTurn();
      return;
    }
    if (player.isPlaying) return player.pause();
    // Start once the sheet music is drawn for what's about to play, so a redraw can't hold up the first notes.
    const start = ++this.starting;
    void this.layoutReady().then(() => {
      if (start !== this.starting || this.player !== player || player.isPlaying) return;
      if (this.wait) {
        if (this.wait.finished) {
          this.sheet?.clearNoteMarks();
          this.wait.restart();
          this.updateExpected();
          this.prompt();
        }
        player.seek(this.wait.position);
        this.syncMusic();
      }
      player.play();
    });
  }

  private prompt() {
    // Show me measures: it doesn't say which notes come next.
    if (this.intro || this.showMe || !this.wait || this.wait.finished) return;
    this.say(`Play ${this.wait.waitingFor.map(noteName).join(' and ')}`, '');
  }

  /**
   * Copy me: the coach (package 18) picks the bars, and the session plays them as alternating loops,
   * "PianOMG plays" then the pupil, counting them in and marking their loop. Where it got to is kept for the pupil, the piece and the hands, to carry on next time.
   */
  private startCopy(player: PracticePlayer, score: Score, learner: Hand[]) {
    const piece = this.piece;
    const s = this.settings;
    if (!piece || !s) return;
    const hands = s.youPlay;
    // Repeats of a section (the same printed bars again) are learnt with it, so Copy me leaves them out.
    const learnable = learnableSections(this.sections);
    // A chunk like an earlier one is learnt by its differences: Copy me works on just those bars.
    const sections = learnable.length ? copyMeSections(score, this.sections) : [{ from: 0, to: score.measures.length - 1 }];
    // Starts slowly (60%) whatever the piece's own speed, and works up as bars are learnt.
    // Bars where the hands copied have nothing to play (a left-hand introduction, say) are left out.
    const silent = silentBars(score, learner);
    const coach = new CopyMeCoach({ sections, silent });
    this.coach = coach;
    this.copySections = sections;
    const screen = this;
    const session = new CopyMeSession({
      player,
      score,
      learner,
      get coach() {
        return screen.coach!;
      },
      waits: () => this.prefs.waitInCopy,
      name: () => this.pupilName,
      say: (text, tone) => this.say(text, tone),
      percent: (score) => this.pct(score),
      badge: (big, small, tone) => this.showBadge(big, small, tone, tone === 'good' && big === 'Mastered!' ? 3500 : 2500),
      // On a section Carry on chose: once Copy me moves past it, that step is done.
      passed: (_chunk, outcome) => {
        const step = this.step;
        if (step?.activity !== 'copy' || step.section === undefined) return false;
        const place = this.coachIndex(step.section);
        if (outcome.kind === 'passed' && outcome.next.section === place) return false;
        const section = this.sections[step.section];
        void this.offerNext('Mastered!', section ? `You can copy ${sectionName(section).replace(/&amp;/g, '&')} all the way through.` : 'You can copy it all the way through.');
        return true;
      },
      save: () => {
        if (this.coach) void this.library.saveCopyState(piece.id, hands, this.coach.state);
      },
      show: () => this.showCopy(),
      ready: () => this.layoutReady(),
      result: (r) => {
        this.markOnSheet(r);
        // A wrong key shows pink with its name, as in Play in time.
        if (r.grade === 'wrong' && this.score) this.showWrong(describeWrong(r.midi, this.dueNear(r.beat), this.score.measures[r.measureIndex]?.keyFifths), 'copy');
      },
      newTry: () => this.sheet?.clearNoteMarks(),
      silent: (stopped) => {
        if (stopped) this.showCantHear(true);
        else {
          const input = this.listening.mode;
          const what = input === 'mic' ? ' If you were playing, the microphone isn’t hearing you.' : input === 'piano' ? ' If you were playing, no notes are reaching me from the piano.' : '';
          this.say(`I didn’t hear you play. After the count of 3, 2, 1 it’s your turn.${what}`, 'bad');
        }
      },
      latency: () => {
        return audio.soundDelay;
      },
    });
    this.copy = session;
    this.unhook.push(() => {
      session.dispose();
      this.copy = null;
      this.coach = null;
      // Back to the piece's own loop, speed, click and count-in.
      player.setStopAtLoopEnd(false);
      player.holdAt(null);
      player.setCountIn(this.prefs.countIn);
      player.setLoopCountIn(1);
      player.setSpeed(s.speed);
      player.setMetronome(s.metronome);
      if (s.loopBars) player.setLoopBars(s.loopBars[0], s.loopBars[1]);
      else player.clearLoop();
    });
    this.showCopy();
    const wanted = this.copySectionWanted;
    this.copySectionWanted = undefined;
    void this.library.copyState<CopyMeState>(piece.id, hands).then((saved) => {
      if (this.coach !== coach || session.active) return;
      if (saved) this.coach = new CopyMeCoach({ sections, silent }, saved);
      // Started on a section from the piece page: go there, unless Copy me is already in it.
      const place = wanted !== undefined ? this.coachIndex(wanted) : -1;
      const sec = place >= 0 ? sections[place] : undefined;
      const at = this.coach!.chunk;
      if (sec && wanted !== undefined && this.copyWhole(place, wanted)) void this.library.saveCopyState(piece.id, hands, this.coach!.state);
      else if (sec && (this.coach!.finished || at.to < sec.from || at.from > sec.to)) {
        this.coach!.goToSection(place);
        void this.library.saveCopyState(piece.id, hands, this.coach!.state);
      }
      this.showCopy();
    });
  }

  /**
   * In Listen, note the sections heard all the way through (a loop going round, or the music reaching
   * the end), so Carry on moves on from listening.
   */
  private noteListening(player: PracticePlayer, score: Score) {
    const piece = this.piece;
    if (!piece) return;
    const barAt = (beat: number) => Math.max(0, score.measures.findIndex((m) => m.start + m.duration > beat + 1e-6));
    let from: number | null = null;
    const heard = async (a: number, b: number) => {
      const whole = this.sections.filter((sec) => sec.from >= a && sec.to <= b).map((sec) => sec.index);
      // A piece without sections counts as one, heard once it has been played from the start to the end.
      if (!this.sections.length && a === 0) whole.push(0);
      if (!whole.length) return;
      await this.library.markListened(piece.id, whole);
      // Carry on's Listen, heard to the end: that step is done, so offer the next. After the Preview's
      // listen (the whole piece), the info card first: how it's built, what to watch out for.
      if (this.step?.activity === 'listen' && this.mode === 'listen' && b === score.measures.length - 1) {
        void this.offerNext('Well listened!', 'Now you know where you’re heading.');
        if (!this.step.bars && a === 0) {
          const plan = await this.library.plan(piece.id);
          openCard(cardFor(score, this.sections), plan.style, () => void this.library.savePlan(piece.id, { cardSeen: true }));
        }
      }
    };
    // The piece's parts, lit as they're heard, when listening to the whole piece.
    const whole = !player.loop;
    showFormStrip(whole && this.sections.length > 1 ? cardFor(score, this.sections) : null);
    this.unhook.push(() => showFormStrip(null));
    this.unhook.push(
      player.on('note', () => {
        if (whole) lightFormStrip(barAt(player.position));
      }),
      player.on('statechange', (state) => {
        if ((state === 'playing' || state === 'counting-in') && from === null) from = barAt(player.position);
        if (state === 'ended' && from !== null) void heard(from, score.measures.length - 1);
        if (state !== 'playing' && state !== 'counting-in') from = null;
      }),
      player.on('loop', (l) => {
        const [a, b] = this.loopBars(l);
        if (from !== null && from <= a) void heard(a, b);
      }),
    );
  }

  /** Copy me from the start of a section, as when a section or a bar in it is tapped. */
  /** Where a section (by index) sits among Copy me's sections, which leave out repeats; -1 if nowhere. */
  private coachIndex(index: number): number {
    const section = this.sections[index];
    const own = section?.repeatOf ?? index;
    const learnable = learnableSections(this.sections);
    return learnable.length ? learnable.findIndex((s) => s.index === own) : index === 0 ? 0 : -1;
  }

  private copySection(index: number) {
    if (!this.copy || !this.coach || index < 0) return;
    const place = this.coachIndex(index);
    if (place < 0) return;
    this.copy.stop();
    // A section already learnt is practised whole; one still to learn starts two bars at a time.
    const whole = this.copyWhole(place, index);
    const chunk = whole ?? this.coach.goToSection(place);
    void this.library.saveCopyState(this.piece!.id, this.settings!.youPlay, this.coach.state);
    this.showCopy();
    const section = learnableSections(this.sections)[chunk.section];
    this.say(section ? `${sectionName(section)}, ${whole ? 'the whole section' : 'from the start'}. Press Play.` : 'Press Play.', '');
  }

  /**
   * Copy me's chunk `place`, if it's already learnt: the piece's section `index` (all its bars, not just the ones
   * that differ from an earlier one) practised as one chunk, copied whole.
   */
  private copyWhole(place: number, index: number) {
    const coach = this.coach;
    const learnt = this.copySections[place];
    const sec = this.sections[index];
    if (!coach || !learnt || !sec || !coach.isLearnt(learnt.from, learnt.to)) return null;
    return coach.practise(sec.from, sec.to);
  }

  /** Where Copy me has got to: the bars, good loops so far, bars learnt and speed. */
  private showCopy() {
    const coach = this.coach;
    const score = this.score;
    if (!coach || !score) return;
    const chunk = coach.chunk;
    const n = (i: number) => score.measures[i]?.number ?? String(i + 1);
    const { learnt, total } = coach.progress;
    const where = coach.finished ? 'All learnt' : chunk.from === chunk.to ? `Bar ${n(chunk.from)}` : `Bars ${n(chunk.from)}–${n(chunk.to)}`;
    const { good, needed } = coach.tries;
    const dots = coach.finished ? '' : ` <i class="tries" aria-label="${good} of ${needed} good loops">${'●'.repeat(good)}${'○'.repeat(Math.max(0, needed - good))}</i>`;
    $('copyInfo').innerHTML = `<b>${esc(where)}${coach.practising ? ' (in one go)' : chunk.kind === 'section' && !coach.finished ? ' (whole section)' : ''}${dots}</b><span>${learnt} of ${total} bars learnt · ${Math.round(coach.speed * 100)}% speed</span>`;
    $('copySkip').hidden = coach.finished;
    this.showSpeedLoop();
  }

  /** What success is in this mode, for this go: said on the start card and kept on screen. */
  private goal(): string {
    const mode = this.mode;
    if (this.showMe) return 'Keep going as far as you can, then tap “That’s as far as I’ve got”.';
    if (mode === 'copy') return this.coach?.finished ? '' : goalLine('copy', { copyNeeded: this.coach?.tries.needed ?? 2 });
    // The trail's own pass rule for this step, while on it.
    const step = this.step;
    const onStep = step?.goal && (step.activity === mode || (mode === 'along' && (step.activity === 'wait' || step.activity === 'through' || step.activity === 'perform' || (step.activity === 'rhythm' && !!this.tapping)))) && this.onStepBars(step);
    if (onStep) return step.goal!;
    if (mode === 'wait' || mode === 'along') return goalLine(this.feel(), { target: this.player?.loop ? this.stepTarget(mode) : null });
    return '';
  }

  /** Whether the music is still on the step's bars (its loop, or the whole piece). */
  private onStepBars(step: Step): boolean {
    const loop = this.player?.loop;
    if (!step.bars) return !loop;
    if (!loop) return false;
    const [from, to] = this.loopBars(loop);
    return from === step.bars[0] && to === step.bars[1];
  }

  private showGoal() {
    const goal = this.listening.judging ? this.goal() : '';
    $('goalLine').textContent = goal;
    $('goalLine').hidden = !goal;
  }

  /** What the app says when this mode starts: who does what. */
  private modeLine(): string {
    return modeLine(this.feel(), this.pupilName);
  }

  /**
   * How the exercise feels, for what is said and shown: Play in time at the pupil's own pace is 'wait' (the music
   * waits for each note, as Learn the notes did), otherwise the mode itself.
   */
  private feel(): PracticeMode {
    const own = this.mode === 'along' && !!this.settings?.ownPace && !this.tapping && !this.showMe && !this.performing;
    return own ? 'wait' : this.mode;
  }

  /** The "At my own pace" switch, beside the speed in Play in time. */
  private showOwnPace() {
    const on = !!this.settings?.ownPace;
    const b = $('ownPace');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'The music waits for each of your notes. Tap to play in time.' : 'Tap for the music to wait for each of your notes';
  }

  private toggleOwnPace() {
    const s = this.settings;
    if (!s) return;
    s.ownPace = !s.ownPace;
    this.save({ ownPace: s.ownPace });
    this.showOwnPace();
    this.showGoal();
    if (!this.player?.isPlaying) this.say(this.modeLine(), '');
    this.summarise();
  }

  /** The "who does what" line gives way to the first prompt. */
  private endIntro() {
    if (!this.intro) return;
    this.intro = false;
    this.showTransport();
    if (this.wait) this.prompt();
    else if ($('feedback').textContent === this.modeLine()) this.say('', '');
  }

  /** The mode button shows the mode in use. */
  private showMode() {
    const info = MODES[this.mode];
    $('modeIcon').textContent = info.icon;
    $('modeName').textContent = info.name;
    $('modeButton').setAttribute('aria-label', `Mode: ${info.name}. Change mode`);
  }

  /** The modes, as cards: each with its line. With listening off, only Listen can be chosen. */
  openModes(): void {
    this.pause();
    const judging = this.listening.judging;
    $('modeList').innerHTML = MODE_ORDER.map((mode) => {
      const info = MODES[mode];
      const off = info.marked && !judging;
      return `<li><button type="button" class="modeCard" data-mode="${mode}" aria-pressed="${mode === this.mode}"${off ? ' disabled' : ''}>
        <span class="modeIcon" aria-hidden="true">${info.icon}</span>
        <span class="modeText"><b>${esc(info.name)}</b> <small class="muted">${info.was ? `(was ${esc(info.was)})` : '(new)'}</small>
        <span class="modeSays">“${esc(modeLine(mode, this.pupilName))}”</span>
        <span class="muted">${esc(info.about)}</span></span>
      </button></li>`;
    }).join('');
    $('modesOff').hidden = judging;
    $('modesOffText').textContent = LISTENING_OFF_LINE;
    $('modePick').hidden = false;
    $('modeIntro').hidden = true;
    const dialog = $<HTMLDialogElement>('modes');
    if (!dialog.open) dialog.showModal();
  }

  /** A mode was picked: switch to it, then say who does what, with one tap to begin. */
  private pickMode(mode: PracticeMode) {
    this.setPractice(mode);
    this.showIntro('');
  }

  /** The "who does what" card, with what this go is (bars, hands, speed) when the piece page chose it. */
  private showIntro(detail: string) {
    $('introDetailText').textContent = detail;
    $('introDetail').hidden = !detail;
    $('introWhy').hidden = true;
    $('introIcon').textContent = MODES[this.mode].icon;
    $('introName').textContent = MODES[this.mode].name;
    $('introLine').textContent = this.modeLine();
    const goal = this.goal();
    $('introGoal').textContent = goal;
    $('introGoal').hidden = !goal;
    $('introNoName').hidden = !!this.pupilName;
    $('modePick').hidden = true;
    $('modeIntro').hidden = false;
    $<HTMLButtonElement>('introStart').focus();
  }

  /**
   * The score a loop round must reach to stop going round. On the step Carry on chose (same activity, same
   * bars), its pass mark, so the pupil moves on once it's mastered; otherwise only a perfect round.
   */
  private stepTarget(mode: 'wait' | 'along'): number {
    const step = this.step;
    const loop = this.player?.loop;
    const activity = step?.activity === 'rhythm' && this.tapping ? 'along' : step?.activity === 'wait' && this.mode === 'along' ? 'along' : step?.activity;
    if (!step?.bars || activity !== mode || !loop) return 100;
    const [from, to] = this.loopBars(loop);
    return from === step.bars[0] && to === step.bars[1] ? GOOD : 100;
  }

  /** Play in time speeds a loop up as it goes round: as chosen in Settings, or in Casual. Never on a run for the record. */
  private loopSpeedsUp(): boolean {
    if (this.showMe || this.performing || this.tapping) return false;
    const chosen = this.prefs.loopSpeedUp;
    return chosen === 'on' || (chosen === 'style' && this.style === 'casual');
  }

  /** A loop round's score, big over the music for a moment, so it isn't missed. */
  private showRound(round: number, report: Report, done: boolean) {
    const score = report.overall;
    const allPerfect = report.notes > 0 && report.perfect === report.notes;
    this.showBadge(
      done && score < 100 ? 'Mastered!' : scoreWord(score, allPerfect),
      [`Round ${round}`, allPerfect ? '' : perfectLine(report), this.prefs.showScores ? `${score}%` : ''].filter(Boolean).join(' · '),
      done || score >= GOOD ? 'good' : score >= 70 ? 'meh' : 'bad',
      done ? 4000 : 2500,
    );
  }

  /** A big word over the music for a moment, with a line under it. */
  private showBadge(big: string, small: string, tone: 'good' | 'meh' | 'bad', ms = 2500) {
    const box = $('roundScore');
    window.clearTimeout(this.roundTimer);
    $('roundNum').textContent = big;
    $('roundWhat').textContent = small;
    $('roundWhat').hidden = !small;
    box.dataset.tone = tone;
    box.hidden = false;
    this.roundTimer = window.setTimeout(() => (box.hidden = true), ms);
  }

  /** " (92%)" for grown-ups who turned percentages on; nothing for pupils. */
  private pct(score: number): string {
    return percentNote(score, this.prefs.showScores);
  }

  private say(text: string, tone: '' | 'good' | 'bad' | 'meh') {
    const el = $('feedback');
    el.textContent = text;
    el.dataset.tone = tone;
  }

  private loopBars(loop: { start: number; end: number }): [number, number] {
    const ms = this.score!.measures;
    const from = ms.findIndex((m) => m.start + m.duration > loop.start + 1e-6);
    let to = from;
    while (to + 1 < ms.length && ms[to + 1]!.start < loop.end - 1e-6) to++;
    return [Math.max(0, from), to];
  }

  /**
   * Hands whose falling notes are drawn faint. In Listen, nothing, or with Join in the pupil's part, which the
   * app leaves out; when the pupil is marked, the hands that are not theirs (their own notes stay bright).
   */
  private fadedHands(): Hand[] {
    const s = this.settings;
    if (!s) return [];
    const learner = handsFor(s.youPlay);
    // In Listen, the hands not heard; otherwise the hands that aren't the pupil's.
    if (this.mode === 'listen') return (['right', 'left'] as const).filter((h) => !handsFor(s.hear ?? 'both').includes(h));
    return (['right', 'left'] as const).filter((h) => !learner.includes(h));
  }

  /**
   * Hands whose notes swell as the app plays them. Not the pupil's own part: those notes react when the pupil
   * plays them (gold, green, grey). In Listen, the hands heard; in Copy me, every hand while PianOMG plays.
   */
  private soundingHands(): Hand[] {
    const s = this.settings;
    if (!s || !this.player?.isPlaying) return [];
    if (this.mode === 'listen') return handsFor(s.hear ?? 'both');
    if (this.copy && !this.copy.trying) return ['right', 'left'];
    return (['right', 'left'] as const).filter((h) => !handsFor(s.youPlay).includes(h));
  }

  /** Who the music and falling notes follow: the player, or Wait mode. */
  private follow() {
    for (const stop of this.stopFollowing) stop();
    this.stopFollowing = [];
    const wait = this.wait;
    const player = this.player;
    // The place marker follows what is heard: the device's audio takes a moment to reach the speaker (a tenth of a
    // second or more on some tablets), so the marker is held back by that much, or it runs ahead of the music.
    const lag = () => {
      if (!player?.isPlaying) return 0;
      return audio.soundDelay / (60 / Math.max(1, player.tempo.currentBpm));
    };
    const where = () => this.musicPosition() - lag();
    const target = wait
      ? { get position() { return where(); }, get settings() { return wait.settings; } }
      : player
        ? new Proxy(player, {
            get(t, key) {
              if (key === 'position') return t.position - lag();
              const value = Reflect.get(t, key, t) as unknown;
              return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(t) : value;
            },
          })
        : null;
    if (!target) return;
    if (this.roll) this.stopFollowing.push(this.roll.follow(target, () => ({ pressed: this.listening.pressed, wrong: this.wrongKeys(), mutedHands: this.fadedHands(), sounding: this.soundingHands() })));
    if (this.sheet) this.stopFollowing.push(this.sheet.follow(target, () => ({ sounding: this.soundingHands() })));
  }

  // ---- Show me what you can do ------------------------------------------------------

  /** Set by Play in time: how to end a Show me run with what it heard. */
  private showMeEnd: ((atEnd: boolean) => void) | null = null;

  /** Show me: the whole piece at 80%, the click on, nothing marked or said; a button to stop when they've gone as far as they can. */
  private startShowMe(words: string) {
    const player = this.player;
    const end = this.showMeEnd;
    if (!player || !end) return;
    this.showMe = { metronome: player.metronomeOn, end };
    // The music waits for the pupil, so no click to keep up with.
    player.setMetronome(false);
    document.body.dataset.showme = 'true';
    this.say('', '');
    this.showIntro(words);
    $('introGoal').textContent = this.goal();
    $('introGoal').hidden = false;
    if (this.step) this.showWhy(this.step);
    $('introIcon').textContent = '🎹';
    $('introName').textContent = 'Show me what you can do';
    $('introLine').textContent = 'Play the whole piece, both hands, as well as you can, keeping to the beat if you can. The music waits for you. I won’t say anything while you play – I’ll just listen, and tell you how it went at the end. Keep going, and don’t worry about slips.';
    this.showGoal();
    const dialog = $<HTMLDialogElement>('modes');
    if (!dialog.open) dialog.showModal();
  }

  private quietCount = 0;

  /** In Show me and Perform: show that notes are being heard, without saying whether they were right. */
  private heardQuietly(count: number) {
    this.quietCount = count;
    $('quietHeard').textContent = count ? `👂 Listening: ${count} note${count === 1 ? '' : 's'} heard` : '👂 Listening…';
  }

  /** Perform is running: nothing marked or said while playing; the run is recorded as a Perform. */
  private performing = false;

  /** Perform: the whole piece at full speed, no marks or words while playing, then the report. */
  private startPerform(words: string) {
    this.performing = true;
    document.body.dataset.perform = 'true';
    this.say('', '');
    this.showIntro(words);
    if (this.step) this.showWhy(this.step);
    $('introIcon').textContent = '🎭';
    $('introName').textContent = 'Perform';
    $('introLine').textContent = 'The whole piece, as if for an audience: no help, no stopping. Keep going whatever happens.';
    $('introGoal').textContent = 'To pass: “Great!” or better.';
    $('introGoal').hidden = false;
    const dialog = $<HTMLDialogElement>('modes');
    if (!dialog.open) dialog.showModal();
  }

  private leavePerform() {
    if (!this.performing) return;
    this.performing = false;
    delete document.body.dataset.perform;
  }

  /** Show me is over, or left for something else: the click as it was, and the stop button gone. */
  private leaveShowMe() {
    if (!this.showMe) return;
    this.player?.setMetronome(this.showMe.metronome);
    this.showMe = null;
    delete document.body.dataset.showme;
    this.showGoal();
  }

  /** Show me ended: keep each section's score, and say where each one starts. */
  private finishShowMe(bars: Report['bars'], reachedTo: number, waited?: { pace: Map<number, BarPace>; right: number; wrong: number; marks: Array<[number, number, 'perfect' | 'hit']> }) {
    const piece = this.piece;
    const score = this.score;
    const player = this.player;
    if (!piece || !score || !player) return;
    this.leaveShowMe();
    // Nothing heard at all (the piano not connected, say): don't treat that as "can't play any of it".
    if (this.quietCount === 0) {
      this.lastReport = null;
      $('overall').textContent = 'I didn’t hear anything';
      $('overall').dataset.tone = 'meh';
      $('summary').textContent = 'No notes reached me, so I haven’t changed anything. Check the piano is connected (Settings), then try Show me again.';
      $('sectionStars').innerHTML = '';
      $('bars').innerHTML = '';
      $('starHint').textContent = '';
      $('tryLoop').hidden = true;
      const sheet = $<HTMLDialogElement>('reportSheet');
      if (!sheet.open) sheet.showModal();
      void this.offerNext();
      return;
    }
    const pace = waited ? [...waited.pace.entries()].map(([bar, p]) => `${bar}:${(p.seconds / p.expected).toFixed(2)}`).join(' ') : '';
    this.recordResult({ overall: bars.length ? Math.round(bars.reduce((s, b) => s + b.score, 0) / bars.length) : 0, bars }, `reached bar index ${reachedTo}${pace ? `; time taken over time due, by bar index: ${pace}` : ''}`);
    this.endRecording();
    const sections = this.sections.length ? this.sections : [wholePiece(score)];
    const result: ShowMeResult = { at: Date.now(), speed: player.speed, sections: showMeScores(bars, sections, reachedTo, waited?.pace) };
    void (async () => {
      await this.library.savePlan(piece.id, { showMe: result });
      if (piece !== this.piece) return;
      this.lastReport = null;
      // How it went, now that it's over: a word for the whole run, what was heard, then each part's score and plan.
      const heard = waited ? [] : (this.runResults ?? []).filter((r) => r.measureIndex <= reachedTo);
      const expected = heard.filter((r) => r.grade !== 'wrong');
      const right = expected.filter((r) => r.grade !== 'missed').length;
      const onTime = expected.filter((r) => r.grade === 'perfect' || r.grade === 'good').length;
      const all = reachedTo >= score.measures.length - 1;
      const playedWords = all ? 'all the way through' : reachedTo < 0 ? 'part of the first bar' : `up to bar ${score.measures[reachedTo]?.number ?? reachedTo + 1}`;
      // Waiting for the pupil: right first time out of every key pressed, and how near the beat they kept.
      const share = waited ? (waited.right + waited.wrong ? waited.right / (waited.right + waited.wrong) : 0) : expected.length ? right / expected.length : 0;
      const inTime = right ? onTime / right : 0;
      const paced = waited ? [...waited.pace.values()].reduce((t, p) => ({ seconds: t.seconds + p.seconds, expected: t.expected + p.expected }), { seconds: 0, expected: 0 }) : null;
      const ratio = paced && paced.expected ? paced.seconds / paced.expected : 1;
      // Right notes with long pauses are nearly there, however many were right.
      const notesScore = bars.length ? Math.round(bars.reduce((s, b) => s + b.score, 0) / bars.length) : 0;
      const overall = ratio > STEADY_ENOUGH ? Math.min(notesScore, SECURED - 1) : notesScore;
      $('overall').textContent = scoreWord(overall);
      $('overall').dataset.tone = scoreTone(overall);
      const notesWords = share >= 0.95 ? 'almost every note right' : share >= 0.8 ? `about ${Math.round(share * 10)} notes in every 10 right` : share >= 0.5 ? 'more than half the notes right' : 'some of the notes right';
      const timeWords = paced
        ? ratio <= 1.2
          ? ', keeping nicely to the beat'
          : ratio <= STEADY_ENOUGH
            ? ', mostly keeping to the beat'
            : ', with some pauses to find the notes'
        : inTime >= 0.85
          ? ', and nicely in time'
          : inTime >= 0.6
            ? ', mostly in time'
            : ', though the timing wandered';
      $('summary').textContent = `You played ${playedWords}: I heard ${this.quietCount} notes, ${reachedTo < 0 ? 'not enough to tell yet' : `${notesWords}${share >= 0.5 ? timeWords : ''}`}. The music now shows what I heard. Here’s how each part went, and where we’ll start:`;
      $('sectionStars').innerHTML = result.sections
        .map((r) => {
          const section = sections[r.index];
          if (!section) return '';
          const verdict = r.score === null ? 'Not reached yet' : scoreWord(r.score);
          const plan =
            r.score === null ? 'we’ll learn it step by step' : r.paused && r.score >= TOGETHER ? 'right notes, with some pauses: next, playing it in time' : LEVEL_WORDS[startLevel(r.score)].replace(/^[^:]*:\s*/, '');
          return `<li><b>${sectionName(section)}</b> <span class="muted">${barsText(section)}</span> <b class="verdict" data-tone="${r.score === null ? '' : scoreTone(r.score)}">${esc(verdict)}</b><span class="levelWords">${esc(plan[0]!.toUpperCase() + plan.slice(1))}</span></li>`;
        })
        .join('');
      // Show on the music what was heard, now that it's over.
      for (const r of heard) this.markOnSheet(r);
      for (const [beat, midi, mark] of waited?.marks ?? []) this.sheet?.markNote(beat, midi, mark);
      $('bars').innerHTML = '';
      $('starHint').textContent = '';
      $('tryLoop').hidden = true;
      $('reportNext').innerHTML = 'Next step ›<small class="midC">tap here or press middle C</small>';
      $('reportOffer').hidden = true;
      const sheet = $<HTMLDialogElement>('reportSheet');
      if (!sheet.open) sheet.showModal();
      void this.offerNext();
    })();
  }

  /** The backing as the pupil had it, while a step plays with the band. */
  private bandWas: Backing | null = null;

  private restoreBand() {
    if (this.bandWas === null || !this.settings) return;
    const was = this.bandWas;
    this.bandWas = null;
    this.settings.backing = was;
    this.setBacking(was, false);
  }

  // ---- Changing the exercise ---------------------------------------------------------

  /** After Change: the next change of bars, hands or speed lights up Play. */
  private changing = false;

  /** Pulse a control amber, as "look here". */
  private lookHere(...els: Array<Element | null>) {
    for (const el of els) {
      if (!el) continue;
      el.classList.remove('lookHere');
      void (el as HTMLElement).offsetWidth;
      el.classList.add('lookHere');
      el.addEventListener('animationend', () => el.classList.remove('lookHere'), { once: true });
    }
  }

  /** Show where this mode's exercise is set: the hands, and the speed and loop, or in Copy me where to copy. */
  private pointAtSettings() {
    const copy = this.mode === 'copy';
    this.lookHere(...document.querySelectorAll('.handsStrip .handTick'), ...(copy ? [$('copyInfo')] : [document.querySelector('.handsStrip .speeds'), $('loopToggle')]));
    this.say(copy ? 'Choose your hand, or tap the bars to pick where to copy. Then press Play.' : 'Change the hands, speed or loop, then press Play.', '');
    this.changing = true;
  }

  /** Something about the exercise changed: if the pupil came here to change it, Play is next. */
  private changed() {
    if (!this.changing) return;
    this.changing = false;
    this.lookHere($('playButton'));
  }

  /** Copy me: pick a section to copy. */
  private openCopyBars() {
    const coach = this.coach;
    if (!coach) return;
    const learnable = learnableSections(this.sections);
    const at = coach.chunk;
    $('copySpeeds').innerHTML = COPY_SPEEDS.map((s) => `<button type="button" data-speed="${s}" aria-pressed="${Math.abs(coach.speed - s) < 0.001}">${Math.round(s * 100)}%</button>`).join('');
    $('copyBarsList').innerHTML = learnable
      .map((sec) => `<li><button type="button" data-section="${sec.index}" aria-current="${at.from >= sec.from && at.from <= sec.to}"><b>${sectionName(sec)}</b> <span class="muted">${barsText(sec)}</span></button></li>`)
      .join('');
    for (const b of $('copyBarsList').querySelectorAll<HTMLButtonElement>('button')) {
      b.addEventListener('click', () => {
        $<HTMLDialogElement>('copyBarsSheet').close();
        this.copySection(Number(b.dataset.section));
        this.changed();
      });
    }
    $<HTMLDialogElement>('copyBarsSheet').showModal();
  }

  /** Copy me's speed, chosen by the pupil: it goes on rising from there as each bit is passed. */
  private setCopySpeed(speed: number) {
    const coach = this.coach;
    if (!coach || !this.copy) return;
    this.copy.stop();
    coach.setSpeed(speed);
    void this.library.saveCopyState(this.piece!.id, this.settings!.youPlay, coach.state);
    this.showCopy();
    this.changed();
  }

  // ---- Tap the rhythm ------------------------------------------------------------

  /** Set by Carry on's rhythm step, for the Play in time set up next. */
  private tapWanted = false;
  /** Tapping the rhythm: the click as it was before. */
  private tapping: { metronome: boolean } | null = null;

  private leaveTapping() {
    if (!this.tapping) return;
    this.player?.setMetronome(this.tapping.metronome);
    this.tapping = null;
  }

  /** A round of tapping ended: keep the best score for the phrase (it isn't a run of the notes), and say how it went. */
  private finishTapping(report: Report, show: boolean) {
    const piece = this.piece;
    const s = this.settings;
    const bars = this.step?.activity === 'rhythm' ? this.step.bars : null;
    this.recordResult(report, 'tap the rhythm');
    if (show) this.endRecording();
    if (!piece || !s || !bars) return;
    const key = rhythmKey(s.youPlay, bars[0], bars[1]);
    void (async () => {
      const plan = await this.library.plan(piece.id);
      const best = Math.max(plan.rhythm?.[key] ?? 0, report.overall);
      await this.library.savePlan(piece.id, { rhythm: { ...plan.rhythm, [key]: best } });
      if (!show || piece !== this.piece) return;
      const line = report.overall >= GOOD ? 'You’ve got the rhythm. Next, the notes.' : 'Listen to the click, and tap only where a note starts. Have another go.';
      void this.offerNext(`${scoreWord(report.overall)}${this.pct(report.overall)}`, line);
    })();
  }

  // ---- recordings ------------------------------------------------------------------

  /** The run being recorded (what was due, what was played and when), from its first note. */
  private recorder: RunRecorder | null = null;
  private recorded: RunLog['result'];

  private recordNote(note: HeardNote) {
    const player = this.player;
    const score = this.score;
    const piece = this.piece;
    const s = this.settings;
    if (!player || !score || !piece || !s) return;
    if (!this.recorder) {
      const loop = player.loop;
      const mode = this.listening.mode;
      this.recorded = undefined;
      this.recorder = new RunRecorder(
        score,
        {
          pieceId: piece.id,
          title: piece.title,
          activity: this.showMe ? 'showme' : this.performing ? 'perform' : s.practice,
          ...(this.step ? { step: this.step.activity } : {}),
          ...(this.library.pupil ? { pupil: this.library.pupil } : {}),
          speed: player.speed,
          hands: s.youPlay,
          source: mode === 'piano' ? 'midi' : mode,
          bars: loop ? this.loopBars(loop) : null,
        },
        handsFor(s.youPlay),
      );
    }
    this.recorder.heard(note, player.isPlaying ? player.position : null);
  }

  private recordResult(report: Pick<Report, 'overall' | 'bars'>, note?: string) {
    this.recorded = { overall: Math.round(report.overall), bars: report.bars.map((b) => [b.measureIndex, Math.round(b.score)]), ...(note ? { note } : {}) };
  }

  /** The run is over (or left): keep its recording, if anything was played. */
  private endRecording() {
    const recorder = this.recorder;
    if (!recorder) return;
    this.recorder = null;
    void keepRun(this.library.store, recorder, this.recorded).catch(() => undefined);
    this.recorded = undefined;
  }

  // ---- results ---------------------------------------------------------------------

  /** A run ended (or a loop came round): keep it, and show the report with each section's stars. */
  /** The latest Play in time run's note-by-note results, for saying why it went wrong. */
  private runResults: readonly NoteResult[] | null = null;

  /** What the diagnosis found in a Play in time run, section by section, for the trail's drop-backs. */
  private problemsOf(report: Report, speed: number): Array<{ kind: ProblemKind; bars: [number, number] }> {
    return this.diagnoses(report, speed).flatMap((d) => d.problems.map((p) => ({ kind: p.kind, bars: p.bars, ...(p.hand ? { hand: p.hand } : {}) })));
  }

  /** Each played section's diagnosis from the latest Play in time run. */
  private diagnoses(report: Report, speed: number): SectionDiagnosis[] {
    const score = this.score;
    const results = this.runResults;
    if (!score || !results || !report.bars.length) return [];
    const played = report.bars.map((b) => b.measureIndex);
    const sections = this.sections.length
      ? this.sections.filter((s) => played.some((b) => b >= s.from && b <= s.to))
      : [{ index: 0, label: '1', from: Math.min(...played), to: Math.max(...played), firstNumber: '', lastNumber: '' }];
    const youPlay = this.settings?.youPlay ?? 'right';
    const hands: Hand[] = youPlay === 'both' ? ['right', 'left'] : [youPlay];
    const mode = this.listening.mode;
    const source = mode === 'piano' ? 'midi' : mode === 'mic' ? 'mic' : 'keys';
    return sections.map((section) => diagnoseSection(score, section, [{ results, speed, hands, source }]));
  }

  /** Why the run went wrong, in a sentence, for the section that went worst; empty when nothing stands out. */
  private whyWords(report: Report, run: { mode: 'wait' | 'along'; speed: number }): string {
    if (run.mode !== 'along' || report.overall >= 90) return '';
    const worst = this.diagnoses(report, run.speed)
      .filter((d) => d.problems.length)
      .sort((a, b) => a.score - b.score)[0];
    const problem = worst?.problems[0];
    return problem ? `${problem.found}: ${problem.todo}.` : '';
  }

  private finishRun(report: Report, mode: 'wait' | 'along', show = true) {
    if (!report.bars.length || !this.piece || !this.settings || !this.player) return;
    if (this.tapping) return this.finishTapping(report, show);
    const loop = this.player.loop;
    const piece = this.piece;
    // A run at the pupil's own pace is kept as a notes run (as Learn the notes was): up to two stars, and the trail
    // counts it for the notes, not for playing in time.
    if (mode === 'along' && this.feel() === 'wait') mode = 'wait';
    const run = {
      mode,
      hands: this.settings.youPlay,
      listening: this.listening.mode,
      speed: this.player.speed,
      loopBars: loop ? this.loopBars(loop) : null,
      ...(mode === 'along' && this.performing && !loop ? { perform: true } : {}),
      ...(mode === 'along' ? { problems: this.problemsOf(report, this.player.speed) } : {}),
    };
    this.recordResult(report);
    if (show) this.endRecording();
    void (async () => {
      const before = sectionProgress(await this.library.sessions(piece.id), this.sections, run.hands);
      await this.library.record(piece.id, report, run);
      if (piece !== this.piece) return;
      if (show) {
        this.nextOffer = null;
        $('reportNext').innerHTML = 'Next step ›<small class="midC">tap here or press middle C</small>';
        $('reportOffer').hidden = true;
        this.showReport(report, run, before);
        void this.offerNext();
      }
      void this.showHistory();
    })();
  }

  private showReport(report: Report, run: Parameters<typeof starLimit>[0] & { loopBars: [number, number] | null }, before: ReturnType<typeof sectionProgress>) {
    this.lastReport = report;
    const sheet = $<HTMLDialogElement>('reportSheet');
    if (!sheet.open) sheet.showModal();
    const allPerfect = report.notes > 0 && report.perfect === report.notes;
    $('overall').textContent = this.prefs.showScores ? `${report.overall}%` : scoreWord(report.overall, allPerfect);
    $('overall').dataset.tone = scoreTone(report.overall);
    // The heading already says how it went in a word, so the summary drops its own opening word ("Brilliant!").
    const summary = this.prefs.showScores ? report.summary : report.summary.replace(/^[^.!]*[.!]\s*/, '');
    $('summary').textContent = [summary, perfectLine(report)].filter(Boolean).join(' ');
    const why = this.whyWords(report, run);
    $('reportWhy').textContent = why;
    $('reportWhy').hidden = !why;
    const scored = runSections({ ...run, bars: report.bars }, this.sections);
    $('sectionStars').innerHTML = scored
      .map((r) => {
        const better = r.stars > (before[r.section.index]?.best ?? 0);
        // Tap a section to practise it on its own, in Play in time, at this run's speed (as in Yousician).
        return `<li><button type="button" class="ppPart" data-from="${r.section.from}" data-to="${r.section.to}" data-section="${r.section.index}" data-speed="${run.speed}" aria-label="Practise ${sectionName(r.section)} in Play in time"><b>${sectionName(r.section)}</b> <span class="muted">${barsText(r.section)}</span>${better ? '<em class="newBest">New best</em>' : ''}${starsHtml(r.stars)}</button></li>`;
      })
      .join('');
    // Bars that need work, when the run didn't cover a whole section (a short loop).
    const weak = scored.length ? [] : report.bars.filter((b) => b.score < 90);
    $('bars').innerHTML = weak.map((b) => `<li class="${b.score >= 60 ? 'meh' : 'bad'}"><b>Bar ${esc(b.measureNumber)}</b><span>${this.prefs.showScores ? `${b.score}%` : scoreWord(b.score)}</span></li>`).join('');
    const capped = starLimit(run) < 3 && scored.some((r) => r.score >= 95);
    $('starHint').textContent = capped ? 'For the third star, play it in Play in time at 100% speed.' : '';
    $('tryLoop').hidden = !report.suggestedLoop;
  }

  private hideReport() {
    const sheet = $<HTMLDialogElement>('reportSheet');
    if (sheet.open) sheet.close();
  }

  private async showHistory() {
    const piece = this.piece;
    if (!piece || !this.settings) return;
    const sessions = await this.library.sessions(piece.id);
    if (piece !== this.piece) return;
    const hands = this.settings.youPlay;
    const progress = sectionProgress(sessions, this.sections, hands);
    const next = sessions.some((s) => s.hands === hands) ? nextSection(progress) : undefined;
    const earned = progress.reduce((n, p) => n + p.best, 0);
    $('starTotal').textContent = progress.length ? `${HANDS_NAMES[hands]} · ${earned} of ${progress.length * 3} stars` : '';
    $('starsNow').textContent = progress.length ? `${earned}/${progress.length * 3}` : '';
    $('openProgress').setAttribute('aria-label', progress.length ? `Your progress: ${earned} of ${progress.length * 3} stars` : 'Your progress');
    $('sectionList').innerHTML = progress
      .map(
        (p) => `<li><button type="button" class="section${p === next ? ' next' : ''}" data-section="${p.section.index}" aria-label="${sectionName(p.section)}, ${barsText(p.section)}, ${p.best} of 3 stars. Loop it.">
          <b>${sectionName(p.section)}</b><span class="muted">${barsText(p.section)}</span>${starsHtml(p.best)}<span class="last muted">${p.last === undefined ? 'not played' : this.prefs.showScores ? `last ${p.last}%` : ''}</span>${p === next ? '<em>Next</em>' : ''}
        </button></li>`,
      )
      .join('');
    const box = $('history');
    if (!sessions.length) {
      box.innerHTML = `<p class="muted">No runs yet. Play in time to earn up to three stars in each section.</p>`;
      return;
    }
    const recent = sessions.slice(-3).reverse();
    const mode = { wait: MODES.wait.name, along: MODES.along.name };
    const handsName = { right: 'right hand', left: 'left hand', both: 'both hands' };
    const bars = barProgress(sessions);
    const arrow = { up: '↑', down: '↓', same: '' };
    box.innerHTML = `
      <h4>Last runs</h4>
      <ol class="runs">${recent
        .map((s) => `<li><span class="score ${s.overall >= 90 ? 'ok' : s.overall >= 60 ? 'meh' : 'bad'}">${this.prefs.showScores ? `${s.overall}%` : scoreWord(s.overall)}</span>
          <span>${mode[s.mode]}, ${handsName[s.hands]}, ${Math.round(s.speed * 100)}% speed${s.loopBars ? `, bars ${s.loopBars[0] + 1}–${s.loopBars[1] + 1}` : ''}</span>
          <span class="muted">${esc(timeAgo(s.at))}</span></li>`)
        .join('')}</ol>
      <details class="eachBar"><summary>Each bar, over the last ${Math.min(5, sessions.length)} run${sessions.length === 1 ? '' : 's'}</summary>
      <ul class="barGrid">${bars
        .map((b) => `<li class="${b.average >= 90 ? 'ok' : b.average >= 60 ? 'meh' : 'bad'}" title="Bar ${esc(b.measureNumber)}${this.prefs.showScores ? `: ${b.average}% average` : ''} over ${b.runs} run${b.runs === 1 ? '' : 's'}"><b>${esc(b.measureNumber)}</b><span>${this.prefs.showScores ? `${b.average}%` : ''}${arrow[b.trend]}</span></li>`)
        .join('')}</ul></details>`;
  }

  /** Loop one section, so it can be practised on its own. */
  private loopSection(index: number) {
    const section = this.sections[index];
    if (!section || !this.player) return;
    if (this.copy) return this.copySection(index);
    this.player.setLoopBars(section.from, section.to);
    this.player.seekToBar(section.from);
    this.setPractice(this.mode);
    this.say(`Looping ${sectionName(section)}, ${barsText(section)}. Clear the loop to play on.`, '');
    $('views').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // ---- views and saving ------------------------------------------------------------

  /** Open or fold away the sheet music, the falling notes or the keyboard, and remember it for the piece. */
  setShown(part: keyof Shown, open: boolean): void {
    this.shown = { ...this.shown, [part]: open };
    if (this.settings) {
      this.settings.shown = { ...this.shown };
      this.save({ shown: this.settings.shown });
    }
    this.showParts();
  }

  /** The roll draws falling notes, the keyboard, or both, as the folds say. */
  private rollMode(): 'falling' | 'keyboard' | 'notes' {
    return !this.shown.falling ? 'keyboard' : this.shown.keys ? 'falling' : 'notes';
  }

  private showParts() {
    const shown = { ...this.shown, sheet: this.shown.sheet && !this.isMidi };
    // A MIDI file has no sheet music, so it always shows the falling notes.
    if (this.isMidi && !shown.falling && !shown.keys) shown.falling = shown.keys = true;
    const views = $('views');
    for (const part of ['sheet', 'falling', 'keys'] as const) {
      views.dataset[part] = String(shown[part]);
      const hide = views.querySelector<HTMLElement>(`.fold[data-part=${part}]`)!;
      hide.hidden = !shown[part];
      if (part === 'sheet') $('sheetLayoutToggle').hidden = !shown.sheet;
      const show = views.querySelector<HTMLElement>(`.show[data-part=${part}]`)!;
      show.hidden = shown[part] || (part === 'sheet' && this.isMidi);
    }
    this.roll?.setOptions({ mode: this.rollMode() });
    requestAnimationFrame(() => this.roll?.render(this.musicPosition()));
    this.summarise();
  }

  /** While the count-in clicks, a big countdown over the music: 4, 3, 2, 1. */
  private showCountdown() {
    const box = $('countdown');
    const step = () => {
      const c = this.player?.countIn;
      box.hidden = !c;
      if (!c) return;
      const num = String(c.left);
      if ($('countNum').textContent !== num) {
        $('countNum').textContent = num;
        $('countDots').innerHTML = Array.from({ length: c.perBar }, (_, i) => `<i class="${i < c.beat ? 'on' : ''}"></i>`).join('');
        $('countWhat').textContent = c.bars > 1 ? `Count-in bar ${c.bar} of ${c.bars}` : 'Get ready';
        box.setAttribute('aria-label', `Counting in: ${num}`);
      }
      requestAnimationFrame(step);
    };
    $('countNum').textContent = '';
    step();
  }

  /** Stop the music for a moment, such as while Options is open. Play carries on from here. */
  pause(): void {
    if (this.player?.isPlaying) this.player.pause();
  }

  /**
   * How the music looks: as chosen, with note names on in Casual until they have been chosen either way. The Options
   * tick box shows what this piece has.
   */
  private look(): Prefs['look'] {
    const look = this.prefs.look;
    const noteNames = this.prefs.noteNamesChosen ? look.noteNames : this.style === 'casual';
    const box = document.getElementById('noteNames') as HTMLInputElement | null;
    if (box) box.checked = noteNames;
    return { ...look, noteNames };
  }

  restyle(): void {
    const look = this.look();
    this.roll?.setOptions({ colors: this.rollColours(), showFingering: look.fingering, suggestedFingering: this.suggested('all'), showNoteNames: look.noteNames });
    this.labelLayoutToggle();
    void this.sheet?.setOptions({ ...look, layout: this.sheetLayout(), lineLeadIn: Math.max(1, this.prefs.countIn), suggestedFingering: this.suggested('marked'), colors: this.sheetColours() });
  }

  /** The on-screen switch names the other view: the one a tap moves to. */
  private labelLayoutToggle() {
    $('sheetLayoutToggle').textContent = this.sheetLayout() === 'page' ? 'Scrolling music' : 'Sheet music';
  }

  /** Swap between the page and the scrolling line, and remember the choice, as Options does. */
  private async toggleSheetLayout() {
    const sheetLayout = this.sheetLayout() === 'page' ? 'line' : 'page';
    this.setPrefs(await this.library.savePrefs({ sheetLayout }));
    for (const id of ['sheetLayout', 'set-sheetLayout']) {
      const select = document.getElementById(id) as HTMLSelectElement | null;
      if (select) select.value = sheetLayout;
    }
  }

  /** Page or scrolling line: as chosen, or as the piece's learning style suggests. */
  private sheetLayout(): 'page' | 'line' {
    const chosen = this.prefs.sheetLayout;
    if (chosen === 'page' || chosen === 'line') return chosen;
    return this.style === 'casual' ? 'line' : 'page';
  }

  /**
   * Suggested fingers to show, when that's switched on: every one on the falling notes, where each note has room
   * for its number, and on the sheet music only where the hand starts or moves, as a printed edition would.
   */
  private suggested(which: 'all' | 'marked'): Map<string, number> | null {
    const f = this.fingering;
    if (!f || !this.prefs.look.suggestFingers) return null;
    if (which === 'all') return f.suggested;
    return new Map([...f.marked].map((id) => [id, f.suggested.get(id)!]));
  }

  private rollColours() {
    const c = colorsFromCss(document.documentElement);
    if (!this.prefs.look.colorByHand) c.leftHand = c.rightHand;
    return c;
  }

  private sheetColours() {
    return {
      rightHand: cssColour('--rh'),
      leftHand: cssColour('--lh'),
      ink: cssColour('--ink'),
      noteName: cssColour('--muted'),
      cursor: cssColour('--cursor'),
      loop: cssColour('--loopBand'),
      wrong: cssColour('--wrong'),
      perfect: cssColour('--gold'),
      hit: cssColour('--ok'),
      // A right note early or late is still green: the word says the timing.
      close: cssColour('--ok'),
      timing: cssColour('--warn'),
      // Grey, not red: the right hand's notes are already red-orange.
      missed: cssColour('--muted'),
      suggested: cssColour('--muted'),
    };
  }

  /** The hands row: always the pupil's part, the hands they play. */
  private showHands() {
    const s = this.settings;
    if (!s) return;
    const value = this.mode === 'listen' ? (s.hear ?? 'both') : s.youPlay;
    // Listen: the boxes are the hands heard. Otherwise: the pupil's part, the hands they play.
    const listen = this.mode === 'listen';
    $('handsLabel').textContent = listen ? 'You hear' : 'Your part';
    const guide = $<HTMLInputElement>('guideNotes');
    guide.checked = s.guideNotes;
    // The microphone would hear the app playing the pupil's notes and mark them as the pupil's.
    guide.disabled = this.listening.micHearsApp;
    guide.parentElement!.title = guide.disabled ? 'Not while the microphone is listening: it would hear the app’s notes as yours. Headphones help.' : 'Play your notes quietly, to guide you';
    const row = $<ViewModeElement>('youPlay');
    if (row.value !== value) row.value = value;
    $<HTMLInputElement>('tickLeft').checked = value !== 'right';
    $<HTMLInputElement>('tickRight').checked = value !== 'left';
  }

  /** The hands row's tick boxes: at least one hand stays ticked. */
  private tickHands(changed: 'left' | 'right') {
    const left = $<HTMLInputElement>('tickLeft');
    const right = $<HTMLInputElement>('tickRight');
    if (!left.checked && !right.checked) (changed === 'left' ? left : right).checked = true;
    const choice: HandChoice = left.checked && right.checked ? 'both' : left.checked ? 'left' : 'right';
    this.chooseHands(choice);
  }

  /** The pupil's part: the hands they play, in every mode. */
  private chooseHands(choice: HandChoice) {
    if (!this.settings) return;
    // In Listen the boxes choose the hands heard; nothing else changes.
    if (this.mode === 'listen') {
      this.settings.hear = choice;
      this.save({ hear: choice });
      this.applyHands();
      this.summarise();
      return;
    }
    this.settings.youPlay = choice;
    this.save({ youPlay: choice });
    this.setPractice(this.mode);
    // Stars are kept for each hands choice.
    void this.showHistory();
  }

  /** − or +: a step slower or faster. Reaching full speed in Play in time says it's the run for stars. */
  private stepSpeedBy(dir: 1 | -1) {
    const player = this.player;
    if (!player) return;
    const next = stepSpeed(player.speed, dir, speedStep(this.style));
    if (Math.abs(next - player.speed) < 1e-3) return;
    player.setSpeed(next);
    if (next >= 0.995 && this.mode === 'along') this.say('Full speed: play for stars', 'good');
  }

  /** The speed (between − and +) and the Loop button show what the player is doing. */
  private showSpeedLoop() {
    const player = this.player;
    const speed = player?.speed ?? 1;
    const pct = Math.round(speed * 100);
    const more = $('speedMore');
    more.textContent = `${pct}%`;
    more.setAttribute('aria-label', `Speed ${pct}%. Choose any speed`);
    $<HTMLButtonElement>('speedDown').disabled = speed <= SLOWEST_STEP + 1e-3;
    $<HTMLButtonElement>('speedUp').disabled = speed >= 0.995;
    const loop = $('loopToggle');
    const practising = this.copy ? (this.coach?.practising ?? false) : null;
    const looping = practising ?? !!player?.loop;
    const pressed = looping || this.loopPick !== null;
    loop.setAttribute('aria-pressed', String(pressed));
    const bars = practising !== null ? (practising && this.coach ? ([this.coach.chunk.from, this.coach.chunk.to] as [number, number]) : null) : player?.loop && this.score ? this.loopBars(player.loop) : null;
    const nums = bars ? bars.map((b) => this.score!.measures[b]?.number ?? String(b + 1)) : null;
    const time = bars && this.score ? timeWords(this.score, bars) : '';
    loop.textContent = this.loopPick !== null ? 'Loop: pick bars' : nums ? (nums[0] === nums[1] ? `Loop bar ${nums[0]}${time}` : `Loop bars ${nums[0]}–${nums[1]}${time}`) : 'Loop';
  }

  /**
   * While looping, the sheet music writes the loop out round after round, with an empty bar for each lead-in, so it
   * reads as the music the pupil plays, and the falling notes show the loop coming round again and again (with a
   * gap for the lead-in). While choosing the bars, and with no loop, the whole piece shows.
   */
  private showLoopOnly() {
    const loop = this.loopPick === null ? this.player?.loop : null;
    // Listen just goes back to the loop's start: the music isn't written out again.
    const bars = loop && this.mode !== 'listen' ? this.loopBars(loop) : null;
    // Redrawing the sheet takes a moment, and while it does nothing else runs, so notes would play late: never while
    // the music plays. It catches up when the music stops (and Play waits for it: see layoutReady).
    if (this.player?.isPlaying) {
      this.layoutWaiting = true;
      return;
    }
    this.layoutWaiting = false;
    // A count-in is never drawn as bars, in any exercise: the place marker waits on the first note to play while
    // the clicks count in, at the start and before each round.
    void this.sheet?.showLoop(bars, { leadIn: 0 });
    const first = bars ? this.score?.measures[bars[0]] : undefined;
    const gap = first ? (first.timeSignature.beats * 4) / first.timeSignature.beatType : 0;
    this.roll?.setOptions({ repeatLoop: !!bars, loopGap: (this.player?.loopCountInBars ?? 0) * gap });
  }

  /**
   * Resolves once the sheet music is drawn for the loop and mode about to play. Starting the music waits for this,
   * so a redraw never holds up the first notes (on a tablet a redraw can take a second).
   */
  private layoutReady(): Promise<void> {
    this.showLoopOnly();
    return this.sheet?.ready ?? Promise.resolve();
  }

  /** The Loop button: on, it waits for taps on the first and last bar; off, it clears the loop. */
  /**
   * The Loop button: the loop's bars to change, whatever set them (a step, the pupil, Copy me), or the bars to start
   * one. While bars are being picked on the music, it cancels that.
   */
  private toggleLoop() {
    if (!this.player || !this.score) return;
    if (this.loopPick !== null) {
      this.loopPick = null;
      this.say('', '');
      this.showSpeedLoop();
      this.showLoopOnly();
      return;
    }
    const now = this.loopNow();
    const measures = this.score.measures;
    // With no loop, the bars to offer: the section being played.
    const at = this.player.measureIndex;
    const sec = this.sections.find((x) => at >= x.from && at <= x.to);
    const [from, to] = now ?? (sec ? [sec.from, sec.to] : [at, at]);
    const options = measures.map((m) => `<option value="${m.index}">${esc(m.number)}</option>`).join('');
    $('loopFromBar').innerHTML = options;
    $('loopToBar').innerHTML = options;
    $<HTMLSelectElement>('loopFromBar').value = String(from);
    $<HTMLSelectElement>('loopToBar').value = String(to);
    const n = (i: number) => measures[i]?.number ?? String(i + 1);
    const what = this.copy ? 'copying' : 'looping';
    $('loopNowWords').textContent = now ? `Now ${what} ${now[0] === now[1] ? `bar ${n(now[0])}` : `bars ${n(now[0])}–${n(now[1])}`}.` : this.copy ? 'Choose bars to copy as one go.' : 'Choose bars to go round and round.';
    $('loopStop').hidden = !now;
    $('loopStop').textContent = this.copy ? 'Back to learning' : 'Stop looping';
    $('loopApply').textContent = this.copy ? 'Copy these bars' : 'Loop these bars';
    $<HTMLDialogElement>('loopSheet').showModal();
  }

  /** The bars going round now, or null: in Copy me, bars chosen to practise whole. */
  private loopNow(): [number, number] | null {
    if (this.copy) return this.coach?.practising ? [this.coach.chunk.from, this.coach.chunk.to] : null;
    const loop = this.player?.loop;
    return loop ? this.loopBars(loop) : null;
  }

  /** Loop these bars (0-based): in Copy me, copy them as one go. */
  private applyLoop(from: number, to: number) {
    const player = this.player;
    if (!player) return;
    const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
    if (this.copy && this.coach) {
      this.copy.stop();
      const chunk = this.coach.practise(lo, hi);
      void this.library.saveCopyState(this.piece!.id, this.settings!.youPlay, this.coach.state);
      this.showCopy();
      const n = (i: number) => this.score?.measures[i]?.number ?? String(i + 1);
      this.say(`${chunk.from === chunk.to ? `Bar ${n(chunk.from)}` : `Bars ${n(chunk.from)}–${n(chunk.to)}`}: listen, then copy. Press Play.`, '');
    } else {
      player.setLoopBars(lo, hi);
      this.say('', '');
      this.prompt();
    }
    this.showSpeedLoop();
    this.showLoopOnly();
  }

  /** No loop: in Copy me, back to where the learning had got to. */
  private stopLoop() {
    if (this.copy && this.coach) {
      if (this.coach.practising) {
        this.copy.stop();
        this.coach.next();
        void this.library.saveCopyState(this.piece!.id, this.settings!.youPlay, this.coach.state);
        this.showCopy();
      }
    } else this.player?.clearLoop();
    this.say('', '');
    this.showSpeedLoop();
    this.showLoopOnly();
  }

  private pickLoopBar(bar: number) {
    const player = this.player;
    if (!player) return;
    if (this.loopPick === 'first') {
      this.loopFrom = bar;
      this.loopPick = 'last';
      if (!this.copy) player.setLoopBars(bar, bar);
      this.say('Now tap the last bar (or the same one again).', '');
      this.showSpeedLoop();
      this.showLoopOnly();
    } else {
      this.loopPick = null;
      this.applyLoop(this.loopFrom, bar);
    }
  }

  /** The Play button reads Pause while the music plays. */
  private showTransport() {
    const play = $<HTMLButtonElement>('playButton');
    const playing = !!this.player?.isPlaying;
    const text = playing ? 'Pause' : 'Play';
    if (play.textContent !== text) play.textContent = text;
    play.setAttribute('aria-pressed', String(playing));
    play.disabled = $<HTMLButtonElement>('restart').disabled = !this.player;
    // Middle C presses Play, to start the exercise with hands on the keys. Not in Learn the notes once the pupil has
    // begun, as playing there moves it on by itself (and middle C may be one of its notes).
    play.toggleAttribute('data-middle-c', !playing && (this.mode !== 'wait' || this.intro));
  }

  /** Colour a judged note on the sheet: gold perfect, green right (early or late too, the word in amber), grey missed. */
  private markOnSheet(r: NoteResult) {
    if (!this.sheet || r.grade === 'wrong') return;
    // Gold for perfect, green for any right note (early or late too: the word says so), grey for missed.
    const mark = r.grade === 'perfect' ? 'perfect' : r.grade === 'good' ? 'hit' : r.grade === 'missed' ? 'missed' : 'close';
    // The word goes on the note itself, as it's played; missed notes just go grey.
    const label = { perfect: 'Perfect!', good: 'Good', early: 'A bit early', late: 'A bit late', missed: undefined }[r.grade];
    this.sheet.markNote(r.beat, r.midi, mark, label);
  }

  /**
   * Twice a second: is the pupil meant to be playing, and has anything been heard? In Play in time,
   * after a while with nothing heard the music slows, then stops; in Learn the notes it just says so.
   * Copy me notices for itself, a turn at a time.
   */
  private checkHearing() {
    const player = this.player;
    const now = performance.now() / 1000;
    const mode = this.feel();
    const should =
      !!player && this.listening.judging && !document.querySelector('dialog[open]') &&
      ((mode === 'along' && player.isPlaying && player.state !== 'counting-in') || (mode === 'wait' && player.isPlaying));
    if (!should) {
      if (this.guard.armed) this.guard.disarm();
      if (this.slowedFrom !== null && !player?.isPlaying) this.restoreSpeed();
      return;
    }
    this.guard.rules = mode === 'wait' ? LEARN_NOTES : PLAY_IN_TIME;
    this.guard.arm(now);
    const silence = this.guard.check(now);
    if (silence === 'fine') return;
    if (mode === 'along' && silence === 'stop') {
      this.restoreSpeed();
      player!.pause();
      this.guard.disarm();
      this.showCantHear(true);
      return;
    }
    if (mode === 'along') {
      // Slow down gently, to no slower than 60% of the speed chosen, while waiting to hear something.
      if (this.slowedFrom === null) this.slowedFrom = player!.speed;
      const floor = this.slowedFrom * 0.6;
      if (player!.speed > floor + 1e-3) player!.setSpeed(Math.max(floor, player!.speed * 0.95));
    }
    if (!this.cantHearShown) this.showCantHear(false);
  }

  private restoreSpeed() {
    const from = this.slowedFrom;
    this.slowedFrom = null;
    if (from !== null && this.player && Math.abs(this.player.speed - from) > 1e-3) this.player.setSpeed(from);
  }

  /** "I can't hear you", big over the music, with what to check and a button to go and check it. */
  private showCantHear(stopped: boolean) {
    const words = cantHear(this.listening.mode, $('listenStatus').dataset.problem === 'true' ? $('listenStatus').textContent : null);
    $('cantHearTitle').textContent = stopped ? `${words.title}, so I’ve stopped` : `${words.title}…`;
    $('cantHearText').textContent = words.text;
    const check = $<HTMLButtonElement>('cantHearCheck');
    check.hidden = !words.check;
    check.textContent = words.check ?? '';
    $('cantHear').hidden = false;
    this.cantHearShown = true;
    this.say(stopped ? `${words.title}.` : `${words.title}…`, 'bad');
  }

  /** Hide it: `heard` when a note has just come in (say so for a moment). */
  private hideCantHear(heard = false) {
    $('cantHear').hidden = true;
    this.cantHearShown = false;
    this.restoreSpeed();
    if (heard) this.say('I can hear you now ✓', 'good');
  }

  /** A message on the practice screen itself, such as a listening problem. Empty hides it. */
  alert(text: string, settingsLink = false): void {
    const el = $('listenAlert');
    el.textContent = text;
    el.hidden = !text;
    // A problem to fix in Settings, such as no piano connected, opens Settings when tapped.
    if (settingsLink) el.setAttribute('href', '#/settings');
    else el.removeAttribute('href');
  }

  /** What each folded group in Options is set to, so it can be read without opening it. */
  private summarise() {
    this.showGoal();
    const s = this.settings;
    const p = this.player;
    const judging = this.listening.mode !== 'off';
    $('sumListening').textContent = judging ? `${LISTENING_NAMES[this.listening.mode]} · ${MODES[this.mode].name}` : LISTENING_NAMES.off;
    const look = this.look();
    const extras = [look.fingering && 'fingers', look.colorByHand && 'colours', look.noteNames && 'names'].filter(Boolean).join(', ');
    const parts = (['sheet', 'falling', 'keys'] as const).filter((p) => this.shown[p] && !(p === 'sheet' && this.isMidi));
    const view = parts.length === 3 ? 'All shown' : parts.length ? parts.map((p) => PART_NAMES[p]).join(', ') : 'All folded away';
    $('sumLook').textContent = [view, extras].filter(Boolean).join(' · ');
    const keys = this.prefs.keySound === 'auto' ? 'Key sound automatic' : `Key sound ${this.prefs.keySound}`;
    const count = this.prefs.countIn ? `count-in ${this.prefs.countIn} bar${this.prefs.countIn === 1 ? '' : 's'}` : '';
    const click = [p?.metronomeOn && 'metronome', count].filter(Boolean).join(', ');
    if (p) $<HTMLInputElement>('metronome').checked = p.metronomeOn;
    $('sumSounds').textContent = click ? `${keys} · ${click}` : keys;
    $('sumBand').textContent = s ? BACKING_NAMES[s.backing] : '';
  }

  private rememberPlayer() {
    const p = this.player;
    // Copy me sets the loop, speed and click turn by turn; the piece's own choices stay as they were.
    if (!p || !this.settings || this.mode === 'copy') return;
    const change: Partial<PieceSettings> = {
      // Slowed down for a moment because nothing was heard: keep the speed the pupil chose.
      speed: this.slowedFrom ?? p.speed,
      loopBars: p.loop ? this.loopBars(p.loop) : null,
      metronome: p.metronomeOn,
    };
    Object.assign(this.settings, change);
    this.save(change);
  }

  private save(change: Partial<PieceSettings>) {
    const id = this.piece?.id;
    if (!id) return;
    window.clearTimeout(this.saveTimer);
    this.changed();
    // The band turned on for a step isn't the pupil's choice, so it isn't kept, unless they choose a backing themselves.
    if (change.backing !== undefined) this.bandWas = null;
    const all = { ...this.settings, ...(this.bandWas !== null ? { backing: this.bandWas } : {}), ...change };
    this.saveTimer = window.setTimeout(() => void this.library.saveSettings(id, all), 300);
  }

  /**
   * Which hands the app plays. Listen plays everything, or with Join in leaves out the pupil's part so they
   * can play it with the music. The marked modes always leave out the pupil's part.
   */
  private applyHands() {
    const player = this.player;
    const s = this.settings;
    if (!player || !s) return;
    const learner = handsFor(s.youPlay);
    // Hear my notes, in Play in time: the pupil's part plays quietly as a guide, unless the microphone could hear it.
    const guide = this.mode === 'along' && s.guideNotes && !this.listening.micHearsApp;
    const muted = this.mode === 'listen' ? (['right', 'left'] as const).filter((h) => !handsFor(s.hear ?? 'both').includes(h)) : guide ? [] : learner;
    for (const hand of ['right', 'left'] as const) player.setHandMuted(hand, muted.includes(hand));
    audio.quietHands = guide ? learner : [];
  }

  /** Hear my notes, in Play in time: the app plays the pupil's part quietly, as a guide. */
  setGuideNotes(on: boolean): void {
    if (!this.settings) return;
    this.settings.guideNotes = on;
    this.save({ guideNotes: on });
    this.applyHands();
    this.say(on ? 'Your notes play quietly, to guide you.' : 'Your notes are left for you to play.', '');
  }

  // ---- backing band ----------------------------------------------------------------

  setBacking(choice: Backing, save = true): void {
    const control = $<ViewModeElement>('backing');
    if (control.value !== choice) control.value = choice;
    document.body.dataset.backing = choice;
    $('bandNow').textContent = BACKING_NAMES[choice];
    if (!this.settings) return;
    this.settings.backing = choice;
    this.summarise();
    if (save) this.save({ backing: choice });
    const parts = { ...BACKING_PARTS[choice] };
    const mic = this.listening.micHearsApp;
    if (mic) parts.chords = false;
    this.backing?.setParts(parts);
    $('backingNote').textContent =
      choice === 'off' ? 'A gentle band plays with the music, at your speed. Try it in Listen or Play in time.'
      : mic && choice === 'band' ? 'With the microphone on, the band leaves out its chords so they aren’t mistaken for your notes. Headphones help too.'
      : this.feel() === 'wait' ? 'Press Play and the band plays with you, waiting with the music for each of your notes.'
      : 'The band follows your speed and the loop.';
  }

  setBackingVolume(volume: number, save = true): void {
    const v = Math.max(0, Math.min(1, volume));
    audio.setBackingVolume(v);
    $<HTMLInputElement>('backingVolume').value = String(Math.round(v * 100));
    if (!this.settings) return;
    this.settings.backingVolume = v;
    if (save) this.save({ backingVolume: v });
  }

  /** Show the chord at the current position, so a teacher or parent can join in. */
  private showChord() {
    const beat = this.player ? this.musicPosition() : undefined;
    const chord = beat === undefined ? undefined : this.backing?.chordAt(beat);
    const text = chord ? chord.name : '–';
    const el = $('chordNow');
    if (el.textContent !== text) el.textContent = text;
  }

  private wire() {
    $('cantHearCheck').addEventListener('click', () => {
      this.hideCantHear();
      this.pause();
      location.hash = '#/settings';
      // Once Settings shows, bring the input and piano cards into view.
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(this.listening.mode === 'piano' ? 'pianoCard' : 'listeningSetting')?.scrollIntoView({ behavior: 'smooth', block: 'center' })));
    });
    $('cantHearOk').addEventListener('click', () => {
      this.hideCantHear();
      // Start counting afresh.
      this.guard.disarm();
    });
    const chordLoop = () => {
      if (document.body.dataset.screen === 'practice' && this.backing) this.showChord();
      requestAnimationFrame(chordLoop);
    };
    requestAnimationFrame(chordLoop);

    $('guideNotes').addEventListener('change', (e) => this.setGuideNotes((e.target as HTMLInputElement).checked));
    $('modeButton').addEventListener('click', () => this.openModes());
    $('modeList').addEventListener('click', (e) => {
      const card = (e.target as Element).closest<HTMLButtonElement>('button[data-mode]');
      if (card && !card.disabled) this.pickMode(card.dataset.mode as PracticeMode);
    });
    $('introStart').addEventListener('click', () => {
      $<HTMLDialogElement>('modes').close();
      if (!this.player?.isPlaying) this.togglePlay();
    });
    $('introBack').addEventListener('click', () => this.openModes());
    $('introClose').addEventListener('click', () => $<HTMLDialogElement>('modes').close());
    // Change, on the start card: close it and show where the bars, hands and speed are set.
    $('introDetail').addEventListener('click', () => {
      $<HTMLDialogElement>('modes').close();
      this.pointAtSettings();
    });
    $('copyInfo').addEventListener('click', () => this.openCopyBars());
    $('copySpeeds').addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button[data-speed]');
      if (!b) return;
      for (const other of $('copySpeeds').querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === b));
      this.setCopySpeed(Number(b.dataset.speed));
    });
    $('copyChooseBars').addEventListener('click', () => {
      $<HTMLDialogElement>('copyBarsSheet').close();
      this.toggleLoop();
    });
    // After a run: back to the piece page, where Carry on says what's next.
    $('sectionStars').addEventListener('click', (e) => {
      const part = (e.target as Element).closest<HTMLButtonElement>('button.ppPart');
      if (!part || !this.score) return;
      const [from, to] = [Number(part.dataset.from), Number(part.dataset.to)];
      const words = from === to ? `Bar ${this.score.measures[from]?.number} on its own` : `Bars ${this.score.measures[from]?.number}–${this.score.measures[to]?.number} on their own`;
      const step: Step = { activity: 'along', bars: [from, to], speed: Number(part.dataset.speed) || 1, section: Number(part.dataset.section), why: words };
      $<HTMLDialogElement>('reportSheet').close();
      this.nextOffer = null;
      this.step = step;
      void this.startStep(step, this.mode === 'along');
    });
    $('reportOffer').addEventListener('click', () => {
      const offer = this.nextOffer?.offer;
      if (!offer) return;
      $<HTMLDialogElement>('reportSheet').close();
      this.nextOffer = null;
      this.step = offer;
      void this.startStep(offer, (offer.activity === 'through' ? 'along' : offer.activity) === this.mode);
    });
    $('reportNext').addEventListener('click', () => {
      $<HTMLDialogElement>('reportSheet').close();
      const next = this.nextOffer;
      this.nextOffer = null;
      // Straight on to what Carry on would do next: at once in the same activity, or with who-does-what for a new one.
      // Shape it is a checklist on the piece page.
      if (next?.activity === 'shape' && this.piece) {
        location.hash = `#/piece/${this.piece.id}`;
        return;
      }
      if (next && this.step) {
        const same = (next.activity === 'through' ? 'along' : next.activity) === this.mode;
        this.step = next;
        return this.startStep(next, same);
      }
      if (this.piece) location.hash = `#/piece/${this.piece.id}`;
    });
    $('copySkip').addEventListener('click', () => this.copy?.skip());
    $('showMeStop').addEventListener('click', () => this.showMe?.end(false));
    $('backing').addEventListener('change', (e) => {
      // Chosen by the pupil: kept after this step, and Casual stops turning the band on.
      if (this.settings && !this.settings.backingChosen) {
        this.settings.backingChosen = true;
        this.save({ backingChosen: true });
      }
      this.setBacking((e as CustomEvent).detail.value);
    });
    $('backingVolume').addEventListener('input', (e) => this.setBackingVolume(Number((e.target as HTMLInputElement).value) / 100));
    $('sheetLayoutToggle').addEventListener('click', () => void this.toggleSheetLayout());
    for (const fold of document.querySelectorAll<HTMLElement>('#views .fold, #views .show')) {
      fold.addEventListener('click', () => {
        const part = fold.dataset.part as keyof Shown;
        this.setShown(part, !this.shown[part]);
      });
    }
    $('metronome').addEventListener('change', (e) => this.player?.setMetronome((e.target as HTMLInputElement).checked));
    $('countIn').addEventListener('change', async (e) => {
      const countIn = Number((e as CustomEvent).detail.value);
      this.setPrefs(await this.library.savePrefs({ countIn, countInChosen: true }));
    });
    // One hands row: the pupil's part, in every mode.
    $('youPlay').addEventListener('change', (e) => this.chooseHands((e as CustomEvent).detail.value as HandChoice));
    $('tickLeft').addEventListener('change', () => this.tickHands('left'));
    $('tickRight').addEventListener('change', () => this.tickHands('right'));
    // − and + move a step (5% in Casual, 10% in Traditional); the speed between them opens the speed sheet.
    for (const [id, dir] of [['speedDown', -1], ['speedUp', 1]] as const) $(id).addEventListener('click', () => this.stepSpeedBy(dir));
    $('speedMore').addEventListener('click', () => $<HTMLDialogElement>('speedSheet').showModal());
    $('loopToggle').addEventListener('click', () => this.toggleLoop());
    $('ownPace').addEventListener('click', () => this.toggleOwnPace());
    $('loopApply').addEventListener('click', () => {
      $<HTMLDialogElement>('loopSheet').close();
      this.applyLoop(Number($<HTMLSelectElement>('loopFromBar').value), Number($<HTMLSelectElement>('loopToBar').value));
    });
    $('loopStop').addEventListener('click', () => {
      $<HTMLDialogElement>('loopSheet').close();
      this.stopLoop();
    });
    $('loopPickMusic').addEventListener('click', () => {
      $<HTMLDialogElement>('loopSheet').close();
      this.loopPick = 'first';
      this.say(this.copy ? 'Tap the first bar to copy.' : 'Tap the first bar to loop.', '');
      this.showSpeedLoop();
      this.showLoopOnly();
    });
    $('openProgress').addEventListener('click', () => $<HTMLDialogElement>('progress').showModal());
    $('helpButton').addEventListener('click', () => $<HTMLDialogElement>('help').showModal());
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('#practiceScreen dialog')) {
      for (const b of dialog.querySelectorAll('[data-close]')) b.addEventListener('click', () => dialog.close());
      // A tap on the shade around a sheet closes it.
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) dialog.close();
      });
    }
    $('playButton').addEventListener('click', () => this.togglePlay());
    $('restart').addEventListener('click', () => {
      if (this.copy) {
        this.copy.stop();
        return this.copySection(0);
      }
      this.player?.stop();
      this.sheet?.clearNoteMarks();
      // Wait for me keeps its own place in the music: take that back to the start too.
      if (this.wait) {
        this.wait.restart();
        this.clearWrong();
        this.updateExpected();
        this.prompt();
      }
    });
    const options = $<HTMLDialogElement>('options');
    $('openOptions').addEventListener('click', () => {
      // The music waits while choices are made; Play carries on from the same place.
      this.pause();
      this.summarise();
      options.showModal();
    });
    $('closeOptions').addEventListener('click', () => options.close());
    // A tap on the dimmed page around the panel closes it.
    options.addEventListener('click', (e) => {
      if (e.target === options) options.close();
    });
    $('lowNotes').addEventListener('change', async (e) => {
      const lowNotes = (e as CustomEvent).detail.value as LowNotes;
      this.setPrefs(await this.library.savePrefs({ lowNotes }));
    });
    watchOutput((output) => {
      this.output = output;
      this.applyLowNotes();
    });
    $('keySound').addEventListener('change', async (e) => {
      const keySound = (e as CustomEvent).detail.value as KeySound;
      this.setPrefs(await this.library.savePrefs({ keySound }));
    });
    for (const id of ['colorByHand', 'fingering', 'suggestFingers', 'noteNames']) $(id).addEventListener('change', () => queueMicrotask(() => this.summarise()));
    $('sectionList').addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('[data-section]');
      if (!button) return;
      $<HTMLDialogElement>('progress').close();
      this.loopSection(Number(button.dataset.section));
    });
    $('tryLoop').addEventListener('click', () => {
      const r = this.lastReport;
      if (!r?.suggestedLoop || !this.player) return;
      this.player.setSpeed(r.suggestedSpeed ?? 0.75);
      this.player.setLoopBars(r.suggestedLoop.from, r.suggestedLoop.to);
      this.setPractice(this.mode);
      this.hideReport();
    });
    // The music stops when the app goes into the background, such as for a phone call.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    // Space bar plays and pauses, unless typing or on a control that uses it.
    document.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat || !this.player || document.body.dataset.screen !== 'practice') return;
      const t = e.composedPath()[0];
      if (t instanceof HTMLElement && t.closest('input,select,button,textarea,[role=radio]')) return;
      e.preventDefault();
      this.togglePlay();
    });
  }
}

export type { Listening };
