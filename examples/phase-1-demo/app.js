// PianOMG phase 1 demo: score-model + practice-player in one page.
// Built into a single HTML file by build.mjs.
import { loadScore, ScoreParseError } from '../../packages/score-model/dist/index.js';
import { PracticePlayer, MetronomeClick } from '../../packages/practice-player/dist/index.js';
import odeToJoy from './ode-to-joy.musicxml';
import testPiece from './test-piece.musicxml';

const PIECES = {
  ode: { label: 'Ode to Joy (Beethoven)', xml: odeToJoy },
  test: { label: 'Test piece (has a deliberate mistake in bar 3)', xml: testPiece },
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

// ---- state ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
let ctx = null;
let piano = null;
let metronome = null;
let score = null;
let player = null;
let pieceName = '';
let raf = 0;
let restBeat = 0;
const settings = { speed: 0.7, hands: 'both', loop: false, from: 0, to: 1, metronome: false, countIn: false };

function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    piano = new SynthPiano(ctx);
    metronome = new MetronomeClick(ctx, { volume: 0.35 });
    buildPlayer();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function buildPlayer() {
  player?.dispose();
  player = null;
  if (!score || !ctx) return;
  player = new PracticePlayer(score, { clock: ctx, instrument: piano, metronome });
  player.on('statechange', () => {
    renderTransport();
    if (player.isPlaying) loop();
  });
  applySettings();
  if (restBeat > 0) player.seek(restBeat);
}

function applySettings() {
  if (!player) return;
  player.setSpeed(settings.speed);
  player.setHandMuted('left', settings.hands === 'right');
  player.setHandMuted('right', settings.hands === 'left');
  player.setMetronome(settings.metronome);
  player.setCountIn(settings.countIn ? 1 : 0);
  if (settings.loop) player.setLoopBars(settings.from, settings.to);
  else player.clearLoop();
}

// ---- loading -------------------------------------------------------------------------
function load(data, name) {
  try {
    const next = loadScore(data);
    player?.pause();
    score = next;
    pieceName = score.title || name;
    settings.from = 0;
    settings.to = Math.min(1, score.measures.length - 1);
    settings.loop = false;
    restBeat = 0;
    $('fileError').hidden = true;
    buildPlayer();
    renderAll();
  } catch (e) {
    $('fileError').textContent =
      e instanceof ScoreParseError ? e.message : `Could not open that file: ${e?.message ?? e}`;
    $('fileError').hidden = false;
  }
}

// ---- rendering -----------------------------------------------------------------------
function renderAll() {
  renderInfo();
  renderLoopSelects();
  renderTempo();
  renderTransport();
  draw();
}

function renderInfo() {
  const s = score;
  $('pieceTitle').textContent = pieceName;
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

function renderLoopSelects() {
  const opts = score.measures.map((m, i) => `<option value="${i}">${esc(m.number)}</option>`).join('');
  $('loopFrom').innerHTML = opts;
  $('loopTo').innerHTML = opts;
  $('loopFrom').value = String(settings.from);
  $('loopTo').value = String(settings.to);
  $('loopOn').checked = settings.loop;
}

function renderTempo() {
  const target = score ? Math.round(score.tempos[0].bpm) : 100;
  const pct = Math.round(settings.speed * 100);
  $('speed').value = String(pct);
  $('pct').textContent = `${pct}%`;
  $('bpm').textContent = `${Math.round(target * settings.speed)} bpm of ${target}`;
  for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === pct));
}

function renderTransport() {
  const playing = player?.isPlaying ?? false;
  const state = player?.state ?? 'stopped';
  $('play').textContent = playing ? 'Pause' : 'Play';
  $('play').setAttribute('aria-pressed', String(playing));
  $('status').textContent =
    state === 'counting-in' ? 'Counting in…' : state === 'ended' ? 'Finished. Press Play to go again.' : positionText();
}

function positionText() {
  const beat = player ? player.position : restBeat;
  const i = indexAt(beat);
  const m = score.measures[i];
  const step = 4 / m.timeSignature.beatType;
  return `Bar ${m.number}, beat ${Math.floor((beat - m.start) / step + 1e-6) + 1}`;
}

function indexAt(beat) {
  let idx = 0;
  score.measures.forEach((m, i) => {
    if (m.start <= beat + 1e-6) idx = i;
  });
  return idx;
}

