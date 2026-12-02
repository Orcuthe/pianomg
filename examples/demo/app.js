// PianOMG demo: every package so far in one page.
//   score-model (1) reads the file, practice-player (2) plays it, score-view (3) draws the sheet music,
//   piano-roll (4) draws falling notes and the keyboard, practice-controls (5) are the buttons,
//   midi-input (6) hears a digital piano, the computer keyboard or taps, and
//   performance-matcher (7) runs Wait mode, Play along scoring and the report.
// Built into a single HTML file by build.mjs.
import { loadScore, ScoreParseError } from '../../packages/score-model/dist/index.js';
import { PracticePlayer, MetronomeClick } from '../../packages/practice-player/dist/index.js';
import { ScoreView } from '../../packages/score-view/dist/index.js';
import { PianoRoll, colorsFromCss } from '../../packages/piano-roll/dist/index.js';
import { defineControls } from '../../packages/practice-controls/dist/index.js';
import { ComputerKeyboard, MidiInput, ScreenKeyboard } from '../../packages/midi-input/dist/index.js';
import { WaitMode, FlowScorer, playerTimeline, waitReport, flowReport } from '../../packages/performance-matcher/dist/index.js';
import odeToJoy from './ode-to-joy.musicxml';
import testPiece from './test-piece.musicxml';

defineControls();

const PIECES = {
  ode: { label: 'Ode to Joy (Beethoven)', data: odeToJoy },
  test: { label: 'Test piece (has a deliberate mistake in bar 3)', data: testPiece },
};

// ---- a simple synthesised piano, so the demo needs no sample files -------------------
class SynthPiano {
  constructor(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.32;
    const comp = ctx.createDynamicsCompressor();
    this.out.connect(comp).connect(ctx.destination);
    this.voices = new Set();
  }
  playNote(note) {
    const ctx = this.ctx;
    const t = Math.max(note.time, ctx.currentTime);
    const f = 440 * 2 ** ((note.midi - 69) / 12);
    const level = 0.15 + 0.85 * note.velocity ** 1.5;
    const decay = 0.6 + 2.4 * (1 - (note.midi - 21) / 87); // low notes ring longer
    const end = t + note.duration;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, f * 9), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(f * 2, 400), t + decay);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.006);
    env.gain.setTargetAtTime(level * 0.25, t + 0.006, decay / 2.5);
    env.gain.setTargetAtTime(0, end, 0.09);
    filter.connect(env).connect(this.out);
    const oscs = [[1, 1, 'triangle'], [2, 0.35, 'sine'], [3, 0.12, 'sine'], [4.01, 0.06, 'sine']].map(([mult, gain, type]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      g.gain.value = gain;
      o.connect(g).connect(filter);
      o.start(t);
      o.stop(end + 0.6);
      return o;
    });
    const voice = { oscs, env };
    this.voices.add(voice);
    oscs[0].onended = () => {
      this.voices.delete(voice);
      env.disconnect();
    };
  }
  stopAll() {
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      v.env.gain.cancelScheduledValues(now);
      v.env.gain.setTargetAtTime(0, now, 0.015);
      for (const o of v.oscs) {
        try {
          o.stop(now + 0.1);
        } catch {}
      }
    }
  }
}

// ---- audio, created on the first tap because browsers only allow sound after one ------------
let ctx = null;
let piano = null;
let metronome = null;
const clock = { get currentTime() { return ctx ? ctx.currentTime : 0; } };
const instrument = { playNote: (n) => piano?.playNote(n), stopAll: () => piano?.stopAll() };
const click = { click: (t, a) => metronome?.click(t, a), stopAll: () => metronome?.stopAll?.() };

function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    piano = new SynthPiano(ctx);
    metronome = new MetronomeClick(ctx, { volume: 0.35 });
  }
  if (ctx.state === 'suspended') ctx.resume();
}
// Runs before any button's own click handler, so the sound is ready when Play is pressed.
document.addEventListener('pointerdown', ensureAudio, { capture: true });
document.addEventListener('keydown', ensureAudio, { capture: true });

