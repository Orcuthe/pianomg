import {
  DRILL_STYLES,
  DeckError,
  DrillSession,
  NOTE_SETS,
  StatsBook,
  parseDeck,
  parseNote,
  type DrillItem,
  type DrillNote,
  type DrillStyleName,
  type NoteSetName,
} from '@pianomg/drill-engine';
import { MicInput, fitRoom } from '@pianomg/mic-input';
import { ComputerKeyboard, MidiInput, ScreenKeyboard, type NoteEvent } from '@pianomg/midi-input';
import { nativeMidiAccess, nativeMidiAvailable, type NativeMidiAccess } from '@pianomg/native-midi';
import { KeyStrip } from './keys.js';
import { KeySound } from './sound.js';
import { GrandStave } from './stave.js';
import { SET_NAMES, STYLE_TEXT, debrief, keyName, readinessText } from './text.js';

const STORE = 'pianomg-drill-lab';
type InputChoice = 'screen' | 'midi' | 'mic';
interface Saved {
  stats?: unknown;
  set?: string;
  style?: string;
  deck?: string;
  input?: InputChoice;
  landmarks?: boolean;
  /** From the room check: how sudden a sound must be to count as a key, in this room. */
  roomThreshold?: number;
  micStrict?: boolean;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const now = () => performance.now() / 1000;

function load(): Saved {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Saved;
  } catch {
    return {};
  }
}
const saved = load();
const stats = StatsBook.fromJSON(saved.stats);
function save() {
  const data: Saved = {
    stats,
    set: setSelect.value,
    style: styleSelect.value,
    deck: deckText.value,
    input: inputSelect.value as InputChoice,
    landmarks: landmarksBox.checked,
    roomThreshold,
    micStrict: micStrictBox.checked,
  };
  try {
    localStorage.setItem(STORE, JSON.stringify(data));
  } catch {
    // Private browsing or full storage: the drill still works, it just isn't remembered.
  }
}

// ---- Set-up screen ----
const setSelect = $<HTMLSelectElement>('set');
const styleSelect = $<HTMLSelectElement>('style');
const deckText = $<HTMLTextAreaElement>('deck');
const inputSelect = $<HTMLSelectElement>('input');
const landmarksBox = $<HTMLInputElement>('landmarks');
const micStrictBox = $<HTMLInputElement>('micStrict');
let roomThreshold = saved.roomThreshold;
const readiness = $('readiness');
const setupError = $('setupError');

for (const [value, label] of Object.entries(SET_NAMES)) setSelect.add(new Option(label, value));
setSelect.add(new Option('My notes (type them below)', 'deck'));
for (const [value, { name }] of Object.entries(STYLE_TEXT)) styleSelect.add(new Option(name, value));
setSelect.value = saved.set && (saved.set in NOTE_SETS || saved.set === 'deck') ? saved.set : 'landmarks';
styleSelect.value = saved.style && saved.style in DRILL_STYLES ? saved.style : 'accuracy';
deckText.value = saved.deck ?? 'bass:G2 A2 B2 C3 D3';
inputSelect.value = saved.input ?? 'screen';
landmarksBox.checked = saved.landmarks ?? true;
micStrictBox.checked = saved.micStrict ?? false;

function chosenPool(): DrillNote[] {
  if (setSelect.value === 'deck') return parseDeck(deckText.value).notes;
  return NOTE_SETS[setSelect.value as NoteSetName]();
}

function refreshSetup() {
  $('deckRow').hidden = setSelect.value !== 'deck';
  $('micRow').hidden = inputSelect.value !== 'mic';
  const onMic = inputSelect.value === 'mic' && styleSelect.value === 'octaves';
  $('styleAbout').textContent =
    STYLE_TEXT[styleSelect.value as DrillStyleName].about +
    (onMic ? ' Best on a digital piano: the microphone sometimes hears a note an octave out.' : '');
  setupError.textContent = '';
  try {
    const pool = chosenPool();
    readiness.textContent = readinessText(stats.readiness(pool), pool.length);
  } catch (error) {
    readiness.textContent = '';
    if (error instanceof DeckError) setupError.textContent = error.message;
  }
}
for (const el of [setSelect, styleSelect, deckText, landmarksBox, micStrictBox]) el.addEventListener('input', () => (refreshSetup(), save()));
refreshSetup();

$('clearRecord').addEventListener('click', () => {
  if (!confirmClear()) return;
  stats.clear();
  save();
  refreshSetup();
});
function confirmClear(): boolean {
  const button = $('clearRecord');
  if (button.dataset.armed) {
    delete button.dataset.armed;
    button.textContent = 'Clear my record';
    return true;
  }
  button.dataset.armed = '1';
  button.textContent = 'Tap again to clear';
  setTimeout(() => {
    delete button.dataset.armed;
    button.textContent = 'Clear my record';
  }, 3000);
  return false;
}