function loop() {
  cancelAnimationFrame(raf);
  const frame = () => {
    draw();
    renderTransport();
    if (player?.isPlaying) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

// ---- the roll ------------------------------------------------------------------------
const canvas = $('roll');
// Canvas can't read light-dark() variables, so let the browser resolve them on a hidden element.
const probe = document.createElement('span');
probe.style.display = 'none';
document.body.append(probe);
function resolveColour(name) {
  probe.style.color = `var(${name})`;
  return getComputedStyle(probe).color;
}

function draw() {
  if (!score) return;
  const box = canvas.parentElement;
  const W = box.clientWidth;
  const H = box.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const col = resolveColour;
  g.clearRect(0, 0, W, H);

  const top = 30;
  const bottom = 14;
  const left = 8;
  const right = 8;
  const mids = score.notes.map((n) => n.pitch.midi);
  const lo = Math.min(...mids) - 2;
  const hi = Math.max(...mids) + 2;
  const X = (beat) => left + (beat / score.duration) * (W - left - right);
  const rowH = (H - top - bottom) / (hi - lo + 1);
  const Y = (midi) => top + (hi - midi) * rowH;

  // loop band
  if (settings.loop) {
    const a = score.measures[Math.min(settings.from, settings.to)];
    const b = score.measures[Math.max(settings.from, settings.to)];
    g.fillStyle = col('--loop');
    g.fillRect(X(a.start), top - 6, X(b.start + b.duration) - X(a.start), H - top - bottom + 6);
  }
  // middle C guide
  if (lo <= 60 && hi >= 60) {
    g.strokeStyle = col('--grid');
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(left, Y(60) + rowH / 2);
    g.lineTo(W - right, Y(60) + rowH / 2);
    g.stroke();
    g.setLineDash([]);
  }
  // bar lines and numbers
  g.font = '600 13px Rubik, system-ui, sans-serif';
  g.textAlign = 'left';
  const every = W < 520 && score.measures.length > 8 ? 2 : 1;
  score.measures.forEach((m, i) => {
    const x = X(m.start);
    g.strokeStyle = col('--grid');
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(Math.round(x) + 0.5, top - 6);
    g.lineTo(Math.round(x) + 0.5, H - bottom);
    g.stroke();
    if (i % every === 0) {
      g.fillStyle = col('--muted');
      g.fillText(m.number, x + 5, 18);
    }
  });
  // notes
  const pos = player ? player.position : restBeat;
  const playing = player?.isPlaying;
  const issueBars = new Set(score.issues.filter((i) => i.measureIndex !== undefined).map((i) => i.measureIndex));
  for (const i of issueBars) {
    const m = score.measures[i];
    g.fillStyle = col('--warnBand');
    g.fillRect(X(m.start), H - bottom - 4, X(m.start + m.duration) - X(m.start), 4);
  }
  for (const n of score.notes) {
    const muted = (settings.hands === 'right' && n.hand === 'left') || (settings.hands === 'left' && n.hand === 'right');
    const on = playing && n.start <= pos && pos < n.start + n.duration;
    const x = X(n.start) + 1;
    const w = Math.max(3, X(n.start + n.duration) - X(n.start) - 2);
    const h = W >= 600 ? Math.min(16, Math.max(rowH - 1, 13)) : Math.max(3, Math.min(rowH - 1, 16));
    const y = Y(n.pitch.midi) + (rowH - h) / 2;
    g.globalAlpha = muted ? 0.22 : 1;
    g.fillStyle = col(n.hand === 'right' ? '--rh' : '--lh');
    roundRect(g, x, y, w, h, Math.min(4, h / 2));
    g.fill();
    if (on) {
      g.lineWidth = 2.5;
      g.strokeStyle = col('--ink');
      g.stroke();
    }
    if (n.fingering.length && w > 14 && h >= 12) {
      g.fillStyle = '#fff';
      g.font = '700 11px Rubik, system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(n.fingering[0]), x + 8, y + h / 2 + 4);
    }
  }
  g.globalAlpha = 1;
  // playhead
  const px = X(pos);
  g.strokeStyle = col('--head');
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(px, top - 8);
  g.lineTo(px, H - bottom);
  g.stroke();
  g.fillStyle = col('--head');
  g.beginPath();
  g.moveTo(px - 6, top - 14);
  g.lineTo(px + 6, top - 14);
  g.lineTo(px, top - 6);
  g.closePath();
  g.fill();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---- wiring --------------------------------------------------------------------------
$('play').addEventListener('click', () => {
  ensureAudio();
  player?.toggle();
  renderTransport();
});
$('stop').addEventListener('click', () => {
  player?.stop();
  draw();
  renderTransport();
});
$('speed').addEventListener('input', (e) => {
  settings.speed = Number(e.target.value) / 100;
  player?.setSpeed(settings.speed);
  renderTempo();
});
for (const b of document.querySelectorAll('[data-speed]')) {
  b.addEventListener('click', () => {
    settings.speed = Number(b.dataset.speed) / 100;
    player?.setSpeed(settings.speed);
    renderTempo();
  });
}
for (const r of document.querySelectorAll('input[name=hands]')) {
  r.addEventListener('change', () => {
    settings.hands = r.value;
    applySettings();
    draw();
  });
}
function loopChanged() {
  settings.loop = $('loopOn').checked;
  settings.from = Number($('loopFrom').value);
  settings.to = Number($('loopTo').value);
  applySettings();
  draw();
  renderTransport();
}
$('loopOn').addEventListener('change', loopChanged);
$('loopFrom').addEventListener('change', () => {
  $('loopOn').checked = true;
  loopChanged();
});
$('loopTo').addEventListener('change', () => {
  $('loopOn').checked = true;
  loopChanged();
});
$('metro').addEventListener('change', (e) => {
  settings.metronome = e.target.checked;
  applySettings();
});
$('countin').addEventListener('change', (e) => {
  settings.countIn = e.target.checked;
  applySettings();
});
$('piece').addEventListener('change', (e) => {
  const p = PIECES[e.target.value];
  if (p) load(p.xml, p.label);
});
$('file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  load(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.[^.]+$/, ''));
  $('piece').value = '';
});
canvas.addEventListener('click', (e) => {
  if (!score) return;
  const r = canvas.getBoundingClientRect();
  const beat = ((e.clientX - r.left - 8) / (r.width - 16)) * score.duration;
  const i = indexAt(Math.max(0, beat));
  if (player) player.seekToBar(i);
  else restBeat = score.measures[i].start;
  draw();
  renderTransport();
});
new ResizeObserver(() => draw()).observe(canvas.parentElement);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => draw());
new MutationObserver(() => draw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

$('piece').innerHTML =
  Object.entries(PIECES).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('') +
  '<option value="" hidden>Your file</option>';
load(PIECES.ode.xml, PIECES.ode.label);