// ---- state ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const controls = $('controls');
const viewMode = $('viewMode');
let score = null;
let player = null;
let sheet = null;
let roll = null;
let stopFollowing = [];
let loadId = 0;
let mode = 'listen'; // 'listen', 'wait' or 'along'
let youPlay = 'right';
let wait = null;
let scorer = null;
let unhook = [];
const look = { colorByHand: true, fingering: true, noteNames: false };

/** Resolve a CSS colour (var() and light-dark() included) to something canvas and SVG accept. */
const probe = document.createElement('span');
probe.style.display = 'none';
document.body.append(probe);
function cssColour(name) {
  probe.style.color = `var(${name})`;
  return getComputedStyle(probe).color;
}
function sheetColours() {
  return {
    rightHand: cssColour('--rh'),
    leftHand: cssColour('--lh'),
    ink: cssColour('--ink'),
    noteName: cssColour('--muted'),
    cursor: cssColour('--cursor'),
    loop: cssColour('--loopBand'),
  };
}
function rollColours() {
  const c = colorsFromCss(document.documentElement);
  if (!look.colorByHand) c.leftHand = c.rightHand;
  return c;
}

// ---- loading -------------------------------------------------------------------------
async function load(data, name) {
  const id = ++loadId;
  let next;
  try {
    next = loadScore(data);
  } catch (e) {
    showError(e instanceof ScoreParseError ? e.message : `Could not open that file: ${e?.message ?? e}`);
    return;
  }
  $('fileError').hidden = true;
  const speed = player?.speed ?? 0.7;
  for (const stop of stopFollowing) stop();
  stopFollowing = [];
  player?.dispose();
  sheet?.dispose();
  sheet = null;
  score = next;

  player = new PracticePlayer(score, { clock, instrument, metronome: click });
  player.setSpeed(speed);
  controls.player = player;

  roll = new PianoRoll($('roll'), score, { colors: rollColours(), showFingering: look.fingering, showNoteNames: look.noteNames, mode: viewMode.value === 'sheet' ? 'keyboard' : 'falling' });

  renderInfo(name);
  hideReport();
  setPractice(mode);
  const isMidi = score.source === 'midi';
  $('sheetNote').hidden = !isMidi;
  viewMode.toggleAttribute('hidden', isMidi);
  if (isMidi) {
    setMode('falling');
  } else {
    setMode(viewMode.value);
    $('sheet').replaceChildren();
    try {
      const view = await ScoreView.create($('sheet'), data, { ...look, colors: sheetColours(), scrollContainer: $('sheetScroll') });
      if (id !== loadId) return view.dispose();
      sheet = view;
      follow();
      sheet.onBarClick((bar) => (mode === 'wait' ? wait?.seekToBar(bar) : player.seekToBar(bar)));
    } catch (e) {
      $('sheet').textContent = `The sheet music could not be drawn: ${e?.message ?? e}`;
    }
  }
}

function showError(text) {
  $('fileError').textContent = text;
  $('fileError').hidden = false;
}

// ---- practising: listen, wait for me, play along ------------------------------------------
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = (midi) => NAMES[midi % 12];
const sources = [];
const pressed = () => [...new Set(sources.flatMap((s) => s.held))];

/** Who the sheet music and falling notes follow: the player, or Wait mode. */
function follow() {
  for (const stop of stopFollowing) stop();
  stopFollowing = [];
  const target = mode === 'wait' && wait ? wait : player;
  if (!target) return;
  if (roll) stopFollowing.push(roll.follow(target, () => ({ pressed: pressed() })));
  if (sheet) stopFollowing.push(sheet.follow(target));
}

function handsFor(choice) {
  return choice === 'both' ? ['right', 'left'] : [choice];
}

