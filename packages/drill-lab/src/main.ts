import { DRILL_STYLES, DeckError, NOTE_SETS, parseDeck, type DrillNote, type DrillStyleName, type NoteSetName } from '@pianomg/drill-engine';
import {
  BLUEPRINTS,
  METALS,
  PlayerNameError,
  bestGear,
  blueprint as blueprintOf,
  forgeDrill,
  forgeItem,
  heatAvailable,
  inventoryNewestFirst,
  metal as metalOf,
  scoreForging,
  type ForgeChoice,
} from '@pianomg/keyquest-core';
import { DrillView, type DrillTheme } from './drillview.js';
import { ForgeScene, itemPicture } from './forgeart.js';
import { Inputs } from './inputs.js';
import { KeyStrip } from './keys.js';
import { GrandStave } from './stave.js';
import { Store, type InputChoice } from './store.js';
import { SET_NAMES, STYLE_TEXT, debrief, forgedLines, keyName, readinessText } from './text.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Screen = 'players' | 'home' | 'practice' | 'forge' | 'drill' | 'done' | 'forged' | 'gear';

const store = new Store();
const strip = new KeyStrip($<HTMLCanvasElement>('keys'));
const stave = new GrandStave($('stave'));
const inputs = new Inputs($('keys'), strip, store.device);
const view = new DrillView(stave, strip, inputs, {
  title: $('drillTitle'),
  progress: $('progress'),
  feedback: $('feedback'),
  heat: $('heat'),
  heatFill: $('heatFill'),
});
const scene = new ForgeScene($('forgeScene'));

inputs.onNote = (note) => {
  if (note.type === 'on') $('heard').textContent = `Heard: ${keyName(note.midi)}`;
  view.heard(note);
};
inputs.onStatus = (text) => ($('inputStatus').textContent = text);

function show(screen: Screen) {
  document.body.dataset.screen = screen;
  if (screen === 'players') renderPlayers();
  if (screen === 'home') renderHome();
  if (screen === 'practice') refreshPractice(true);
  if (screen === 'forge') renderForge();
  if (screen === 'gear') renderGear();
  window.scrollTo(0, 0);
}

for (const back of document.querySelectorAll<HTMLButtonElement>('.back')) back.addEventListener('click', () => show('home'));

// ---- Players ----
function renderPlayers() {
  $('playerList').replaceChildren(
    ...store.save.players.map((p) => {
      const b = document.createElement('button');
      b.textContent = p.name;
      b.addEventListener('click', () => {
        store.choose(p.id);
        show('home');
      });
      return b;
    }),
  );
}
function addPlayer() {
  const input = $<HTMLInputElement>('newPlayer');
  try {
    store.addPlayer(input.value);
    input.value = '';
    $('playerError').textContent = '';
    show('home');
  } catch (error) {
    if (error instanceof PlayerNameError) $('playerError').textContent = error.message;
    else throw error;
  }
}
$('addPlayer').addEventListener('click', addPlayer);
$('newPlayer').addEventListener('keydown', (e) => e.key === 'Enter' && addPlayer());
$('switchPlayer').addEventListener('click', () => {
  store.choose(null);
  show('players');
});

// ---- The village ----
const inputSelect = $<HTMLSelectElement>('input');
const micStrictBox = $<HTMLInputElement>('micStrict');
inputSelect.value = store.device.input;
micStrictBox.checked = store.device.micStrict;

function renderHome() {
  const player = store.player;
  if (!player) return show('players');
  $('hello').textContent = `Hello, ${player.name}`;
  const { weapon, armour } = bestGear(player);
  const count = player.inventory.length;
  $('gearSummary').textContent =
    count === 0
      ? 'Nothing forged yet.'
      : `${count} ${count === 1 ? 'item' : 'items'}.` + (weapon ? ` Best weapon: ${weapon.name}.` : '') + (armour ? ` Best armour: ${armour.name}.` : '');
  $('micRow').hidden = inputSelect.value !== 'mic';
}
inputSelect.addEventListener('change', () => {
  store.device.input = inputSelect.value as InputChoice;
  store.persist();
  $('micRow').hidden = inputSelect.value !== 'mic';
  void inputs.connect();
});
micStrictBox.addEventListener('change', () => {
  store.device.micStrict = micStrictBox.checked;
  store.persist();
});
$('roomCheck').addEventListener('click', async () => {
  const button = $<HTMLButtonElement>('roomCheck');
  button.disabled = true;
  $('roomStatus').textContent = 'Listening to the room. Please keep quiet for three seconds…';
  try {
    $('roomStatus').textContent = await inputs.roomCheck();
    store.persist();
  } catch (error) {
    $('roomStatus').textContent = (error as Error).message;
  } finally {
    button.disabled = false;
  }
});
$('toForge').addEventListener('click', () => show('forge'));
$('toGear').addEventListener('click', () => show('gear'));
$('toPractice').addEventListener('click', () => show('practice'));

