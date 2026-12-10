// PianOMG practice app: ties packages 1 to 8 and 10 together.
import { ScoreParseError, loadScore } from '@pianomg/score-model';
import { defineControls } from '@pianomg/practice-controls';
import { defineScoreDoctor, type BarRequest, type ScoreDoctorElement } from '@pianomg/score-doctor';
import { estimateLatency } from '@pianomg/midi-input';
import { nativeMidiAvailable, type NativeMidiDevice } from '@pianomg/native-midi';
import {
  INPUT_ABOUT,
  INPUT_LABELS,
  compatibilityReport,
  definePianoConnect,
  handoverButton,
  inputIndicator,
  type InputKind,
  type PianoConnectElement,
  handedBack,
  readShared,
  writeShared,
} from '@pianomg/piano-connect';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { keptRuns, runsFile } from './run-log.js';
import { shareFiles } from './share.js';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { clickTest, runMicCheck } from './mic-check.js';
import odeToJoy from './pieces/ode-to-joy.musicxml';
import twinkle from './pieces/twinkle.musicxml';
import lightlyRow from './pieces/lightly-row.musicxml';
import { audio } from './audio.js';
import { suggestionWords, suggestions } from './suggestions.js';
import { lineUp } from './sync-check.js';
import { watchSleep } from './sleep.js';
import { Library, readPieceFile, type Listening, type PieceRecord, type Prefs } from './library.js';
import { ListeningSwitch, type HeardNote } from './listening.js';
import { PracticeScreen } from './practice.js';
import { PiecePage } from './piece-page.js';
import type { Step } from './next-step.js';
import { SharedScreen } from './shared.js';
import { IdbStore } from './store.js';
import { $, esc, noteName, timeAgo } from './ui.js';
import { currentDevice, deviceKey, savedDevices, shouldOfferCheck, timingFor, type TimingDevice } from './device-timing.js';
import { middleCPresses } from './middle-c.js';
import { setTimingCheck, startTimingCheck, timingCheckOn, timingCheckText } from './diagnostics.js';

defineControls();
defineScoreDoctor();

const BUILT_INS = [
  { id: 'builtin-ode-to-joy', fileName: 'Ode to Joy', data: odeToJoy },
  { id: 'builtin-twinkle', fileName: 'Twinkle, Twinkle, Little Star', data: twinkle },
  { id: 'builtin-lightly-row', fileName: 'Lightly Row', data: lightlyRow },
];

/** The on/off choices for how the music looks, in Options and in Settings. */
const LOOK_KEYS = ['colorByHand', 'fingering', 'suggestFingers', 'noteNames', 'pinClefs'] as const;

// Sound is only allowed after a tap, so make the audio context on the first one.
document.addEventListener('pointerdown', () => audio.ensure(), { capture: true });
document.addEventListener('keydown', () => audio.ensure(), { capture: true });

type Screen = 'library' | 'piece' | 'check' | 'practice' | 'settings' | 'shared' | 'who';