function setPractice(next) {
  for (const off of unhook) off();
  unhook = [];
  mode = next;
  wait = null;
  scorer = null;
  document.body.dataset.practice = mode;
  if ($('practiceMode').value !== mode) $('practiceMode').value = mode;
  if (!player) return;
  player.pause();
  // In Play along, the player plays the other hand; Listen goes back to hearing both.
  const learner = handsFor(youPlay);
  player.setHandMuted('right', mode === 'along' && learner.includes('right'));
  player.setHandMuted('left', mode === 'along' && learner.includes('left'));
  if (mode === 'wait') {
    const loop = player.loop;
    const bars = loop ? loopBars(loop) : null;
    wait = new WaitMode(score, { hands: learner, loopBars: bars });
    unhook.push(
      wait.on('correct', (e) => e.remaining.length && say(`Yes! And ${e.remaining.map(noteName).join(' and ')}.`, 'good')),
      wait.on('wrong', (e) => say(`That was ${noteName(e.midi)}. Try ${wait.waitingFor.map(noteName).join(' and ')}.`, 'bad')),
      wait.on('step', (e) => e.next && say(`Yes! Now ${wait.waitingFor.map(noteName).join(' and ')}.`, 'good')),
      wait.on('loop', () => say('Round again! Loop started over.', 'good')),
      wait.on('finished', (e) => {
        say('You reached the end!', 'good');
        showReport(waitReport(score, e.bars));
      }),
      player.on('change', () => {
        const l = player.loop;
        wait?.setLoopBars(l ? loopBars(l) : null);
        prompt();
      }),
    );
    prompt();
  } else if (mode === 'along') {
    scorer = new FlowScorer(score, playerTimeline(player), { hands: learner });
    const words = { perfect: 'Perfect!', good: 'Good', early: 'A bit early', late: 'A bit late', missed: 'Missed one', wrong: 'Wrong note' };
    unhook.push(
      scorer.onResult((r) => say(words[r.grade], r.grade === 'perfect' || r.grade === 'good' ? 'good' : r.grade === 'missed' || r.grade === 'wrong' ? 'bad' : 'meh')),
      player.on('loop', (l) => scorer?.newPass(l.start, l.end)),
      player.on('statechange', (state) => {
        if (state === 'ended' && scorer) {
          scorer.finish();
          showReport(flowReport(score, scorer.results));
        }
        if (state === 'playing') hideReport();
      }),
    );
    let raf = 0;
    const tick = () => {
      if (scorer && player.isPlaying) scorer.update(player.position);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    unhook.push(() => cancelAnimationFrame(raf));
    say(`Press Play and play the ${youPlay === 'both' ? 'both hands' : `${youPlay} hand`} along with the music.`, '');
  } else {
    say('', '');
  }
  hideReport();
  follow();
}

function loopBars(loop) {
  const ms = score.measures;
  const from = ms.findIndex((m) => m.start + m.duration > loop.start + 1e-6);
  let to = from;
  while (to + 1 < ms.length && ms[to + 1].start < loop.end - 1e-6) to++;
  return [Math.max(0, from), to];
}

function prompt() {
  if (!wait || wait.finished) return;
  say(`Play ${wait.waitingFor.map(noteName).join(' and ')}`, '');
}

function say(text, tone) {
  const el = $('feedback');
  el.textContent = text;
  el.dataset.tone = tone;
}

function heard(note) {
  if (note.type !== 'on') return;
  // The computer keyboard and screen make no sound of their own, so play the note.
  if (note.source !== 'midi' && piano && ctx) {
    piano.playNote({ midi: note.midi, velocity: 0.7, time: ctx.currentTime, duration: 0.5, hand: 'right', id: '' });
  }
  if (mode === 'wait') wait?.heard(note);
  else if (mode === 'along' && player?.isPlaying) scorer?.heard(note);
}

function addSource(source) {
  sources.push(source);
  source.on('note', heard);
}

addSource(new ComputerKeyboard(window));
addSource(new ScreenKeyboard($('roll'), (x, y) => roll?.keyAt(x, y) ?? null));

async function connectPiano() {
  const status = $('pianoStatus');
  try {
    const input = await MidiInput.request();
    addSource(input);
    const show = (devices) => {
      const on = devices.filter((d) => d.connected);
      status.textContent = on.length ? `Connected: ${on.map((d) => d.name).join(', ')}` : 'No digital piano found. Plug one in by USB or pair it by Bluetooth.';
    };
    show(input.devices);
    input.on('devicechange', show);
    $('connect').hidden = true;
  } catch (e) {
    status.textContent = e?.message ?? String(e);
  }
}

// ---- the report ------------------------------------------------------------------------
let lastReport = null;
function showReport(report) {
  lastReport = report;
  $('report').hidden = false;
  $('overall').textContent = `${report.overall}%`;
  $('summary').textContent = report.summary;
  $('bars').innerHTML = report.bars
    .map((b) => `<li class="${b.score >= 90 ? 'ok' : b.score >= 60 ? 'meh' : 'bad'}"><b>Bar ${esc(b.measureNumber)}</b><span>${b.score}%</span></li>`)
    .join('');
  $('tryLoop').hidden = !report.suggestedLoop;
}
function hideReport() {
  $('report').hidden = true;
}
$('tryLoop').addEventListener('click', () => {
  const r = lastReport;
  if (!r?.suggestedLoop || !player) return;
  player.setSpeed(r.suggestedSpeed ?? 0.75);
  player.setLoopBars(r.suggestedLoop.from, r.suggestedLoop.to);
  setPractice(mode);
  $('views').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

// ---- views ---------------------------------------------------------------------------
function setMode(mode) {
  const stage = $('views');
  stage.dataset.mode = mode;
  if (viewMode.value !== mode) viewMode.value = mode;
  // With the sheet music alone, the roll becomes a keyboard strip that lights the keys being played.
  roll?.setOptions({ mode: mode === 'sheet' ? 'keyboard' : 'falling' });
  // Redraw the roll at its new size on the next frame.
  requestAnimationFrame(() => roll?.render(player?.position ?? 0));
}

function restyle() {
  roll?.setOptions({ colors: rollColours(), showFingering: look.fingering, showNoteNames: look.noteNames });
  sheet?.setOptions({ ...look, colors: sheetColours() });
}

// ---- what was read -------------------------------------------------------------------
function renderInfo(name) {
  const s = score;
  $('pieceTitle').textContent = s.title || name;
  $('composer').textContent = s.composer ? `by ${s.composer}` : '';
  const rh = s.notes.filter((n) => n.hand === 'right').length;
  const lh = s.notes.length - rh;
  const ts = s.measures[0]?.timeSignature;
  const fingered = s.notes.filter((n) => n.fingering.length).length;
  $('facts').innerHTML = [
    ['Bars', s.measures.length],
    ['Time', ts ? `${ts.beats}/${ts.beatType}` : '–'],
    ['Written tempo', `${Math.round(s.tempos[0].bpm)} bpm`],
    ['Right hand', `${rh} notes`],
    ['Left hand', `${lh} notes`],
    ['Fingering', fingered ? `${fingered} notes` : 'none'],
  ]
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(String(v))}</dd></div>`)
    .join('');
  const list = $('issues');
  if (!s.issues.length) {
    list.innerHTML = `<li class="ok">No problems found. Every bar adds up.</li>`;
  } else {
    list.innerHTML = s.issues
      .map((i) => `<li class="${i.severity}"><b>${esc(i.severity === 'info' ? 'Note' : i.severity === 'error' ? 'Error' : 'Check')}</b> ${esc(i.message)}</li>`)
      .join('');
  }
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---- wiring --------------------------------------------------------------------------
viewMode.addEventListener('change', (e) => setMode(e.detail.value));
$('practiceMode').addEventListener('change', (e) => setPractice(e.detail.value));
$('youPlay').addEventListener('change', (e) => {
  youPlay = e.detail.value;
  setPractice(mode);
});
$('connect').addEventListener('click', connectPiano);
if (!MidiInput.supported) {
  $('connect').hidden = true;
  $('pianoStatus').textContent = 'This browser can’t connect a digital piano (Chrome or Edge can). Use the letter keys or tap the keyboard.';
}
for (const key of Object.keys(look)) {
  const box = $(key);
  box.checked = look[key];
  box.addEventListener('change', () => {
    look[key] = box.checked;
    restyle();
  });
}
// Space bar plays and pauses, unless typing or on a control that uses it.
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  const t = e.composedPath()[0];
  if (t instanceof HTMLElement && t.closest('input,select,button,textarea,[role=radio]')) return;
  e.preventDefault();
  if (mode !== 'wait') player?.toggle();
});
$('piece').addEventListener('change', (e) => {
  const p = PIECES[e.target.value];
  if (p) load(p.data, p.label);
});
$('file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  await load(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.[^.]+$/, ''));
  $('piece').value = '';
});
const themeChanged = () => restyle();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', themeChanged);
new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

$('piece').innerHTML =
  Object.entries(PIECES).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('') +
  '<option value="" hidden>Your file</option>';
load(PIECES.ode.data, PIECES.ode.label);