/** The microphone's octave rule, applied to any drill. */
function withMicRule<T extends { judge?: object }>(settings: T): T {
  return store.device.micStrict ? { ...settings, judge: { ...settings.judge, micOctave: 'strict' as const } } : settings;
}

/** Give the stave whatever height the rest of the drill screen leaves, so the keyboard is never pushed off the bottom. */
function fitStave() {
  const main = document.querySelector('main')!;
  const style = getComputedStyle(main);
  const others = ['header', '#drillScreen .status', '#forgeScene', '#heat', '#feedback', '#keys']
    .map((sel) => document.querySelector<HTMLElement>(sel))
    .filter((el): el is HTMLElement => !!el && el.offsetParent !== null)
    .reduce((sum, el) => {
      const m = getComputedStyle(el);
      return sum + el.getBoundingClientRect().height + parseFloat(m.marginTop) + parseFloat(m.marginBottom);
    }, 0);
  // The clock bar appears and disappears between notes: always leave room for it.
  const heat = $('heat').hidden ? 16 : 0;
  stave.maxHeight = innerHeight - others - heat - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 8;
}

/** After drawing, take back any overflow from the stave, so the keyboard sits on screen. */
function settleStave() {
  const over = document.documentElement.scrollHeight - innerHeight;
  if (over > 0 && stave.maxHeight !== null) {
    stave.maxHeight -= over;
    view.draw();
  }
}

function drillScreen(forge: boolean) {
  $('forgeScene').hidden = !forge;
  show('drill');
  fitStave();
}

// ---- Practice room ----
const setSelect = $<HTMLSelectElement>('set');
const styleSelect = $<HTMLSelectElement>('style');
const deckText = $<HTMLTextAreaElement>('deck');
const landmarksBox = $<HTMLInputElement>('landmarks');
for (const [value, label] of Object.entries(SET_NAMES)) setSelect.add(new Option(label, value));
setSelect.add(new Option('My notes (type them below)', 'deck'));
for (const [value, { name }] of Object.entries(STYLE_TEXT)) styleSelect.add(new Option(name, value));

function chosenPool(): DrillNote[] {
  if (setSelect.value === 'deck') return parseDeck(deckText.value).notes;
  return NOTE_SETS[setSelect.value as NoteSetName]();
}
/** `load`: fill the form from the player's last choices (on opening the screen). */
function refreshPractice(load = false) {
  if (load) {
    const c = store.player?.choices ?? {};
    setSelect.value = typeof c.set === 'string' && (c.set in NOTE_SETS || c.set === 'deck') ? c.set : 'landmarks';
    styleSelect.value = typeof c.style === 'string' && c.style in DRILL_STYLES ? c.style : 'accuracy';
    deckText.value = typeof c.deck === 'string' ? c.deck : 'bass:G2 A2 B2 C3 D3';
    landmarksBox.checked = typeof c.landmarks === 'boolean' ? c.landmarks : true;
  }
  $('deckRow').hidden = setSelect.value !== 'deck';
  const onMic = inputSelect.value === 'mic' && styleSelect.value === 'octaves';
  $('styleAbout').textContent =
    STYLE_TEXT[styleSelect.value as DrillStyleName].about + (onMic ? ' Best on a digital piano: the microphone sometimes hears a note an octave out.' : '');
  $('setupError').textContent = '';
  try {
    const pool = chosenPool();
    $('readiness').textContent = readinessText(store.stats.readiness(pool), pool.length);
  } catch (error) {
    $('readiness').textContent = '';
    if (error instanceof DeckError) $('setupError').textContent = error.message;
  }
}
for (const el of [setSelect, styleSelect, deckText, landmarksBox]) {
  el.addEventListener('input', () => {
    const player = store.player;
    if (player) Object.assign(player.choices, { set: setSelect.value, style: styleSelect.value, deck: deckText.value, landmarks: landmarksBox.checked });
    store.persist();
    refreshPractice();
  });
}
$('clearRecord').addEventListener('click', () => {
  const button = $('clearRecord');
  if (!button.dataset.armed) {
    button.dataset.armed = '1';
    button.textContent = 'Tap again to clear';
    setTimeout(() => {
      delete button.dataset.armed;
      button.textContent = 'Clear my record';
    }, 3000);
    return;
  }
  delete button.dataset.armed;
  button.textContent = 'Clear my record';
  store.stats.clear();
  store.persist();
  refreshPractice();
});