async function start() {
  const store = await IdbStore.open();
  const library = new Library(store, BUILT_INS);
  await library.ensureBuiltIns();
  let prefs = await library.prefs();
  // Just back from KeyQuest: whoever played there is who's practising here, and no need to ask who.
  const backFromKeyquest = handedBack();
  const fromKeyquest = backFromKeyquest ? readShared()?.current : null;
  if (fromKeyquest && fromKeyquest !== prefs.pupil && prefs.pupils.some((p) => p.id === fromKeyquest)) {
    await library.choosePupil(fromKeyquest);
    prefs = await library.prefs();
  }
  // KeyQuest is held upright; PianOMG turns freely.
  if (Capacitor.isNativePlatform()) void ScreenOrientation.unlock().catch(() => undefined);
  applyTheme(prefs.theme);
  library.pupil = prefs.pupil;

  const listening = new ListeningSwitch();
  listening.latency = { ...prefs.latency };
  listening.calibration = prefs.micCheck;
  audio.soundDelaySet = prefs.soundDelay?.seconds ?? null;
  const practice = new PracticeScreen(library, listening, prefs);
  // For the regression tests (e2e/): the app's parts, reachable from the page when opened with ?test.
  if (new URLSearchParams(location.search).has('test')) (window as unknown as { __pianomg: unknown }).__pianomg = { practice, audio, listening, library };
  practice.pupilName = prefs.pupils.find((p) => p.id === prefs.pupil)?.name ?? null;
  const shared = new SharedScreen(store, library, (pieceId) => go('check', pieceId));
  /** The step the piece page asked for, taken up when the practice screen opens. */
  let launch: { pieceId: string; step: Step } | null = null;
  const piecePage = new PiecePage({
    library,
    start: (piece, step) => {
      launch = { pieceId: piece.id, step };
      go('practice', piece.id);
    },
    pupilName: () => prefs.pupils.find((p) => p.id === prefs.pupil)?.name ?? null,
    judging: () => listening.judging,
  });
  listening.attach(window, $('roll'), (x, y) => practice.keyAt(x, y));
  // The microphone, and a piano in a browser, need a tap to start, so the saved choice waits for
  // one. Keys and None start now, and so does a piano in the Android app, so a Bluetooth piano
  // reconnects while you choose a piece.
  const startsNow = prefs.listening === 'off' || prefs.listening === 'keys' || (prefs.listening === 'piano' && nativeMidiAvailable());
  await listening.set(startsNow ? prefs.listening : 'keys');
  if (!startsNow) {
    const wanted = prefs.listening;
    practice.alert(`Tap anywhere to start listening with the ${wanted === 'mic' ? 'microphone' : 'digital piano'}.`);
    document.addEventListener('pointerdown', () => void chooseListening(wanted), { once: true, capture: true });
  }

  async function chooseListening(mode: Listening) {
    audio.ensure();
    practice.alert('');
    await listening.set(mode);
    prefs = await library.savePrefs({ listening: mode });
    for (const id of ['listening', 'listeningSetting']) ($(id) as HTMLElement & { value: string }).value = mode;
    showInputParts();
  }
  for (const id of ['listening', 'listeningSetting']) {
    const control = $(id) as HTMLElement & { value: string };
    control.value = prefs.listening;
    control.addEventListener('change', (e) => void chooseListening((e as CustomEvent).detail.value));
  }
  if (!ListeningSwitch.micSupported)
    for (const id of ['listening', 'listeningSetting']) $(id).setAttribute('options', 'off:None,keys:Screen keys,piano:Digital piano (MIDI)');

  // ---- the input: what each choice shows in Settings, and the indicator on the Pieces screen ----
  definePianoConnect();
  const pianoConnect = $<PianoConnectElement>('pianoConnect');
  const KIND: Record<Listening, InputKind> = { off: 'none', keys: 'screen', piano: 'midi', mic: 'mic' };
  let pianos: NativeMidiDevice[] = [];
  listening.onDevices((devices) => {
    const bt = pianoConnect.bluetooth;
    pianos = devices.map(({ id, name, manufacturer }) => ({ id, name, manufacturer, bluetooth: bt?.state === 'connected' && name === bt.piano?.name }));
    pianoConnect.devices = pianos;
    showIndicator();
  });
  pianoConnect.addEventListener('change', () => showIndicator());

  function showIndicator() {
    const { text, ok } = inputIndicator(KIND[prefs.listening], pianos, pianoConnect.bluetooth);
    const chip = $('inputChip');
    chip.textContent = text;
    chip.classList.toggle('warn', !ok);
    const h = handoverButton(KIND[prefs.listening], pianoConnect.bluetooth);
    const handover = $<HTMLButtonElement>('handover');
    handover.hidden = !h;
    if (h && !handover.disabled) {
      handover.textContent = h.label;
      handover.classList.toggle('go', h.action === 'connect');
    }
  }
  // Beside the chip: "Let go of the piano" when this tablet has the Bluetooth piano, so the next
  // tablet can take it, and "Connect" once it has been let go.
  const handover = $<HTMLButtonElement>('handover');
  handover.addEventListener('click', async () => {
    const h = handoverButton(KIND[prefs.listening], pianoConnect.bluetooth);
    if (!h) return;
    handover.disabled = true;
    handover.textContent = h.action === 'letGo' ? 'Letting go…' : 'Connecting…';
    try {
      if (h.action === 'letGo') await pianoConnect.letGo();
      else await pianoConnect.connectAgain();
    } finally {
      handover.disabled = false;
      showIndicator();
    }
  });


  /** Each part of the Input settings shows only for the inputs it concerns. */
  function showInputParts() {
    const kind = KIND[prefs.listening];
    $('inputAbout').textContent = INPUT_ABOUT[kind];
    $('pianoCard').hidden = kind !== 'midi';
    $('micCheck').hidden = kind !== 'mic';
    // The timing check shows for every input: lining up the sound matters on the screen keys too.
    showIndicator();
  }
  showInputParts();

  // ---- timing for each piano and microphone ----------------------------------------------
  /** True while a timing or microphone check is measuring, so nothing changes the delay under it. */
  let timingBusy = false;
  const nowDevice = () => currentDevice(listening.mode, listening.devices.map((d) => d.name), listening.micLabel);
  const deviceWords = (d: TimingDevice) => (d.kind === 'piano' ? d.name : `the microphone (${d.name})`);

  /** Use the timing of the piano or microphone listened to now, and offer a check if it has never had one. */
  function applyDeviceTiming() {
    if (timingBusy) return;
    const device = nowDevice();
    if (device) listening.setLatency(device.kind, timingFor(device, prefs.deviceTimings, prefs.latency, { now: audio.soundDelay, reported: audio.reportedDelay }));
    const offer = shouldOfferCheck(device, prefs.deviceTimings, prefs.timingDeclined);
    $('timingAsk').hidden = !offer;
    if (offer)
      $('timingAskText').textContent =
        device.kind === 'piano'
          ? `New piano: ${device.name}. A 20-second timing check helps Play Along (and KeyQuest) judge your timing fairly.`
          : `New microphone: ${device.name}. The microphone check (about 20 seconds) helps the app hear you and judge your timing fairly.`;
  }
  listening.onDevices(() => applyDeviceTiming());
  listening.onStatus(() => applyDeviceTiming());

  /** Keep what a check measured, for this device and as the fallback for unchecked ones. */
  async function saveTiming(device: TimingDevice | null, kind: 'piano' | 'mic', seconds: number) {
    const key = device ? deviceKey(device) : null;
    prefs = await library.savePrefs({
      latency: { ...prefs.latency, [kind]: seconds },
      deviceTimings: key && device ? { ...prefs.deviceTimings, [key]: { ...device, seconds, at: Date.now(), soundDelay: audio.soundDelay } } : prefs.deviceTimings,
      timingDeclined: prefs.timingDeclined.filter((k) => k !== key),
    });
  }

  $('timingAskNo').addEventListener('click', async () => {
    const device = nowDevice();
    $('timingAsk').hidden = true;
    if (device) prefs = await library.savePrefs({ timingDeclined: [...new Set([...prefs.timingDeclined, deviceKey(device)])] });
  });
  $('timingAskYes').addEventListener('click', () => {
    const device = nowDevice();
    $('timingAsk').hidden = true;
    go('settings');
    // Once Settings is showing, start the right check: the microphone check measures the timing too.
    requestAnimationFrame(() => {
      if (device?.kind === 'mic') {
        $<HTMLDetailsElement>('advanced').open = true;
        $('micCheck').scrollIntoView({ behavior: 'smooth', block: 'center' });
        $('micCheckStart').click();
        return;
      }
      openTimingCard();
      // Never lined up on this tablet: both steps; otherwise just this piano.
      void timingCheck(prefs.soundDelay ? ['input'] : ['sound', 'input']);
    });
  });

  $('deviceTimings').addEventListener('click', async (e) => {
    const button = (e.target as Element).closest<HTMLElement>('[data-forget]');
    if (!button) return;
    const key = button.dataset.forget!;
    const { [key]: _gone, ...rest } = prefs.deviceTimings;
    prefs = await library.savePrefs({ deviceTimings: rest, timingDeclined: prefs.timingDeclined.filter((k) => k !== key) });
    applyDeviceTiming();
    renderSettings();
  });

  let reportText = '';
  $('sendRuns').addEventListener('click', async () => {
    const runs = await keptRuns(store);
    if (!runs.length) {
      $('runsStatus').textContent = 'Nothing recorded yet: play a piece in Play Along first.';
      return;
    }
    try {
      $('runsStatus').textContent = await shareFiles('PianOMG practice recordings', `${runs.length} recorded run${runs.length === 1 ? '' : 's'}.`, [runsFile(runs)]);
    } catch {
      $('runsStatus').textContent = 'Not sent.';
    }
  });
  $('makeReport').addEventListener('click', async () => {
    reportText = await compatibilityReport({
      app: 'PianOMG',
      lines: [`Input: ${INPUT_LABELS[KIND[prefs.listening]]}`, `Pianos connected: ${pianos.map((d) => d.name).join(', ') || 'none'}`],
    });
    $<HTMLTextAreaElement>('reportText').value = reportText;
    $('reportStatus').textContent = '';
    $('reportBox').hidden = false;
  });
  $('copyReport').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      $('reportStatus').textContent = 'Copied. Paste it into an email or message.';
    } catch {
      $<HTMLTextAreaElement>('reportText').select();
      $('reportStatus').textContent = 'Select all and copy the text above.';
    }
  });

  // ---- screens -------------------------------------------------------------------------

  async function show(screen: Screen, id?: string, extra?: string) {
    if (screen !== 'practice') practice.close();
    document.body.dataset.screen = screen;
    window.scrollTo({ top: 0 });
    showPupil();
    if (screen === 'who') return renderWho();
    if (screen === 'library') return renderLibrary();
    if (screen === 'settings') return renderSettings();
    if (screen === 'shared') return shared.open();
    const piece = id ? await library.piece(id) : undefined;
    if (!piece) return go('library');
    if (screen === 'check') {
      const doctor = $<ScoreDoctorElement>('doctor');
      try {
        (doctor as unknown as { score: unknown }).score = loadScore(piece.data);
      } catch (error) {
        return fail(error);
      }
      return;
    }
    if (screen === 'piece') return piecePage.open(piece);
    const bar = extra?.match(/^(listen|show)-(\d+)$/);
    const step = launch?.pieceId === piece.id ? launch.step : undefined;
    launch = null;
    $<HTMLAnchorElement>('pieceBack').href = `#/piece/${piece.id}`;
    await practice.open(piece, bar ? { action: bar[1] as BarRequest['action'], measureIndex: Number(bar[2]) } : undefined, step);
  }

  function go(screen: Screen, id?: string, extra?: string) {
    const path = screen === 'practice' ? 'play' : screen;
    const hash = screen === 'library' ? '#/' : `#/${path}${id ? `/${id}` : ''}${extra ? `/${extra}` : ''}`;
    if (location.hash === hash) void show(screen, id, extra);
    else location.hash = hash;
  }

  /** The screens visited, oldest first, for Android's Back button: Back goes to the one before. */
  const visited: string[] = [];
  function route() {
    const hash = location.hash || '#/';
    if (visited.at(-2) === hash) visited.pop();
    else if (visited.at(-1) !== hash) visited.push(hash);
    const [, screen = '', id, extra] = location.hash.split('/');
    const known: Record<string, Screen> = { '': 'library', piece: 'piece', play: 'practice', check: 'check', settings: 'settings', shared: 'shared', who: 'who' };
    void show(known[screen] ?? 'library', id, extra);
  }
  window.addEventListener('hashchange', route);

  /**
   * Android's Back button: close what's open (a panel, a check), else pause the music, else go back a screen. On
   * Your pieces, the app goes into the background, keeping its place, rather than closing.
   */
  function back() {
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
    if (open) {
      // As the Escape key would: its own cancel handling runs first.
      if (open.dispatchEvent(new Event('cancel', { cancelable: true }))) open.close();
      return;
    }
    if (practice.busy) {
      practice.pause();
      return;
    }
    const home = (location.hash || '#/') === '#/';
    if (visited.length > 1) history.back();
    else if (!home) go('library');
    else void NativeApp.minimizeApp();
  }
  if (Capacitor.isNativePlatform()) void NativeApp.addListener('backButton', back);

  // ---- library -------------------------------------------------------------------------

  async function renderLibrary() {
    const pieces = await library.list();
    // Come back to: a piece with stars still to win, and a learnt one to keep fresh, once each has been left a while.
    const back = suggestions(pieces);
    $('comeBack').hidden = !back.length;
    $('comeBackList').innerHTML = back
      .map((s) => {
        const words = suggestionWords(s);
        return `<li><a href="#/piece/${esc(s.summary.piece.id)}" data-kind="${s.kind}"><span class="icon" aria-hidden="true">${s.kind === 'stars' ? '⭐' : '🔁'}</span><strong>${esc(s.summary.piece.title)}</strong><span class="muted">${esc(words.title)} · ${esc(words.detail)}</span></a></li>`;
      })
      .join('');
    $('pieces').innerHTML = pieces
      .map(({ piece, best, sessions, lastPractised, stars }) => {
        const facts = [piece.composer, `${piece.bars} bars`, lastPractised ? `practised ${timeAgo(lastPractised)}` : 'not practised yet'].filter(Boolean);
        return `<li class="piece" data-id="${esc(piece.id)}">
          <a class="open" href="#/piece/${esc(piece.id)}"><strong>${esc(piece.title)}</strong><span class="muted">${esc(facts.join(' · '))}</span></a>
          ${stars ? `<span class="best" title="${stars.earned} of ${stars.total} stars, over ${sessions} run${sessions === 1 ? '' : 's'}"><i aria-hidden="true">★</i> ${stars.earned}/${stars.total}</span>` : best !== undefined && prefs.showScores ? `<span class="best" title="Best of ${sessions} run${sessions === 1 ? '' : 's'}">${best}%</span>` : ''}
          <div class="pieceActions"><a href="#/check/${esc(piece.id)}">Check</a><button type="button" data-remove="${esc(piece.id)}">Remove</button></div>
        </li>`;
      })
      .join('');
  }

  $('pieces').addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-remove]');
    if (!button) return;
    const id = button.dataset.remove!;
    if (button.dataset.sure !== 'yes') {
      button.dataset.sure = 'yes';
      button.textContent = 'Tap again to remove';
      setTimeout(() => {
        button.dataset.sure = '';
        button.textContent = 'Remove';
      }, 4000);
      return;
    }
    await library.remove(id);
    void renderLibrary();
  });

  async function addFile(file: File) {
    $('addError').hidden = true;
    try {
      const { fileName, data } = await readPieceFile(file);
      const { piece } = await library.add(fileName, data);
      go('check', piece.id);
    } catch (error) {
      fail(error);
    }
  }

  function fail(error: unknown) {
    go('library');
    $('addError').textContent = error instanceof ScoreParseError ? error.message : `That file could not be opened: ${(error as Error)?.message ?? error}`;
    $('addError').hidden = false;
  }

  for (const id of ['addFile', 'addFile2']) {
    $<HTMLInputElement>(id).addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (file) void addFile(file);
    });
  }

  // ---- the import check ---------------------------------------------------------------

  const doctor = $('doctor');
  const checkedId = () => location.hash.split('/')[2];
  doctor.addEventListener('practise', () => go('piece', checkedId()));
  doctor.addEventListener('choose-file', () => $('addFile2').click());
  doctor.addEventListener('bar', (e) => {
    const { measureIndex, action } = (e as CustomEvent<BarRequest>).detail;
    go('practice', checkedId(), `${action}-${measureIndex}`);
  });

  // ---- settings ------------------------------------------------------------------------

  function renderSettings() {
    showInputParts();
    renderPupilSettings();
    void pianoConnect.refresh();
    $<HTMLSelectElement>('theme').value = prefs.theme;
    $<HTMLSelectElement>('wrongNotes').value = prefs.wrongNotes;
    $<HTMLSelectElement>('waitInTime').value = prefs.waitInTime;
    $<HTMLInputElement>('waitInCopy').checked = prefs.waitInCopy;
    $<HTMLSelectElement>('loopSpeedUp').value = prefs.loopSpeedUp;
    $('noteNamesHint').hidden = !!prefs.noteNamesChosen;
    $<HTMLSelectElement>('set-sheetLayout').value = prefs.sheetLayout;
    for (const key of LOOK_KEYS) $<HTMLInputElement>(`set-${key}`).checked = prefs.look[key];
    showSuggestChoice();
    $('timingSummary').textContent = timingWords();
    $<HTMLButtonElement>('checkTiming').hidden = !nowDevice();
    $('deviceTimings').innerHTML = savedDevices(prefs.deviceTimings)
      .map(
        (t) => `<li><span><b>${esc(t.name)}</b><span class="muted">${t.kind === 'piano' ? 'Piano' : 'Microphone'}, ${ms(t.seconds)} behind, checked ${esc(timeAgo(t.at))}</span></span>
          <button type="button" data-forget="${esc(t.key)}">Forget</button></li>`,
      )
      .join('');
    const check = prefs.micCheck;
    $('micCheckLast').textContent = check ? `Last checked ${timeAgo(check.at)} with ${check.micLabel}.` : 'Not checked yet.';
    $('micCheckReset').hidden = !check;
    $('syncAuto').hidden = !prefs.soundDelay;
  }

  /** Where the timing stands, in a line: "Sound: lined up, 180 ms late · Roland FP-10: 35 ms late". */
  function timingWords(): string {
    const sync = prefs.soundDelay;
    const reported = audio.reportedDelay;
    const sound = sync ? `Sound: lined up, ${ms(sync.seconds)} late` : `Sound: not lined up yet${reported > 0 ? ` (the tablet says ${ms(reported)})` : ''}`;
    const device = nowDevice();
    if (!device) return listening.mode === 'keys' ? `${sound} · Screen keys: nothing more to check` : `${sound} · Piano: connect it (or choose the microphone) under Input to check it`;
    const own = prefs.deviceTimings[deviceKey(device)];
    const name = device.kind === 'piano' ? device.name : 'Microphone';
    return `${sound} · ${name}: ${own ? `${ms(own.seconds)} late, checked ${timeAgo(own.at)}` : 'not checked yet'}`;
  }

  /** The timing check: line up the sound, then (with a piano or microphone) the eight clicks. */
  async function timingCheck(steps: Array<'sound' | 'input'> = ['sound', 'input']) {
    if (steps.includes('sound')) {
      $('timingResult').textContent = 'First, the sound…';
      if (!(await lineUpSound())) {
        $('timingResult').textContent = '';
        return;
      }
    }
    if (steps.includes('input') && nowDevice()) await checkInputTiming();
    else $('timingResult').textContent = 'Done.';
    renderSettings();
  }

  /** Line up the sound and the picture, and keep what was found for this tablet. True if it was saved. */
  async function lineUpSound(): Promise<boolean> {
    const seconds = await lineUp(audio.soundDelay);
    if (seconds === null) return false;
    prefs = await library.savePrefs({ soundDelay: { seconds, reported: audio.reportedDelay, at: Date.now() }, soundDelayDeclined: false });
    audio.soundDelaySet = seconds;
    renderSettings();
    offerLineUp();
    applyDeviceTiming();
    return true;
  }

  /**
   * Offer to line up the sound and the picture: once on a tablet never lined up (until "Not now"), and again if the
   * delay the tablet reports has changed a lot since (headphones or a Bluetooth speaker, most likely).
   */
  function offerLineUp() {
    const sync = prefs.soundDelay;
    const changed = !!sync && audio.ctx !== null && Math.abs(audio.reportedDelay - sync.reported) > 0.06;
    const offer = $('timingAsk').hidden && (changed || (!sync && !prefs.soundDelayDeclined));
    $('syncAsk').hidden = !offer;
    if (offer)
      $('syncAskText').textContent = changed
        ? 'The sound seems to be going somewhere else now (headphones or a speaker?). Line up the sound and the place marker again: about 20 seconds.'
        : 'Does the orange place marker look a little ahead of the music? Line them up once on this tablet: about 20 seconds.';
  }
  listening.onStatus(() => offerLineUp());
  $('syncAskYes').addEventListener('click', () => {
    $('syncAsk').hidden = true;
    openTimingCard();
    void timingCheck();
  });
  $('syncAskNo').addEventListener('click', async () => {
    $('syncAsk').hidden = true;
    prefs = await library.savePrefs({ soundDelayDeclined: true });
  });
  $('syncStart').addEventListener('click', () => void timingCheck(['sound']));
  $('timingStart').addEventListener('click', () => void timingCheck());

  // Battery: the sound engine rests when silent, unless the music is playing or the microphone is listening.
  audio.keepRunning = () => practice.busy || listening.mode === 'mic';
  // Left alone on the piano: sleep after ten minutes, letting go of the piano (for the other tablets), the
  // microphone and the sound, and dimming the screen. A tap wakes it and takes the piano back.
  const sleeper = watchSleep({
    busy: () => practice.busy,
    sleep: async () => {
      practice.pause();
      const mic = listening.mode === 'mic';
      if (mic) await listening.set('off');
      const bt = pianoConnect.bluetooth;
      const piano = !!bt?.piano && bt.state === 'connected' && !bt.released;
      $('sleepText').textContent = piano ? `Tap the screen to wake. ${bt.piano!.name} has been let go, for the other tablets.` : 'Tap the screen to wake.';
      if (piano) await pianoConnect.letGo().catch(() => undefined);
      void audio.ctx?.suspend();
      return async () => {
        if (mic) await listening.set('mic');
        if (piano) await pianoConnect.connectAgain().catch(() => undefined);
      };
    },
  });
  listening.onNote(() => sleeper.noted());
  $('syncAuto').addEventListener('click', async () => {
    prefs = await library.savePrefs({ soundDelay: null });
    audio.soundDelaySet = null;
    applyDeviceTiming();
    renderSettings();
  });
  const ms = (s: number) => `${Math.round(s * 1000)} ms`;

  $<HTMLSelectElement>('theme').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ theme: (e.target as HTMLSelectElement).value as Prefs['theme'] });
    applyTheme(prefs.theme);
    practice.setPrefs(prefs);
  });
  for (const id of ['sheetLayout', 'set-sheetLayout']) {
    $<HTMLSelectElement>(id).value = prefs.sheetLayout;
    $<HTMLSelectElement>(id).addEventListener('change', async (e) => {
      prefs = await library.savePrefs({ sheetLayout: (e.target as HTMLSelectElement).value as Prefs['sheetLayout'] });
      for (const other of ['sheetLayout', 'set-sheetLayout']) $<HTMLSelectElement>(other).value = prefs.sheetLayout;
      practice.setPrefs(prefs);
    });
  }
  // KeyQuest: the button (a parent can hide it), and what KeyQuest needs to know when it opens.
  function showKeyquestLink() {
    $('toKeyquest').hidden = !prefs.keyquest;
  }
  showKeyquestLink();
  $('toKeyquest').addEventListener('click', () => {
    // The timing too: KeyQuest uses PianOMG's timing check, not one of its own.
    const device = nowDevice();
    const input = device ? timingFor(device, prefs.deviceTimings, prefs.latency, { now: audio.soundDelay, reported: audio.reportedDelay }) : 0;
    const checked = !!prefs.soundDelay && (!device || !!prefs.deviceTimings[deviceKey(device)]);
    writeShared({ pupils: prefs.pupils.map((p) => ({ id: p.id, name: p.name })), current: prefs.pupil, input: prefs.listening, timing: { seconds: input + audio.soundDelay, checked } });
  });
  $<HTMLInputElement>('set-keyquest').checked = prefs.keyquest;
  $<HTMLInputElement>('set-keyquest').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ keyquest: (e.target as HTMLInputElement).checked });
    showKeyquestLink();
  });
  $<HTMLInputElement>('set-showScores').checked = prefs.showScores;
  $<HTMLInputElement>('set-showScores').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ showScores: (e.target as HTMLInputElement).checked });
    practice.setPrefs(prefs);
  });
  $<HTMLSelectElement>('waitInTime').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ waitInTime: (e.target as HTMLSelectElement).value as Prefs['waitInTime'] });
    practice.setPrefs(prefs);
  });
  $<HTMLSelectElement>('loopSpeedUp').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ loopSpeedUp: (e.target as HTMLSelectElement).value as Prefs['loopSpeedUp'] });
    practice.setPrefs(prefs);
  });
  $<HTMLInputElement>('waitInCopy').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ waitInCopy: (e.target as HTMLInputElement).checked });
    practice.setPrefs(prefs);
  });
  $<HTMLSelectElement>('wrongNotes').addEventListener('change', async (e) => {
    prefs = await library.savePrefs({ wrongNotes: (e.target as HTMLSelectElement).value as Prefs['wrongNotes'], wrongNotesChosen: true });
    practice.setPrefs(prefs);
  });
  /** Suggesting missing fingers only means something while finger numbers are shown. */
  function showSuggestChoice() {
    for (const id of ['set-suggestFingers', 'suggestFingers']) $<HTMLInputElement>(id).disabled = !prefs.look.fingering;
  }
  for (const key of LOOK_KEYS) {
    for (const id of [`set-${key}`, key]) {
      $<HTMLInputElement>(id).checked = prefs.look[key];
      $<HTMLInputElement>(id).addEventListener('change', async (e) => {
        const look = { ...prefs.look, [key]: (e.target as HTMLInputElement).checked };
        // Note names follow the learning style (on in Casual) until chosen either way.
        prefs = await library.savePrefs({ look, ...(key === 'noteNames' ? { noteNamesChosen: true } : {}) });
        $('noteNamesHint').hidden = !!prefs.noteNamesChosen;
        for (const other of [`set-${key}`, key]) $<HTMLInputElement>(other).checked = look[key];
        showSuggestChoice();
        practice.setPrefs(prefs);
      });
    }
  }

  // Middle C presses Start, Next or Carry on, so hands can stay on the keys.
  middleCPresses(listening, () => practice.busy);

  // The last notes heard, on the settings screen, to test the piano or microphone.
  const lastHeard: string[] = [];
  listening.onNote((note: HeardNote) => {
    if (note.type !== 'on') return;
    lastHeard.unshift(`${noteName(note.midi)}${Math.floor(note.midi / 12) - 1}${note.confidence < 0.99 ? ` (${Math.round(note.confidence * 100)}%)` : ''}`);
    lastHeard.length = Math.min(lastHeard.length, 8);
    $('heard').textContent = lastHeard.join('  ');
  });

  // Microphone check: the room, the app's own sounds, then middle C on eight clicks.
  let checking = false;
  $('micCheckStart').addEventListener('click', async () => {
    if (checking) return;
    if (!ListeningSwitch.micSupported) {
      $('micCheckStep').textContent = 'This browser can’t use a microphone.';
      return;
    }
    checking = true;
    const button = $<HTMLButtonElement>('micCheckStart');
    button.disabled = true;
    $('micCheckResult').innerHTML = '';
    audio.ensure();
    timingBusy = true;
    try {
      const result = await runMicCheck(listening, (p) => ($('micCheckStep').textContent = p.text));
      if ('error' in result) {
        $('micCheckStep').textContent = result.error;
        return;
      }
      prefs = await library.savePrefs({ listening: 'mic', micCheck: result.check });
      if (result.latency !== null) await saveTiming(nowDevice(), 'mic', result.latency);
      for (const id of ['listening', 'listeningSetting']) ($(id) as HTMLElement & { value: string }).value = 'mic';
      showInputParts();
      $('micCheckStep').textContent = 'Done. Here is what the app found:';
      $('micCheckResult').innerHTML = result.lines.map((line) => `<li>${esc(line)}</li>`).join('');
      renderSettings();
    } finally {
      timingBusy = false;
      applyDeviceTiming();
      checking = false;
      button.disabled = false;
      button.textContent = 'Check again';
    }
  });

  $('micCheckReset').addEventListener('click', async () => {
    prefs = await library.savePrefs({ micCheck: null });
    await listening.useCalibration(null);
    $('micCheckStep').textContent = 'The microphone is back to its usual settings.';
    $('micCheckResult').innerHTML = '';
    renderSettings();
  });

  // Timing check: eight clicks; the learner plays any note on each. The typical gap is the input's delay.
  /** Open the timing check in Settings (it is under Advanced). */
  function openTimingCard() {
    go('settings');
    $<HTMLDetailsElement>('advanced').open = true;
    requestAnimationFrame(() => $('timingCard').scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  // KeyQuest's Settings send pupils here for the timing check.
  if (new URLSearchParams(location.search).has('timing')) requestAnimationFrame(() => openTimingCard());

  $('checkTiming').addEventListener('click', () => void timingCheck(['input']));

  /** The eight clicks: how late this piano or microphone is, kept for it. */
  async function checkInputTiming() {
    const input = listening.mode === 'mic' ? 'mic' : listening.mode === 'piano' ? 'piano' : null;
    if (!input) {
      $('timingResult').textContent = 'Choose Digital piano (MIDI) or Microphone under Input first, then check the timing.';
      return;
    }
    if (timingBusy) return;
    // Measure without the current correction, then save the new one for this piano or microphone.
    const device = nowDevice();
    timingBusy = true;
    let value: number | null = null;
    try {
      await listening.set(input);
      listening.setLatency(input, 0);
      $('timingResult').textContent = `Play any note on each click${device ? ` on ${deviceWords(device)}` : ''}…`;
      const { taps } = await clickTest(listening);
      const latency = estimateLatency(taps.clicks, taps.times);
      if (latency !== null) value = Math.max(0, latency);
    } finally {
      timingBusy = false;
    }
    if (value === null) {
      applyDeviceTiming();
      $('timingResult').textContent = 'Not enough notes were heard on the clicks. Try again, playing one note on each click.';
      return;
    }
    await saveTiming(device, input, value);
    applyDeviceTiming();
    $('timingResult').textContent = `Done. ${device ? (device.kind === 'piano' ? device.name : 'The microphone') : `Your ${input === 'mic' ? 'microphone' : 'digital piano'}`} is ${ms(value)} behind, and the app now allows for it.`;
    renderSettings();
  }

  $('resetData').addEventListener('click', async (e) => {
    const button = e.target as HTMLButtonElement;
    if (button.dataset.sure !== 'yes') {
      button.dataset.sure = 'yes';
      button.textContent = 'Tap again to delete everything';
      return;
    }
    for (const { piece } of await library.list()) await library.remove(piece.id);
    await store.put('prefs', 'builtInsSeen', []);
    await library.ensureBuiltIns();
    button.dataset.sure = '';
    button.textContent = 'Remove all pieces and results';
    go('library');
  });

  // ---- who's practising -------------------------------------------------------------------

  /** Where to go once a pupil is picked: back where the app was, or the pieces. */
  let afterWho = '#/';

  /** The pupil's name in the header; tapping it goes back to "Who's practising?". */
  function showPupil() {
    const chip = $('pupilChip');
    const pupil = prefs.pupils.find((p) => p.id === prefs.pupil);
    chip.hidden = !pupil || document.body.dataset.screen === 'who';
    chip.textContent = pupil?.name ?? '';
    chip.setAttribute('aria-label', pupil ? `${pupil.name} is practising. Switch pupil` : '');
    practice.pupilName = pupil?.name ?? null;
  }

  function renderWho() {
    const current = prefs.pupil;
    const first = prefs.pupils.length === 0;
    // The very first time, the app asks for a name before anything else.
    $('whoTitle').textContent = first ? 'Welcome! What’s your name?' : 'Who’s practising?';
    $('whoAbout').textContent = first
      ? 'PianOMG will talk to you by it, and keep your stars and progress. More pupils can be added later.'
      : 'Tap your name. Each pupil keeps their own stars and progress, on this device only.';
    $('pupilNameLabel').textContent = first ? 'Your name' : 'Add a pupil';
    $('whoLater').hidden = !first;
    $('pupilList').innerHTML = prefs.pupils
      .map((p) => `<li><button type="button" data-pupil="${esc(p.id)}" aria-current="${p.id === current}">${esc(p.name)}</button></li>`)
      .join('');
    $<HTMLInputElement>('pupilName').value = '';
  }

  async function pickPupil(id: string) {
    await library.choosePupil(id);
    prefs = await library.prefs();
    showPupil();
    const next = afterWho;
    afterWho = '#/';
    location.hash = next;
  }

  $('pupilList').addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-pupil]');
    if (button) void pickPupil(button.dataset.pupil!);
  });
  $('addPupil').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $<HTMLInputElement>('pupilName').value.trim();
    if (!name) return $<HTMLInputElement>('pupilName').focus();
    const pupil = await library.addPupil(name);
    prefs = await library.prefs();
    await pickPupil(pupil.id);
  });
  // Coming back to "Who's practising?" from a piece returns to that piece.
  $('pupilChip').addEventListener('click', () => {
    if (!location.hash.startsWith('#/who')) afterWho = location.hash || '#/';
  });

  /** The pupils in Settings, each with Remove (tap twice: their stars go too). */
  function renderPupilSettings() {
    $('pupilSettings').innerHTML = prefs.pupils.length
      ? prefs.pupils.map((p) => `<li><b>${esc(p.name)}</b><button type="button" data-remove-pupil="${esc(p.id)}">Remove</button></li>`).join('')
      : '<li class="muted">Nobody added yet.</li>';
  }
  $('pupilSettings').addEventListener('click', async (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-remove-pupil]');
    if (!button) return;
    if (button.dataset.sure !== 'yes') {
      button.dataset.sure = 'yes';
      button.textContent = 'Tap again: their stars go too';
      return;
    }
    await library.removePupil(button.dataset.removePupil!);
    prefs = await library.prefs();
    showPupil();
    renderPupilSettings();
  });

  $('whoLater').addEventListener('click', () => {
    const next = afterWho;
    afterWho = '#/';
    location.hash = next;
  });

  // The app asks for a name when it first opens (and each time until one is given), and asks
  // who's practising each time it opens once there is more than one pupil.
  if (prefs.pupils.length !== 1 && !location.hash.startsWith('#/who') && !backFromKeyquest) {
    afterWho = location.hash || '#/';
    location.hash = '#/who';
  } else route();
}

function applyTheme(theme: Prefs['theme']) {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

void start().catch((error) => {
  document.body.insertAdjacentHTML('afterbegin', `<p class="err band">The app could not start: ${esc(String((error as Error)?.message ?? error))}</p>`);
});

export type { PieceRecord };

// Settings > Advanced: the playback check, kept on across visits until turned off.
{
  const box = document.getElementById('timingCheck') as HTMLInputElement | null;
  if (box) {
    box.checked = timingCheckOn();
    box.addEventListener('change', () => setTimingCheck(box.checked));
  }
  document.getElementById('copyTimingCheck')?.addEventListener('click', async () => {
    const status = $('timingCheckStatus');
    const text = timingCheckText();
    if (!text) {
      status.textContent = 'Turn it on and play a piece first.';
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied.';
    } catch {
      status.textContent = 'Couldn’t copy: take a screenshot instead.';
    }
  });
  if (timingCheckOn()) startTimingCheck();
}