// ---- Inputs ----
const strip = new KeyStrip($<HTMLCanvasElement>('keys'));
const screenKeys = new ScreenKeyboard($('keys'), (x, y) => strip.keyAt(x, y));
const computerKeys = new ComputerKeyboard(window, { octaveStart: 60 });
let midi: MidiInput | null = null;
let nativeMidi: NativeMidiAccess | null = null;
let mic: MicInput | null = null;
const inputStatus = $('inputStatus');

function heard(note: NoteEvent | { type: 'on'; midi: number; time: number; source: string; confidence: number }) {
  if (note.type === 'on') $('heard').textContent = `Heard: ${keyName(note.midi)}`;
  drill?.heard(note);
}
// Tapped and typed keys make a piano sound, except while the microphone listens (it would hear it).
const sound = new KeySound();
function sounded(note: NoteEvent) {
  if (!mic) {
    if (note.type === 'on') sound.press(note.midi, note.velocity);
    else sound.release(note.midi);
  }
  heard(note);
}
screenKeys.on('note', sounded);
computerKeys.on('note', sounded);

async function connectInput(): Promise<void> {
  const choice = inputSelect.value as InputChoice;
  inputStatus.textContent = '';
  if (choice !== 'midi' && midi) {
    midi.dispose();
    midi = null;
    void nativeMidi?.close();
    nativeMidi = null;
  }
  if (choice !== 'mic' && mic) {
    mic.stop();
    mic = null;
  }
  try {
    if (choice === 'midi' && !midi) {
      // In the Android app, the WebView has no Web MIDI: the native plug-in stands in for it.
      if (nativeMidiAvailable()) {
        nativeMidi = await nativeMidiAccess();
        midi = MidiInput.fromAccess(nativeMidi);
      } else {
        midi = await MidiInput.request();
      }
      midi.on('note', heard);
      const show = () => {
        const names = midi?.devices.filter((d) => d.connected).map((d) => d.name) ?? [];
        inputStatus.textContent = names.length ? `Piano: ${names.join(', ')}` : 'No piano found yet. Plug it in by USB or pair it by Bluetooth.';
      };
      midi.on('devicechange', show);
      show();
    }
    if (choice === 'mic' && !mic) {
      // `confirm`: a note must still be ringing at a steady pitch a moment later, as a piano string
      // is, so knocks, claps and voices aren't taken for notes.
      mic = await MicInput.request({ confirm: true });
      if (roomThreshold) mic.calibrate({ onsetThreshold: roomThreshold, echo: null });
      mic.on('note', heard);
      inputStatus.textContent = `Listening with ${mic.label}. Play one note at a time.`;
    }
    if (choice === 'screen') inputStatus.textContent = 'Tap the keyboard, or use the letter keys: A S D F G H J K from middle C.';
  } catch (error) {
    inputStatus.textContent = (error as Error).message;
  }
}
inputSelect.addEventListener('change', () => {
  save();
  refreshSetup();
  void connectInput();
});

$('roomCheck').addEventListener('click', async () => {
  const status = $('roomStatus');
  const button = $<HTMLButtonElement>('roomCheck');
  await connectInput();
  if (!mic) return;
  button.disabled = true;
  status.textContent = 'Listening to the room. Please keep quiet for three seconds…';
  try {
    const recording = await mic.record(3);
    const { onsetThreshold, noise } = fitRoom(recording.mic, recording.sampleRate, { confirm: true });
    roomThreshold = onsetThreshold;
    mic.calibrate({ onsetThreshold, echo: null });
    save();
    status.textContent =
      onsetThreshold <= 1
        ? 'Done: a quiet room. Play notes firmly and one at a time.'
        : onsetThreshold < 3
          ? 'Done: some background noise, so soft notes need a little more force.'
          : `Done, but it's noisy here${noise > 0.2 ? ' (loud background sound)' : ''}. A quieter room, or a digital piano, will work better.`;
  } catch (error) {
    status.textContent = (error as Error).message;
  } finally {
    button.disabled = false;
  }
});
if (inputSelect.value === 'screen') void connectInput();
else inputStatus.textContent = 'Press Start to connect.';

// ---- The drill ----
const stave = new GrandStave($('stave'));
const feedback = $('feedback');
const heat = $('heat');
const heatFill = $('heatFill');
let drill: DrillSession | null = null;
let view: { item: DrillItem | null; noteIndex: number; wrong: DrillNote | null; reveal: boolean } = { item: null, noteIndex: 0, wrong: null, reveal: false };
let pending: ReturnType<typeof setTimeout> | undefined;
let lastPool: DrillNote[] = [];

function draw() {
  stave.render({ ...view, landmarks: landmarksBox.checked });
}