let lastPractice: { pool: DrillNote[]; style: DrillStyleName } | null = null;
function startPractice(pool: DrillNote[], style: DrillStyleName) {
  lastPractice = { pool, style };
  drillScreen(false);
  view.run({
    title: STYLE_TEXT[style].name,
    settings: withMicRule({ ...DRILL_STYLES[style], pool, stats: store.stats }),
    landmarks: landmarksBox.checked,
    onFinished: (summary) => {
      store.persist();
      $('debrief').replaceChildren(...debrief(summary).map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      const review = $('review');
      review.hidden = summary.reviewQueue.length < 2;
      review.onclick = () => startPractice(summary.reviewQueue, 'accuracy');
      show('done');
    },
  });
  settleStave();
}
$('start').addEventListener('click', async () => {
  let pool: DrillNote[];
  try {
    pool = chosenPool();
  } catch (error) {
    $('setupError').textContent = (error as Error).message;
    return;
  }
  await inputs.connect();
  startPractice(pool, styleSelect.value as DrillStyleName);
});
$('again').addEventListener('click', () => lastPractice && startPractice(lastPractice.pool, lastPractice.style));

// ---- The Forge ----
let forgeChoice: ForgeChoice = { metal: 'iron', blueprint: 'dagger', hot: false, darkQuench: false };

function loadForgeChoice() {
  const c = store.player?.choices ?? {};
  const metalId = METALS.find((m) => m.id === c.forgeMetal && m.notes)?.id ?? 'iron';
  const blueprintId = BLUEPRINTS.find((b) => b.id === c.forgeBlueprint && b.shapes)?.id ?? 'dagger';
  forgeChoice = { metal: metalId, blueprint: blueprintId, hot: c.forgeHot === true, darkQuench: c.darkQuench === true };
}
function saveForgeChoice() {
  const player = store.player;
  if (player) Object.assign(player.choices, { forgeMetal: forgeChoice.metal, forgeBlueprint: forgeChoice.blueprint, forgeHot: forgeChoice.hot, darkQuench: forgeChoice.darkQuench });
  store.persist();
}

function choiceButton(title: string, about: string, pressed: boolean, enabled: boolean, onClick: () => void, swatch?: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'choice';
  b.setAttribute('aria-pressed', String(pressed));
  b.disabled = !enabled;
  const strong = document.createElement('strong');
  if (swatch) {
    const dot = document.createElement('i');
    dot.className = 'swatch';
    dot.style.background = swatch;
    strong.append(dot);
  }
  strong.append(title);
  const span = document.createElement('span');
  span.textContent = about;
  b.append(strong, span);
  b.addEventListener('click', onClick);
  return b;
}

function renderForge() {
  if (!store.player) return show('players');
  loadForgeChoice();
  drawForgeChoices();
}
function drawForgeChoices() {
  $('metals').replaceChildren(
    ...METALS.map((m) =>
      choiceButton(
        m.name,
        m.about,
        m.id === forgeChoice.metal,
        !!m.notes,
        () => {
          forgeChoice.metal = m.id;
          saveForgeChoice();
          drawForgeChoices();
        },
        m.colour,
      ),
    ),
  );
  $('blueprints').replaceChildren(
    ...BLUEPRINTS.map((b) =>
      choiceButton(b.name, b.about, b.id === forgeChoice.blueprint, !!b.shapes, () => {
        forgeChoice.blueprint = b.id;
        saveForgeChoice();
        drawForgeChoices();
      }),
    ),
  );
  const notes = metalOf(forgeChoice.metal).notes!();
  const readiness = store.stats.readiness(notes);
  const heat = heatAvailable(readiness);
  if (!heat.open && forgeChoice.hot) forgeChoice.hot = false;
  const hot = $<HTMLButtonElement>('hot');
  $('cold').setAttribute('aria-pressed', String(!forgeChoice.hot));
  hot.setAttribute('aria-pressed', String(forgeChoice.hot));
  hot.disabled = !heat.open;
  $('hotWhy').textContent = heat.open ? "Strike while the iron's hot: against the clock." : heat.reason;
  $<HTMLInputElement>('darkQuench').checked = forgeChoice.darkQuench;
  $('forgeReady').textContent = readinessText(readiness, notes.length);
}
$('cold').addEventListener('click', () => {
  forgeChoice.hot = false;
  saveForgeChoice();
  drawForgeChoices();
});
$('hot').addEventListener('click', () => {
  forgeChoice.hot = true;
  saveForgeChoice();
  drawForgeChoices();
});
$<HTMLInputElement>('darkQuench').addEventListener('change', (e) => {
  forgeChoice.darkQuench = (e.target as HTMLInputElement).checked;
  saveForgeChoice();
});

/** Smithing words and pictures for a forging: strikes, cracks, cooling and sparks. */
function forgeTheme(): DrillTheme {
  let cracked = false;
  return {
    prompt: (item) => {
      cracked = false;
      return item.notes.length > 1 ? 'Strike these left to right.' : undefined;
    },
    hit: () => scene.strike(),
    wrong: (w) => {
      cracked = true;
      return `That was ${w.played}: the steel cracked. Try again.`;
    },
    fizzle: () => 'Too much hammering! Let the metal settle, then read the note.',
    itemDone: (r) => {
      scene.finish(r.index, cracked ? 'cracked' : r.outcome === 'timeout' ? 'cooled' : 'done');
      if (r.outcome === 'timeout') return 'The metal cooled. Here it is, in green: reheat and carry on.';
      if (r.outcome === 'recovered') return 'Found it. On to the next.';
      const reaction = r.notes[r.notes.length - 1]?.reaction;
      return r.notes.length === 1 && reaction != null ? `Clang! ${reaction.toFixed(1)} s` : 'Clang!';
    },
    tick: (share) => {
      if (share !== null) scene.setHeat(share);
    },
  };
}

$('startForge').addEventListener('click', async () => {
  const player = store.player;
  if (!player) return show('players');
  await inputs.connect();
  const choice = { ...forgeChoice };
  const b = blueprintOf(choice.blueprint);
  const m = metalOf(choice.metal);
  drillScreen(true);
  scene.start(choice.blueprint, choice.metal, b.strikes);
  view.run({
    title: `${choice.hot ? 'Hot' : 'Cold'} forging: ${m.name} ${b.name.toLowerCase()}`,
    settings: withMicRule(forgeDrill(choice, store.stats)),
    landmarks: !choice.darkQuench,
    theme: forgeTheme(),
    onFinished: (summary, results) => {
      store.persist();
      if (results.length < b.strikes) {
        // Stopped part-way: no item, but the notes played still count in the record.
        show('forge');
        return;
      }
      const item = forgeItem(choice, results);
      player.inventory.push(item);
      store.persist();
      $('forgedTitle').textContent = item.quality === 'cracked' ? 'Forged, but cracked' : 'Forged!';
      $('forgedPicture').innerHTML = itemPicture(item);
      $('forgedName').textContent = item.name;
      $('forgedPower').textContent = `${b.kind === 'weapon' ? 'Attack' : 'Defence'} ${item.power}`;
      const lines = forgedLines(item, scoreForging(results), summary, heatAvailable(store.stats.readiness(m.notes!())));
      $('forgedLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      show('forged');
    },
  });
  settleStave();
});
$('forgeAgain').addEventListener('click', () => show('forge'));
$('forgedGear').addEventListener('click', () => show('gear'));

// ---- Gear ----
function renderGear() {
  const player = store.player;
  if (!player) return show('players');
  const items = inventoryNewestFirst(player);
  const { weapon, armour } = bestGear(player);
  $('gearEmpty').hidden = items.length > 0;
  $('gearList').replaceChildren(
    ...items.map((item) => {
      const card = document.createElement('article');
      if (item.id === weapon?.id || item.id === armour?.id) card.className = 'best';
      const kind = blueprintOf(item.blueprint).kind;
      card.innerHTML = itemPicture(item);
      const name = document.createElement('strong');
      name.textContent = item.name;
      const stat = document.createElement('span');
      stat.textContent =
        `${kind === 'weapon' ? 'Attack' : 'Defence'} ${item.power}` + (item.id === weapon?.id ? ' · best weapon' : item.id === armour?.id ? ' · best armour' : '');
      card.append(name, stat);
      return card;
    }),
  );
}

// ---- Drill screen ----
$('stop').addEventListener('click', () => view.stop());
addEventListener('resize', () => {
  if (document.body.dataset.screen !== 'drill') return;
  fitStave();
  view.draw();
  settleStave();
});
// The music font is built in, but the browser loads it asynchronously: wait before the first drawing.
void document.fonts?.load('30px Bravura').then(() => document.body.dataset.screen === 'drill' && view.draw());

// Read-only, for automated play-through tests: which notes the drill is asking.
(globalThis as { keyquestTest?: object }).keyquestTest = { asking: () => view.asking };

if (store.device.input === 'screen') void inputs.connect();
else $('inputStatus').textContent = 'Connects when you start.';
show(store.player ? 'home' : 'players');