function show(screen: 'setup' | 'drill' | 'done') {
  document.body.dataset.screen = screen;
  if (screen === 'drill') {
    draw();
    strip.draw();
  }
}

function say(text: string, tone: 'good' | 'bad' | 'plain' = 'plain') {
  feedback.textContent = text;
  feedback.dataset.tone = tone;
}

function startDrill(pool: DrillNote[], style: DrillStyleName) {
  clearTimeout(pending);
  lastPool = pool;
  strip.fit(pool.map((n) => n.pitch.midi));
  const total = DRILL_STYLES[style].end.items;
  const settings = DRILL_STYLES[style];
  const judge = micStrictBox.checked ? { ...settings.judge, micOctave: 'strict' as const } : settings.judge;
  drill = new DrillSession({ ...settings, judge, pool, stats });
  const d = drill;
  $('drillTitle').textContent = STYLE_TEXT[style].name;

  d.on('prompt', ({ item, index, limit }) => {
    view = { item, noteIndex: 0, wrong: null, reveal: false };
    strip.clear();
    draw();
    mic?.expect(item.notes.map((n) => n.pitch.midi));
    $('progress').textContent = `${index + 1} of ${total}`;
    heat.hidden = limit === null;
    say(item.notes.length > 1 ? (item.shape === 'chord' ? 'Play these together.' : 'Play these left to right.') : '');
  });
  d.on('hit', ({ item, noteIndex, note }) => {
    strip.mark(note.pitch.midi, 'right');
    view.wrong = null;
    view.noteIndex = item.shape === 'chord' ? item.notes.length : noteIndex + 1;
    draw();
    if (view.noteIndex < item.notes.length) mic?.expect([item.notes[view.noteIndex]!.pitch.midi]);
  });
  d.on('wrong', (w) => {
    strip.mark(w.midi, 'wrong');
    view.wrong = parseNote(w.played);
    draw();
    say(w.retriesLeft > 0 ? `That was ${w.played}. Try again.` : `That was ${w.played}.`, 'bad');
  });
  d.on('fizzle', () => say('Too quick! Read the note first, then play.', 'bad'));
  d.on('itemDone', (r) => {
    const reveal = r.outcome === 'missed' || r.outcome === 'timeout';
    if (reveal) {
      view.reveal = true;
      view.wrong = null;
      for (const n of r.notes) if (!n.correct) strip.mark(n.note.pitch.midi, 'answer');
      draw();
    }
    const reaction = r.notes[r.notes.length - 1]?.reaction;
    const lines: Record<typeof r.outcome, string> = {
      clean: reaction !== null && reaction !== undefined && r.notes.length === 1 ? `Yes! ${reaction.toFixed(1)} s` : 'Yes!',
      recovered: 'Found it.',
      missed: 'Here it is, in green.',
      timeout: 'Out of time. Here it is, in green.',
    };
    say(lines[r.outcome], r.outcome === 'clean' || r.outcome === 'recovered' ? 'good' : 'bad');
    heat.hidden = true;
    pending = setTimeout(() => d.next(now()), r.outcome === 'clean' ? 700 : 1600);
  });
  d.on('finished', (summary) => {
    save();
    $('debrief').replaceChildren(...debrief(summary).map((line) => Object.assign(document.createElement('li'), { textContent: line })));
    const review = $('review');
    review.hidden = summary.reviewQueue.length < 2;
    review.onclick = () => startDrill(summary.reviewQueue, 'accuracy');
    show('done');
  });

  show('drill');
  d.start(now());
}

function frame() {
  if (drill?.state === 'asking') {
    drill.tick(now());
    const left = drill.timeLeft(now());
    const limit = drill.asking?.limit;
    if (left !== null && limit) {
      const share = left / limit;
      heatFill.style.width = `${share * 100}%`;
      heatFill.dataset.cool = share < 0.33 ? '1' : '';
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

$('start').addEventListener('click', async () => {
  let pool: DrillNote[];
  try {
    pool = chosenPool();
  } catch (error) {
    setupError.textContent = (error as Error).message;
    return;
  }
  save();
  await connectInput();
  startDrill(pool, styleSelect.value as DrillStyleName);
});
$('stop').addEventListener('click', () => {
  clearTimeout(pending);
  drill?.finish(now());
});
$('again').addEventListener('click', () => startDrill(lastPool, styleSelect.value as DrillStyleName));
$('change').addEventListener('click', () => {
  refreshSetup();
  show('setup');
});
addEventListener('resize', () => {
  if (document.body.dataset.screen === 'drill') {
    draw();
    strip.draw();
  }
});

// The music font is built in, but the browser loads it asynchronously: wait before the first drawing.
void document.fonts?.load('30px Bravura').then(() => document.body.dataset.screen === 'drill' && draw());
show('setup');
