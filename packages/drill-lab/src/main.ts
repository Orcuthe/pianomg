import { poolInKey, DRILL_STYLES, DeckError, NOTE_SETS, parseDeck, type DrillNote, type DrillStyleName, type NoteSetName } from '@pianomg/drill-engine';
import {
  WARES,
  buy,
  collectEarned,
  owns,
  wear,
  worn,
  type Slot,
  type Ware,
  dashBestId,
  keysReached,
  landOf,
  meetPatron,
  patronMet,
  waveLand,
  keyOrderWords,
  offerKeyOrder,
  recordKeyOrder,
  recordKeyWork,
  itemName,
  armourWorn,
  armourColour,
  defence,
  isWorn,
  placeOf,
  wearArmour,
  giftWords,
  giftsHad,
  giftsWorn,
  giftById,
  wearGift,
  keysFor,
  patronsToSeek,
  GIFT_PLACES,
  type GiftPlace,
  BLUEPRINTS,
  METALS,
  ARMOURS,
  WEAPONS,
  TIERS,
  QUALITY_NAMES,
  forgeLandmarks,
  howToOpen,
  isBlueprint,
  isMetal,
  openBlueprints,
  metalsFound,
  ingotsFor,
  ingotCost,
  spendIngots,
  strikesFor,
  opensNext,
  qualityFor,
  pieceTogether,
  practiceGold,
  nextToPiece,
  scrapCost,
  type TierId,
  type MetalId,
  type Quality,
  PlayerNameError,
  bestGear,
  blueprint as blueprintOf,
  forgeDrill,
  forgeItem,
  inventoryNewestFirst,
  metal as metalOf,
  scoreForging,
  ROADS,
  hitsFor,
  nextWave,
  recordDefence,
  roads as roadsOf,
  siegeRewards,
  siegeTargets,
  wave as waveOf,
  type BlueprintId,
  type ForgeChoice,
  type OgreKind,
  type RoadsId,
  DASH_LEVELS,
  ROUTES,
  STAGES,
  LANTERN_BEATS,
  MINE_LAST_STAGE,
  MINE_STAGES,
  SEAMS,
  addFinds,
  makeTrack,
  mineFinds,
  mineGoal,
  mineGold,
  mineProgress,
  recordMine,
  recoveries,
  type MineStage,
  addMetal,
  journeyFinds,
  journeyGold,
  journeyNotes,
  journeyProgress,
  makeTune,
  makeRhythm,
  recordRhythm,
  rhythmGold,
  rhythmProgress,
  rhythmScraps,
  RHYTHM_LAST_STAGE,
  type RhythmStage,
  RHYTHM_STAGES,
  silentBars,
  wallProgress,
  wallStones,
  recordJourney,
  type Hand,
  type RouteId,
  BREW_LENGTH,
  POTIONS,
  RARE_PRICE,
  brewAccuracy,
  brewDrill,
  brewStrength,
  buyPotion,
  buyRare,
  buyShelf,
  claritySeconds,
  Satchel,
  WHEN_NEEDED,
  isPotionId,
  planBrew,
  potionAbout,
  potionAmount,
  potionKind,
  potionName,
  shelfPrice,
  shelfRoom,
  shelve,
  type Potion,
  type PotionId,
  type PotionPlace,
  DASH_LENGTH,
  STAR_TIMES,
  dashLevel,
  recordDash,
  type DashLevelId,
  allDone,
  bestOf,
  charms,
  hotChecks,
  judgePractice,
  listOfKind,
  masterChecks,
  masterOpen,
  metalOpen,
  metalPasses,
  metalSuits,
  passesNeeded,
  rack,
  rackCount,
  recordPractice,
  heldBlueprints,
  unlockChecks,
  withFortune,
  keepForging,
  skilledFor,
  sellItem,
  sellPrice,
  smeltBack,
  smeltItem,
  PRACTICE_STRIKES,
  SPECIAL_EFFECTS,
  type Check,
  type ItemKind,
  forgeGoal,
  forgeCrackLine,
  practiceSlipLine,
  siegeGoal,
  journeyGoal,
  dashGoal,
  brewGoal,
} from '@pianomg/keyquest-core';
import { DashRun } from './dashrun.js';
import { Cauldron, bottle } from './labart.js';
import { BackingSynth } from '@pianomg/accompaniment';
import { MineScene } from './mineart.js';
import { ScoreStrip } from './scorestrip.js';
import { TrackRun, type TrackScene } from './trackrun.js';
import { RhythmRun } from './rhythmrun.js';
import { GolemScene } from './golemart.js';
import { Battlefield, FIELD_H, FIELD_MIN_W } from './siegeart.js';
import { Checkup, type CheckupResult } from './checkup.js';
import { BEATS, PACES, RANGES, type PaceId, type RangeId } from './diag.js';
import { shareFiles } from './share.js';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { Share } from '@capacitor/share';
import { handBack } from '@pianomg/piano-connect';
import { CLOTH_COLOURS, DEFAULT_LOOK, EYE_COLOURS, HAIR_COLOURS, SKIN_TONES, type Look } from '@pianomg/keyquest-core';
import { WEAPON_PICTURE } from './weapons.js';
import { HERO_LIBRARY, drawDoll, fitTogether, loadLibrary, partsIn, type Extras } from './doll.js';
import { bringIn, progressCode, readProgressCode, suggestMatches, type Player as KqPlayer } from '@pianomg/keyquest-core';
import { ROUNDS, beginSpell, charge, costume, magicLevel, nextTowerSpell, recordRound, roundGold, roundPlan, spellRecord, spellbook, towerFloor, type Spell, type SpellRecord } from '@pianomg/keyquest-core';
import { SpellRun } from './spellrun.js';
import { SpellView } from './spellart.js';
import { SiegeRun } from './siegerun.js';
import { DrillView, type DrillTheme } from './drillview.js';
import { ForgeScene, itemPicture, outlinePicture } from './forgeart.js';
import { INTRO, checklist, forgerPop, forgerSays } from './forger.js';
import { addBanners, artUrl, buildVillageMap } from './art.js';
import { Inputs } from './inputs.js';
import { KeyStrip } from './keys.js';
import { GrandStave } from './stave.js';
import { Store, type InputChoice } from './store.js';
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
} from '@pianomg/piano-connect';
import { SET_NAMES, STYLE_TEXT, debrief, forgedLines, keyName, readinessText } from './text.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Screen = 'players' | 'home' | 'market' | 'mirror' | 'practice' | 'forge' | 'drill' | 'done' | 'forged' | 'gear' | 'siege' | 'siegedone' | 'diag' | 'settings' | 'dash' | 'dashdone' | 'lab' | 'labdone' | 'tavern' | 'taverndone' | 'mine' | 'minedone' | 'yard' | 'yarddone' | 'tower' | 'spelldone' | 'rack' | 'item';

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
  countIn: $('countIn'),
});
const scene = new ForgeScene($('forgeScene'));
const field = new Battlefield($('battlefield'));
const siege = new SiegeRun(field, strip, inputs, {
  title: $('drillTitle'),
  progress: $('progress'),
  feedback: $('feedback'),
  coming: $('hudComing'),
  stopped: $('hudStopped'),
  wall: $('hudWall'),
});

const dash = new DashRun(stave, strip, inputs, {
  title: $('drillTitle'),
  progress: $('progress'),
  feedback: $('feedback'),
  stave: $('stave'),
  clock: $('dashClock'),
  track: $('dashTrack'),
});

const checkup = new Checkup(inputs, new GrandStave($('diagStave')), new KeyStrip($<HTMLCanvasElement>('diagKeys')), {
  prompt: $('diagPrompt'),
  count: $('diagCount'),
  heard: $('diagHeard'),
  beats: $('diagBeats'),
});

inputs.onNote = (note) => {
  if (note.type === 'on') $('heard').textContent = `Heard: ${keyName(note.midi)}`;
  if (checkup.active) return checkup.picked(note);
  if (tavern.active) tavern.heardKey(note);
  else if (mineRun.active) mineRun.heardKey(note);
  else if (yard.active) yard.heardKey(note);
  else if (spellRun.active) spellRun.heardKey(note);
  else if (siege.active) siege.heard(note);
  else if (dash.active) dash.heard(note);
  else view.heard(note);
};
inputs.onStatus = (text) => ($('inputStatus').textContent = text);

/** Set once the runners exist: stops a tune, a ride, a march or a spell left part-way. */
let leaveJourney = () => {};
function show(screen: Screen) {
  // Leaving music part-way (home, back, anywhere): stop it and its music.
  if (screen !== 'drill') leaveJourney();
  document.body.dataset.screen = screen;
  if (screen === 'players') renderPlayers();
  if (screen === 'home') renderHome();
  if (screen === 'practice') refreshPractice(true);
  if (screen === 'forge') renderForge();
  if (screen === 'gear') renderGear();
  if (screen === 'market') renderMarket();
  if (screen === 'mirror') renderMirror();
  if (screen === 'siege') renderSiege();
  if (screen === 'dash') renderDash();
  if (screen === 'lab') renderLab();
  if (screen === 'rack') renderRack();
  if (screen === 'item') renderItem();
  if (screen === 'siege') drawTake('siege', 'siegeTake');
  if (screen === 'tavern') renderTavern();
  if (screen === 'mine') renderMine();
  if (screen === 'yard') renderYard();
  if (screen === 'tower') renderTower();
  if (screen === 'diag') renderDiag();
  if (screen === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

for (const back of document.querySelectorAll<HTMLButtonElement>('.back')) back.addEventListener('click', () => show('home'));

// ---- PianOMG ----
// Inside the PianOMG app: KeyQuest is held upright, and a button goes back to PianOMG.
if (store.pianomg) {
  if (Capacitor.isNativePlatform()) void ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => undefined);
  for (const b of document.querySelectorAll<HTMLButtonElement>('.toPianomg')) {
    b.hidden = false;
    b.addEventListener('click', async () => {
      store.persist();
      if (Capacitor.isNativePlatform()) await ScreenOrientation.unlock().catch(() => undefined);
      handBack();
      location.href = 'index.html';
    });
  }
}

// ---- Players ----
function renderPlayers() {
  const inside = !!store.pianomg;
  // Inside PianOMG the players are its pupils: added and removed there.
  $('addRow').hidden = inside;
  $('pupilsNote').hidden = !inside;
  $('pupilsNote').textContent = store.pupils.length
    ? 'Everyone practising in PianOMG plays here too. New players are added in PianOMG, as pupils.'
    : 'Add yourself in PianOMG first ("Who\'s practising?"), then come back to play.';
  $('playerList').replaceChildren(
    ...store.players.map((p) => {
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
/**
 * A new hero starts at the mirror: choose how they look before entering the village. (Automated
 * tests, opened with ?test, start in the village.)
 */
const WELCOME_AT_MIRROR = !new URLSearchParams(location.search).has('test');
let welcoming = false;
function renderHome() {
  const player = store.player;
  if (!player) return show('players');
  if (!player.look && WELCOME_AT_MIRROR) {
    welcoming = true;
    return show('mirror');
  }
  $('hello').textContent = `Hello, ${player.name}`;
  $('purse').textContent = player.gold ? `${player.gold} gold` : '';
  const held = ROADS.map((r) => player.waves[r.id] ?? 0).reduce((a, b) => Math.max(a, b), 0);
  const bests = DASH_LEVELS.filter((l) => player.dash[l.id]);
  const stars = bests.reduce((sum, l) => sum + Math.min(3, player.dash[l.id]!.stars), 0);
  $('dashSummary').textContent = bests.length
    ? `${stars} of ${DASH_LEVELS.length * 3} stars across the levels. Can you beat your best times?`
    : `Race through ${DASH_LENGTH} notes. How fast can you read them?`;
  const best = (['fields', 'valley', 'hills'] as const).map((r) => Math.max(journeyProgress(player, r, 'right').stage, journeyProgress(player, r, 'left').stage));
  $('tavernSummary').textContent = best.some((st) => st > 1)
    ? `With the band: ${ROUTES.map((r, i) => `${tavernTune(r.id).toLowerCase()}, stage ${best[i]}`).join('; ')}.`
    : 'Play your part with the village band: the gold notes, in time.';
  const deepest = SEAMS.map((m) => Math.max(mineProgress(player, m.id, 'right').stage, mineProgress(player, m.id, 'left').stage));
  $('mineSummary').textContent =
    deepest.some((st) => st > 1) || player.ore || player.gems
      ? `Ore ${player.ore ?? 0}, gems ${player.gems ?? 0}. Deepest: ${SEAMS.map((m, i) => `${m.name.replace('The ', '').toLowerCase()}, stage ${deepest[i]}`).join('; ')}.`
      : 'Ride the cart down the mine: read the music as it comes, and never stop.';
  const yardNow = rhythmProgress(player);
  const wallNow = wallProgress(player.wall ?? 0);
  $('yardSummary').textContent =
    yardNow.stage > 1 || yardNow.best || player.wall
      ? `Stage ${yardNow.stage} of ${RHYTHM_LAST_STAGE}: ${RHYTHM_STAGES[yardNow.stage].toLowerCase()}. The wall: ${wallNow.name.toLowerCase()}.`
      : 'Play the rhythm on any key, and the stone golem builds the village wall.';
  const magic = magicLevel(player);
  const learning = spellbook(player).learning.length;
  $('towerSummary').textContent =
    magic.learnt || learning
      ? `${magic.title}: ${magic.learnt} ${magic.learnt === 1 ? 'spell' : 'spells'} learnt${learning ? `, ${learning} on the go` : ''}.`
      : 'Learn spells: echo the mage, slowly at first, then up to speed.';
  $('labSummary').textContent = player.potions.length
    ? `${player.potions.length} of ${player.shelf} bottles on your shelf. Brew more from the notes you find hardest.`
    : 'Brew potions from the notes you find hardest. No clock.';
  $('defendSummary').textContent = held ? `Best so far: wave ${held} held. Ogres are gathering for the next.` : 'Ogres are coming. Read their boulders to stop them.';
  const { weapon, armour } = bestGear(player);
  const count = player.inventory.length;
  $('gearSummary').textContent =
    `In ${aOrThe(worn(player, 'outfit')!.name)}.` +
    (count === 0 ? '' : ` ${count} ${count === 1 ? 'thing' : 'things'} forged.`) +
    (weapon ? ` Best weapon: ${weapon.name}.` : '') +
    (armour ? ` Best armour: ${armour.name}.` : '') +
    (defence(player) ? ` Defence ${defence(player)}.` : '');
  // Anything newly earned waits at the Market.
  const earned = collectEarned(player);
  if (earned.length) store.persist();
  $('marketSummary').textContent = earned.length
    ? `Earned, waiting for you: ${earned.map((w) => w.name).join(' and ')}!`
    : 'Clothes and trinkets for your hero.';
  showIndicator();
}
$('inputChip').addEventListener('click', () => show('settings'));
$('toSettings').addEventListener('click', () => show('settings'));

// ---- Settings: the input, the piano, the microphone, players and help ----
definePianoConnect();
const pianoConnect = $<PianoConnectElement>('pianoConnect');
const micStrictBox = $<HTMLInputElement>('micStrict');
micStrictBox.checked = store.device.micStrict;
const KINDS: InputChoice[] = ['screen', 'midi', 'mic'];
const kindOf = (choice: InputChoice): InputKind => (choice === 'screen' ? 'screen' : choice);

/** The pianos Inputs says are connected, marked Bluetooth when it's the one the panel connected. */
let pianos: NativeMidiDevice[] = [];
inputs.onDevices = (devices) => {
  const bt = pianoConnect.bluetooth;
  pianos = devices.map((d) => ({ ...d, bluetooth: bt?.state === 'connected' && d.name === bt.piano?.name }));
  pianoConnect.devices = pianos;
  showIndicator();
};
pianoConnect.addEventListener('change', () => showIndicator());

function showIndicator() {
  const { text, ok } = inputIndicator(kindOf(store.device.input), pianos, pianoConnect.bluetooth);
  const chip = $('inputChip');
  chip.textContent = text;
  chip.classList.toggle('warn', !ok);
  const h = handoverButton(kindOf(store.device.input), pianoConnect.bluetooth);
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
  const h = handoverButton(kindOf(store.device.input), pianoConnect.bluetooth);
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


function renderSettings() {
  const current = store.device.input;
  $('inputChoices').replaceChildren(
    ...KINDS.map((choice) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(choice === current));
      b.textContent = INPUT_LABELS[kindOf(choice)];
      // Inside PianOMG the input is PianOMG's, chosen in its Settings.
      b.disabled = !!store.pianomg && choice !== current;
      b.addEventListener('click', () => chooseInput(choice));
      return b;
    }),
  );
  $('inputAbout').textContent = store.pianomg ? `${INPUT_ABOUT[kindOf(current)]} The input is chosen in PianOMG's Settings.` : INPUT_ABOUT[kindOf(current)];
  $('midiBox').hidden = current !== 'midi';
  $('micBox').hidden = current !== 'mic';
  $('timingBox').hidden = current === 'screen';
  const t = deviceLatency();
  const inside = !!store.pianomg;
  // Inside PianOMG there is one timing check, in PianOMG's Settings: this goes there.
  $('timingCheck').hidden = inside;
  $('timingInPianomg').hidden = !inside;
  $('timingStatus').textContent = inside
    ? t.checked
      ? `Checked in PianOMG: ${Math.round(t.seconds * 1000)} ms late, sound and piano together.`
      : 'Not checked yet. PianOMG\'s timing check takes about a minute, and KeyQuest uses it too.'
    : t.checked
      ? `Checked: ${Math.round(t.seconds * 1000)} ms late.`
      : 'Not checked yet for this piano or microphone.';
  renderPlayerAdmin();
}

function chooseInput(choice: InputChoice) {
  store.device.input = choice;
  store.persist();
  renderSettings();
  showIndicator();
  void inputs.connect();
}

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

/** Removing a player takes two taps, and says what will be lost. */
let removing: string | null = null;
function renderPlayerAdmin() {
  if (store.pianomg) {
    const note = document.createElement('p');
    note.className = 'about';
    note.textContent = `Players are PianOMG's pupils: ${store.players.map((p) => p.name).join(', ') || 'none yet'}. Add or remove them in PianOMG's Settings.`;
    $('playerAdmin').replaceChildren(note);
    renderMove();
    return;
  }
  renderMove();
  const rows = store.save.players.map((p) => {
    const row = document.createElement('div');
    row.className = 'playerrow';
    const name = document.createElement('span');
    name.textContent = p.name;
    const b = document.createElement('button');
    b.className = 'small';
    b.textContent = removing === p.id ? `Tap again to remove ${p.name} and all their progress` : 'Remove';
    b.addEventListener('click', () => {
      if (removing !== p.id) {
        removing = p.id;
        return renderPlayerAdmin();
      }
      removing = null;
      store.remove(p.id);
      if (!store.player) return show('players');
      renderPlayerAdmin();
    });
    row.append(name, b);
    return row;
  });
  const note = document.createElement('p');
  note.className = 'about';
  note.textContent = 'Add players from "Switch player" in the village.';
  $('playerAdmin').replaceChildren(...rows, note);
}

// ---- Moving progress from the KeyQuest app into PianOMG ----
// Two apps can't share storage, so the standalone app gives a code, and PianOMG's KeyQuest takes it.
let matching: Array<{ player: KqPlayer; pupil: string | null }> | null = null;
function renderMove() {
  const inside = !!store.pianomg;
  $('moveTitle').textContent = inside ? 'Bring progress from the KeyQuest app' : 'Move to PianOMG';
  $('moveAbout').textContent = inside
    ? 'In the old KeyQuest app, open Settings, "Move to PianOMG", and copy the code. Paste it here, then choose who each player is.'
    : 'KeyQuest now lives inside PianOMG. This code carries every player\'s gear and progress there: copy it (or share it to yourself), then paste it into KeyQuest\'s Settings inside PianOMG.';
  const code = $<HTMLTextAreaElement>('moveCode');
  code.readOnly = !inside;
  if (!inside) code.value = progressCode(store.save);
  else if (!matching) code.placeholder = 'Paste the code here';
  $('moveGo').textContent = inside ? (matching ? 'Bring them in' : 'Read the code') : 'Copy the code';
  $('moveShare').hidden = inside;
  renderMatches();
}
function renderMatches() {
  const box = $('moveMatch');
  if (!matching) return box.replaceChildren();
  const rows = matching.map((m, i) => {
    const row = document.createElement('div');
    row.className = 'playerrow';
    const label = document.createElement('label');
    label.textContent = `${m.player.name} (${m.player.gold} gold, ${m.player.inventory.length} item${m.player.inventory.length === 1 ? '' : 's'}) is `;
    const pick = document.createElement('select');
    pick.append(new Option('not brought in', ''), ...store.pupils.map((u) => new Option(u.name, u.id, false, u.id === m.pupil)));
    pick.addEventListener('change', () => {
      matching![i]!.pupil = pick.value || null;
    });
    label.append(pick);
    row.append(label);
    return row;
  });
  const warn = document.createElement('p');
  warn.className = 'about';
  warn.textContent = 'Each pupil chosen takes that player\'s progress, in place of anything they have played here so far.';
  box.replaceChildren(...rows, warn);
}
$('moveGo').addEventListener('click', async () => {
  const status = $('moveStatus');
  const code = $<HTMLTextAreaElement>('moveCode');
  if (!store.pianomg) {
    code.select();
    try {
      await navigator.clipboard.writeText(code.value);
      status.textContent = 'Copied. Now paste it into KeyQuest\'s Settings inside PianOMG.';
    } catch {
      status.textContent = 'Select the code and copy it, or use "Share the code".';
    }
    return;
  }
  if (!matching) {
    const save = readProgressCode(code.value);
    if (!save) {
      status.textContent = 'That isn\'t a KeyQuest code. Copy all of it from the old app and try again.';
      return;
    }
    if (!store.pupils.length) {
      status.textContent = 'Add the pupils in PianOMG first, then bring their progress in.';
      return;
    }
    matching = suggestMatches(save, store.pupils);
    status.textContent = `Found ${save.players.length} player${save.players.length === 1 ? '' : 's'}. Choose who each one is.`;
    return renderMove();
  }
  const n = bringIn(store.save, store.pupils, matching);
  matching = null;
  code.value = '';
  store.choose(store.save.current);
  status.textContent = n ? `Brought in ${n} player${n === 1 ? '' : 's'}.` : 'Nobody was chosen, so nothing changed.';
  renderSettings();
});
$('moveShare').addEventListener('click', async () => {
  const text = progressCode(store.save);
  try {
    if (Capacitor.isNativePlatform()) await Share.share({ title: 'KeyQuest progress', text, dialogTitle: 'Send the code to yourself' });
    else await navigator.share?.({ title: 'KeyQuest progress', text });
  } catch {
    // Closed the share sheet: nothing to do.
  }
});

let reportText = '';
$('makeReport').addEventListener('click', async () => {
  reportText = await compatibilityReport({
    app: 'KeyQuest',
    lines: [`Input: ${INPUT_LABELS[kindOf(store.device.input)]}`, `Pianos connected: ${pianos.map((d) => d.name).join(', ') || 'none'}`],
  });
  $<HTMLTextAreaElement>('reportText').value = reportText;
  $('reportStatus').textContent = '';
  $('reportBox').hidden = false;
});
$('shareReport').addEventListener('click', async () => {
  try {
    $('reportStatus').textContent = await shareFiles('KeyQuest compatibility report', reportText, [
      { name: 'keyquest-compatibility.txt', bytes: new TextEncoder().encode(reportText), mime: 'text/plain' },
    ]);
  } catch (error) {
    $('reportStatus').textContent = `Couldn't share: ${(error as Error).message}. Use Copy instead.`;
  }
});
$('copyReport').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(reportText);
    $('reportStatus').textContent = 'Copied.';
  } catch {
    $<HTMLTextAreaElement>('reportText').select();
    $('reportStatus').textContent = 'Select all and copy the text above.';
  }
});

$('toForge').addEventListener('click', () => show('forge'));
// The painted village map and the pictures at the top of each place (from art/, beside this page).
buildVillageMap(document.querySelector('#homeScreen .village')!);
addBanners();
$('toGear').addEventListener('click', () => show('gear'));
$('toMarket').addEventListener('click', () => show('market'));
$('toDefend').addEventListener('click', () => show('siege'));
$('toPractice').addEventListener('click', () => show('practice'));

/** The microphone's octave rule, applied to any drill. */
function withMicRule<T extends { judge?: object }>(settings: T): T {
  return store.device.micStrict ? { ...settings, judge: { ...settings.judge, micOctave: 'strict' as const } } : settings;
}

/** Give the stave whatever height the rest of the drill screen leaves, so the keyboard is never pushed off the bottom. */
function fitStave() {
  const main = document.querySelector('main')!;
  const style = getComputedStyle(main);
  const others = ['header', '#drillScreen .status', '#forgeScene', '#cauldron', '#belt', '#dashHud', '#heat', '#feedback', '#keys']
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
    if (dash.active) dash.draw();
    else view.draw();
  }
}

/** The battlefield takes whatever height the rest of the screen leaves. */
function fitBattlefield() {
  const others = ['header', '#drillScreen .status', '#siegeHud', '#feedback', '#keys']
    .map((sel) => document.querySelector<HTMLElement>(sel))
    .filter((el): el is HTMLElement => !!el && el.offsetParent !== null)
    .reduce((sum, el) => {
      const m = getComputedStyle(el);
      return sum + el.getBoundingClientRect().height + parseFloat(m.marginTop) + parseFloat(m.marginBottom);
    }, 0);
  const main = getComputedStyle(document.querySelector('main')!);
  const room = innerHeight - others - parseFloat(main.paddingTop) - parseFloat(main.paddingBottom) - 12;
  // No taller than the narrowest field needs at this width.
  $('battlefield').style.height = `${Math.max(110, Math.min(room, (($('battlefield').clientWidth || 600) * FIELD_H) / FIELD_MIN_W))}px`;
}

function drillScreen(mode: boolean | 'siege' | 'dash' | 'lab' | 'tavern' | 'mine' | 'yard' | 'spell') {
  const forge = mode === true;
  const battle = mode === 'siege';
  const journey = mode === 'tavern' || mode === 'mine' || mode === 'yard';
  $('cauldron').hidden = mode !== 'lab';
  $('mine').hidden = mode !== 'mine';
  $('yard').hidden = mode !== 'yard';
  $('spell').hidden = mode !== 'spell';
  $('scoreStrip').hidden = !journey;
  $('beatDots').hidden = !journey;
  if (journey || mode === 'spell') {
    $('belt').hidden = true;
    $('heat').hidden = true;
    $('forgeScene').hidden = true;
    $('battlefield').hidden = true;
    $('siegeHud').hidden = true;
    $('dashHud').hidden = true;
    $('stave').hidden = true;
    show('drill');
    return;
  }
  $('belt').hidden = true;
  $('dashHud').hidden = mode !== 'dash';
  if (mode === 'dash') $('heat').hidden = true;
  $('forgeScene').hidden = !forge;
  $('battlefield').hidden = !battle;
  $('siegeHud').hidden = !battle;
  $('stave').hidden = battle;
  if (battle) $('heat').hidden = true;
  show('drill');
  if (battle) {
    fitBattlefield();
    return;
  }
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
  const onMic = store.device.input === 'mic' && styleSelect.value === 'octaves';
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

const QUALITY_RANK: Record<Quality, number> = { cracked: 0, crude: 1, tempered: 2, fine: 3, flawless: 4 };

// ---- The Forge ----
type ForgeMode = 'practice' | 'hot' | 'master';
let forgeKind: ItemKind = 'weapon';
let forgeItemId: BlueprintId = WEAPONS[0]!.id;
let forgeMetal: MetalId = 'copper';
let forgeMode: ForgeMode = 'practice';
/** The Master Forger's welcome is open (for a new smith, or after "?"), and which part of it. */
let introStep: number | null = null;

/** The armour door: a knight's helm, so it reads as armour at a glance. */
const ARMOUR_DOOR = `<svg viewBox="0 0 200 112" aria-hidden="true"><g fill="none" stroke="#c08a00" stroke-width="2.4" stroke-linejoin="round">
<path d="M70 96 V52 Q70 14 100 12 Q130 14 130 52 V96 Q100 104 70 96 Z"/>
<path d="M76 50 H124 M76 58 H124" stroke-dasharray="4 3"/>
<path d="M100 12 V96" stroke-dasharray="4 3"/>
<path d="M82 72 h6 M82 80 h6 M112 72 h6 M112 80 h6"/>
<path d="M100 12 Q112 0 130 4 Q118 8 112 16" />
</g><rect x="76" y="51" width="48" height="6" rx="2" fill="#c08a00" opacity=".35"/></svg>`;

const KIND_NAMES: Record<ItemKind, string> = { weapon: 'Weapons', armour: 'Armour', special: 'Special items' };
const KIND_ABOUT: Record<ItemKind, string> = {
  weapon: 'Weapons train speed: a note or a short run at a time, against the clock.',
  armour: 'Armour trains steady reading: rows of notes, played straight through on a beat.',
  special: 'Special items cross the grand stave: notes on both staves in turn. Tools help elsewhere; rings and amulets bring richer rewards.',
};
const MODE_NAMES: Record<ForgeMode, string> = { practice: 'Practise', hot: 'Forge', master: 'Master forge' };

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

function forgeChoiceNow(): ForgeChoice {
  const key = forgeMode === 'hot' && keyOrderTaken && keyOrder ? { key: keyOrder } : {};
  return { metal: forgeMetal, blueprint: forgeItemId, hot: forgeMode !== 'practice', master: forgeMode === 'master', darkQuench: false, ...key };
}

/**
 * An order in a key: once Silver is found, the Forger sometimes has one for the piece on the anvil
 * ("in G major"), for extra gold. It is offered when the item or metal is chosen, kept until a
 * forging is done, and the pupil may take it or leave it.
 */
let keyOrder: number | null = null;
let keyOrderTaken = false;
let keyOrderFor = '';
function showKeyOrder() {
  const player = store.player;
  const box = $('forgeOrder');
  if (!player || forgeMode !== 'hot') {
    box.hidden = true;
    return;
  }
  const at = `${forgeItemId}/${forgeMetal}`;
  if (keyOrderFor !== at) {
    keyOrderFor = at;
    keyOrder = offerKeyOrder(player, Math.random, undefined, metalOf(forgeMetal).notes());
    keyOrderTaken = false;
  }
  // Patrons with gifts still to give can be asked for an order, whatever the Forger has.
  const fit = keysFor(player, metalOf(forgeMetal).notes());
  const seek = patronsToSeek(player).filter((k) => fit.includes(k) && k !== keyOrder);
  if (keyOrder === null && !seek.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const kids: HTMLElement[] = [];
  if (keyOrder !== null) {
    const key = keyOrder;
    const l = landOf(key);
    const btn = choiceButton(`${l.mark} ${keyOrderTaken ? 'Order taken' : 'An order'}: ${l.patron}`, keyOrderWords(key, !patronMet(player, key)), keyOrderTaken, true, () => {
      keyOrderTaken = !keyOrderTaken;
      renderItem();
    });
    btn.id = 'takeKeyOrder';
    kids.push(btn);
  }
  if (seek.length) {
    const row = Object.assign(document.createElement('p'), { className: 'note seek' });
    row.append(keyOrder === null ? 'Ask for an order: ' : 'Or ask: ');
    for (const k of seek) {
      const l = landOf(k);
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: `${l.mark} ${l.patron.replace(/^The /, 'the ')}` });
      b.dataset.seek = String(k);
      b.addEventListener('click', () => {
        keyOrder = k;
        keyOrderTaken = true;
        renderItem();
      });
      row.append(b, ' ');
    }
    kids.push(row);
  }
  box.replaceChildren(...kids);
}
function rememberForge() {
  const player = store.player;
  if (!player) return;
  Object.assign(player.choices, { forgeMetal, forgeBlueprint: forgeItemId, forgeMode, forgeKind });
  store.persist();
}

/** The hall: the Master Forger, the three doors, what's in stock, and a quick way back in. */
function renderForge() {
  const player = store.player;
  if (!player) return show('players');
  const c = player.choices;
  if (introStep === null && !c.forgeIntroSeen) introStep = 0;
  const hall = $('forgerHall');
  if (introStep !== null) {
    const step = introStep;
    const next = Object.assign(document.createElement('button'), { className: 'small', textContent: step < INTRO.length - 1 ? 'Next' : 'Got it' });
    next.addEventListener('click', () => {
      introStep = step < INTRO.length - 1 ? step + 1 : null;
      if (introStep === null) {
        player.choices.forgeIntroSeen = true;
        store.persist();
      }
      renderForge();
    });
    const row = Object.assign(document.createElement('div'), { className: 'row' });
    row.append(next);
    hall.replaceChildren(forgerSays(INTRO[step]!, [row]));
  } else {
    const made = player.inventory.length;
    hall.replaceChildren(forgerSays(made ? 'Back again? Good. What shall it be today?' : 'Choose what to make. Start with a weapon: the belt knife is a fine first piece.'));
  }
  // Carry on: straight back to the last item and step, if it can still be done.
  const last = { blueprint: c.forgeBlueprint, metal: c.forgeMetal, mode: c.forgeMode };
  const carry = $('carryOnRow');
  carry.hidden = true;
  if (isBlueprint(last.blueprint) && isMetal(last.metal) && (last.mode === 'practice' || last.mode === 'hot' || last.mode === 'master')) {
    const checks = last.mode === 'practice' ? [] : last.mode === 'hot' ? hotChecks(player, last.blueprint, last.metal) : masterChecks(player, last.blueprint, last.metal);
    if (openBlueprints(player).has(last.blueprint) && metalSuits(last.blueprint, last.metal).ok && allDone(checks)) {
      carry.hidden = false;
      const verb = last.mode === 'hot' && bestOf(player, last.blueprint) ? 'reforge' : MODE_NAMES[last.mode as ForgeMode].toLowerCase();
      $('carryOn').textContent = `Carry on: ${verb} the ${metalOf(last.metal).name.toLowerCase()} ${blueprintOf(last.blueprint).name.toLowerCase()}`;
    }
  }
  $('doors').replaceChildren(
    ...(['weapon', 'armour', 'special'] as const).map((kind) => {
      const n = rackCount(player, kind);
      const b = document.createElement('button');
      b.innerHTML = kind === 'armour' ? ARMOUR_DOOR : outlinePicture(kind === 'weapon' ? 'longsword' : 'ringoffortune', 'ready');
      b.append(KIND_NAMES[kind]);
      const caption = document.createElement('span');
      caption.textContent = `${n.forged} forged${n.ready ? `, ${n.ready} ready to make` : ''}`;
      b.append(caption);
      b.addEventListener('click', () => {
        forgeKind = kind;
        rememberForge();
        show('rack');
      });
      return b;
    }),
  );
  const ingots = METALS.filter((m) => (player.metals[m.id] ?? 0) > 0).map((m) => `${m.name.toLowerCase()} ×${player.metals[m.id]}`);
  $('stock').textContent = `Ingots: ${ingots.join(', ') || 'none'}. Blueprint scraps: ${player.scraps}. Raiders in Defend the Village carry both.`;
}
$('forgeHelp').addEventListener('click', () => {
  introStep = 0;
  renderForge();
});
$('carryOn').addEventListener('click', () => {
  const c = store.player?.choices;
  if (!c || !isBlueprint(c.forgeBlueprint) || !isMetal(c.forgeMetal)) return;
  forgeItemId = c.forgeBlueprint;
  forgeMetal = c.forgeMetal;
  forgeMode = c.forgeMode as ForgeMode;
  forgeKind = blueprintOf(forgeItemId).kind;
  void startForging();
});

/** The rack: one slot per item, by tier: forged, ready, locked (with what it needs) or a mystery. */
function renderRack() {
  const player = store.player;
  if (!player) return show('players');
  $('rackTitle').textContent = KIND_NAMES[forgeKind];
  $('rackAbout').textContent = KIND_ABOUT[forgeKind];
  const r = rack(player, forgeKind);
  const els: HTMLElement[] = [];
  for (const tier of r.tiers) {
    els.push(Object.assign(document.createElement('p'), { className: 'racktier', textContent: tier.name }));
    const row = Object.assign(document.createElement('div'), { className: 'rackrow' });
    for (const slot of tier.slots) {
      const b = document.createElement('button');
      b.className = `slot ${slot.state}`;
      b.innerHTML = slot.best ? itemPicture(slot.best) : outlinePicture(slot.blueprint.id, slot.state === 'forged' ? 'ready' : slot.state);
      const name = slot.state === 'mystery' ? '???' : slot.blueprint.name;
      b.append(Object.assign(document.createElement('strong'), { textContent: name }));
      const caption =
        slot.state === 'forged'
          ? `${slot.best!.master ? 'Master-forged' : QUALITY_NAMES[slot.best!.quality]} ${metalOf(slot.best!.metal).name.toLowerCase()}`
          : slot.state === 'ready'
            ? 'Ready to make'
            : slot.state === 'locked'
              ? 'Locked'
              : 'Keep forging to find out';
      b.append(Object.assign(document.createElement('small'), { textContent: caption }));
      b.addEventListener('click', () => {
        if (slot.state === 'forged' || slot.state === 'ready') {
          forgeItemId = slot.blueprint.id;
          rememberForge();
          show('item');
        } else lockedSays(slot.blueprint.id, slot.state);
      });
      row.append(b);
    }
    els.push(row);
  }
  if (r.hidden) els.push(Object.assign(document.createElement('p'), { className: 'note', textContent: `And ${r.hidden} more beyond, for the smiths who get that far.` }));
  $('rack').replaceChildren(...els);
}
$('rackBack').addEventListener('click', () => show('forge'));

/** The Master Forger at a locked slot: what it needs, and the blueprint pieced together if the scraps are there. */
function lockedSays(id: BlueprintId, state: string) {
  const player = store.player!;
  if (state === 'mystery') {
    forgerPop("Ha! Not yet. You'll see that one when you've earned it. Keep forging.");
    return;
  }
  const b = blueprintOf(id);
  const checks = unlockChecks(player, id);
  const extra: Node[] = [checklist(checks)];
  const next = nextToPiece(player, b.kind);
  if (next?.id === id && player.scraps >= scrapCost(id)) {
    const piece = Object.assign(document.createElement('button'), { className: 'small', textContent: `Piece the blueprint together (${scrapCost(id)} scraps)` });
    piece.addEventListener('click', () => {
      pieceTogether(player, id);
      store.persist();
      renderRack();
      lockedSays(id, 'locked');
    });
    const row = Object.assign(document.createElement('div'), { className: 'row' });
    row.append(piece);
    extra.push(row);
  } else if (!heldBlueprints(player).has(id) && next && next.id !== id) {
    extra.push(Object.assign(document.createElement('p'), { textContent: `Blueprints come together in order: the ${next.name.toLowerCase()} first.` }));
  }
  forgerPop(`The ${b.name.toLowerCase()}? Bring me two things.`, extra);
}

/** The item: its picture, the metal, and what can be done: practise, forge or reforge, master forge. */
function renderItem() {
  const player = store.player;
  if (!player) return show('players');
  const b = blueprintOf(forgeItemId);
  forgeKind = b.kind;
  const found = METALS.filter((m) => metalsFound(player).has(m.id));
  const c = player.choices;
  if (!found.some((m) => m.id === forgeMetal)) forgeMetal = isMetal(c.forgeMetal) && found.some((m) => m.id === c.forgeMetal) ? c.forgeMetal : found[0]!.id;
  if (!metalSuits(b.id, forgeMetal).ok) forgeMetal = found.find((m) => metalSuits(b.id, m.id).ok)?.id ?? forgeMetal;
  const best = bestOf(player, b.id);
  $('itemTitle').textContent = b.name;
  $('itemPicture').innerHTML = best ? itemPicture(best) : outlinePicture(b.id, 'ready');
  $('itemAbout').textContent = `${TIERS[b.tier as TierId].name}: ${b.about.toLowerCase()}.${b.kind === 'special' ? ` ${SPECIAL_EFFECTS[b.id] ?? ''}` : ''}`;
  $('itemBest').textContent = best ? `On your rack: ${best.name} (${b.kind === 'weapon' ? 'attack' : b.kind === 'armour' ? 'defence' : 'power'} ${best.power}).` : 'Not made yet.';
  // One of each on the rack: a piece not wanted can be sold, or smelted down for metal.
  const part = $('itemPart');
  part.replaceChildren();
  if (best) {
    const sell = Object.assign(document.createElement('button'), { className: 'small', textContent: `Sell (${sellPrice(best)} gold)` });
    const smelt = Object.assign(document.createElement('button'), { className: 'small', textContent: `Smelt (+${smeltBack(best)} ${metalOf(best.metal).name.toLowerCase()})` });
    const confirm = (what: 'sell' | 'smelt') => {
      const yes = Object.assign(document.createElement('button'), { className: 'small', textContent: what === 'sell' ? `Sell it for ${sellPrice(best)} gold` : `Smelt it for ${smeltBack(best)} ${metalOf(best.metal).name.toLowerCase()}` });
      yes.addEventListener('click', () => {
        if (what === 'sell') sellItem(player, best.id);
        else smeltItem(player, best.id);
        store.persist();
        document.querySelector('.forgerpop')?.remove();
        renderItem();
      });
      const row = Object.assign(document.createElement('div'), { className: 'row' });
      row.append(yes);
      forgerPop(
        what === 'sell'
          ? `Sell your ${best.name.toLowerCase()}? You keep the skill: you can always forge another.`
          : `Melt your ${best.name.toLowerCase()} down? You keep the skill, and get some of the metal back.`,
        [row],
        'No, keep it',
      );
    };
    sell.addEventListener('click', () => confirm('sell'));
    smelt.addEventListener('click', () => confirm('smelt'));
    part.append(sell, ' ', smelt);
  }

  $('itemMetals').replaceChildren(
    ...found.map((m) => {
      const suits = metalSuits(b.id, m.id);
      const have = player.metals[m.id] ?? 0;
      const passes = metalPasses(player, m.id);
      const note = !suits.ok
        ? suits.why
        : `${m.about}. ${have} ${have === 1 ? 'ingot' : 'ingots'}. ${metalOpen(player, m.id) ? 'Open for forging.' : `Perfect practices ${Math.min(passes, passesNeeded(m.id))} of ${passesNeeded(m.id)}.`}`;
      return choiceButton(m.name, note, m.id === forgeMetal, suits.ok, () => {
        forgeMetal = m.id;
        rememberForge();
        renderItem();
      }, m.colour);
    }),
  );

  const made = !!best;
  const modes: Array<{ mode: ForgeMode; title: string; about: string; checks: Check[] }> = [
    {
      mode: 'practice',
      title: 'Practise',
      about: 'Cold metal: no clock, nothing made. Every note right first time and it passes.' + (b.kind === 'armour' ? ' Armour is more notes, so a slip in twelve is allowed.' : ''),
      checks: [],
    },
    {
      mode: 'hot',
      title: made ? 'Reforge' : 'Forge',
      about: made ? `Make it again, to beat your best (${best!.master ? 'Master-forged' : QUALITY_NAMES[best!.quality]}).` : 'Make it for real: against the clock, from ingots.',
      checks: hotChecks(player, b.id, forgeMetal),
    },
    { mode: 'master', title: 'Master forge', about: 'No landmark lines, a fiercer heat, more strikes, no potions. For the finest piece there is.', checks: masterChecks(player, b.id, forgeMetal) },
  ];
  if (modes.find((x) => x.mode === forgeMode && !allDone(x.checks))) forgeMode = 'practice';
  $('modes').replaceChildren(
    ...modes.map((x) => {
      const open = allDone(x.checks);
      const btn = choiceButton(x.title, x.about, x.mode === forgeMode, true, () => {
        if (!open) {
          forgerOnMode(x.mode, x.checks);
          return;
        }
        forgeMode = x.mode;
        rememberForge();
        renderItem();
      });
      if (!open) btn.setAttribute('aria-disabled', 'true');
      if (x.checks.length) btn.append(checklist(x.checks));
      return btn;
    }),
  );
  $('forgeTakeBox').hidden = forgeMode !== 'hot';
  if (forgeMode === 'hot') drawTake('forge', 'forgeTake');
  $('startForge').textContent = forgeMode === 'practice' ? 'Practise' : forgeMode === 'master' ? 'Master forge' : made ? 'Reforge' : 'Forge it';
  // What this forging must reach: practice says so on its own button; forging and reforging here.
  $('forgeGoal').textContent = forgeMode === 'hot' ? forgeGoal(b.id, forgeMetal) : '';
  $('forgeGoal').hidden = forgeMode !== 'hot';
  showKeyOrder();
  if (forgeMode === 'hot' && keyOrderTaken && keyOrder) $('startForge').textContent += ` for ${landOf(keyOrder).patron.replace(/^The /, 'the ')}`;
}
$('itemBack').addEventListener('click', () => show('rack'));

/** The Master Forger explains why a step isn't open yet. */
function forgerOnMode(mode: ForgeMode, checks: readonly Check[]) {
  const words = mode === 'master' ? 'The master forge is for those who have made this piece Flawless. Show me that first.' : 'Not at the fire yet. Here is what I need to see:';
  forgerPop(words, [checklist(checks)]);
}

/** Smithing words and pictures for a forging: strikes, cracks or dents, cooling and sparks. */
interface ForgePotions {
  /** Potions taken to the anvil, used when needed. */
  satchel: Satchel;
  /** Wrong keys forgiven by a steady hand. */
  forgiven: number;
  /** Strikes a potion of clarity still lights. */
  clarity: number;
  /** Called when clarity lights the lines (so a dark quench isn't one after all). */
  lit(): void;
}

function forgeTheme(armour: boolean, beat: boolean, potions: ForgePotions, practice = false, crackLine: (cracks: number) => string = () => ''): DrillTheme {
  let cracked = false;
  let lapsed = false;
  /** Wrong keys that counted, for the one word when Fine is out of reach. */
  let cracks = 0;
  return {
    prompt: (item) => {
      cracked = false;
      lapsed = false;
      if (item.notes.length === 1) return undefined;
      return beat ? `Read ahead and play straight through, on the beat.` : armour ? 'Link these rings, left to right.' : 'Strike these left to right.';
    },
    hit: () => scene.strike(),
    wrong: (w) => {
      // Potions taken to the anvil work by themselves: clarity lights the way, a steady hand holds.
      let lit = '';
      if (potions.clarity === 0) {
        const c = potions.satchel.use('clarity');
        if (c) {
          potions.clarity = potionAmount(c);
          potions.lit();
          view.setClarity(true);
          lit = ` Your potion of clarity lights every landmark for ${potions.clarity} strikes.`;
        }
      }
      showBelt(potions.satchel);
      if (potions.satchel.use('steady')) {
        potions.forgiven++;
        showBelt(potions.satchel);
        return `That was ${w.played}, but your steady hand held: no ${armour ? 'dent' : 'crack'}. Try again.${lit}`;
      }
      cracked = true;
      cracks++;
      const below = crackLine(cracks);
      const more = below ? ` ${below}` : '';
      if (lit) return `That was ${w.played}: ${armour ? 'a dent' : 'a crack'}.${lit}${more}`;
      return (armour ? `That was ${w.played}: a dent in the plate. Try again.` : `That was ${w.played}: the steel cracked. Try again.`) + more;
    },
    lapse: () => {
      lapsed = true;
      return 'A ring missed the beat. Keep going!';
    },
    fizzle: () => 'Too much hammering! Let the metal settle, then read the note.',
    itemDone: (r) => {
      scene.finish(r.index, cracked ? 'cracked' : r.outcome === 'timeout' || lapsed ? 'cooled' : 'done');
      if (potions.clarity > 0 && --potions.clarity === 0) view.setClarity(false);
      if (r.outcome === 'timeout') return armour ? 'Out of time for that row. Here it is, in green.' : 'The metal cooled. Here it is, in green: reheat and carry on.';
      if (lapsed && !cracked) return 'Row done, with a gap: keep to the beat.';
      if (r.outcome === 'recovered') return armour ? 'Row done, with a dent.' : 'Found it. On to the next.';
      const reaction = r.notes[r.notes.length - 1]?.reaction;
      if (armour) return r.notes.length > 1 ? 'Row linked!' : 'Clang!';
      // Practice has no clock: no times shown.
      return r.notes.length === 1 && reaction != null && !practice ? `Clang! ${reaction.toFixed(1)} s` : 'Clang!';
    },
    // The bar shows the time left, cooling gently from orange to red; the metal on the anvil cools with it.
    calmClock: true,
    tick: (share) => {
      if (share !== null) scene.setHeat(Math.sqrt(share));
    },
  };
}

/** Practise, forge or master-forge the chosen item, in the chosen metal. */
async function startForging() {
  const player = store.player;
  if (!player) return show('players');
  const choice = forgeChoiceNow();
  const b = blueprintOf(choice.blueprint);
  const m = metalOf(choice.metal);
  const checks = forgeMode === 'practice' ? [] : forgeMode === 'hot' ? hotChecks(player, b.id, m.id) : masterChecks(player, b.id, m.id);
  if (!allDone(checks) || !metalSuits(b.id, m.id).ok) return show('item');
  rememberForge();
  await inputs.connect();
  drillScreen(true);
  const strikes = choice.hot ? strikesFor(choice) : PRACTICE_STRIKES;
  scene.start(choice.blueprint, choice.metal, strikes);
  // Potions go to the anvil for hot forging; a master forging allows none.
  const satchel = new Satchel(player, forgeMode === 'hot' ? takenFor('forge') : []);
  const potions: ForgePotions = {
    satchel,
    forgiven: 0,
    clarity: 0,
    lit: () => {
      if (!forgeLandmarks(choice)) choice.lit = true;
    },
  };
  const mode = forgeMode;
  view.run({
    title: `${mode === 'practice' ? 'Practice' : mode === 'master' ? 'Master forging' : 'Forging'}: ${m.name.toLowerCase()} ${b.name.toLowerCase()}${choice.key ? `, for ${landOf(choice.key).patron.replace(/^The /, 'the ')}` : ''}`,
    settings: withMicRule(forgeDrill(choice, store.stats)),
    landmarks: forgeLandmarks(choice),
    theme: forgeTheme(
      b.kind === 'armour',
      b.kind === 'armour' && choice.hot,
      potions,
      !choice.hot,
      // One word when a wrong key puts the goal out of reach this time: Fine when forging, a pass when practising.
      choice.master ? undefined : choice.hot ? (n) => forgeCrackLine(n, b.id, m.id) : (n) => practiceSlipLine(n, b.id, m.id),
    ),
    countIn: choice.hot ? 3 : 0,
    onFinished: (summary, results) => {
      store.persist();
      // Stopped part-way: nothing made, but the notes played still count in the record.
      if (results.length < strikes) return show('item');
      const charmed = charms(player);
      if (!choice.hot) {
        // Practice makes nothing. A perfect one is a pass, and passes open the fire.
        const judged = judgePractice(b.kind, results);
        const opened = recordPractice(player, choice, judged);
        const gold = withFortune(practiceGold(judged.notes - judged.slips), charmed);
        player.gold += gold;
        store.persist();
        $('forgedCard').hidden = true;
        $('forgedTitle').textContent = judged.passed ? 'Practice passed!' : 'Practice done';
        const passes = metalPasses(player, m.id);
        const need = passesNeeded(m.id);
        let says: string;
        if (!judged.passed)
          says = `${judged.slips} ${judged.slips === 1 ? 'slip' : 'slips'}${judged.allowed ? `, and I allow ${judged.allowed}` : ''}. Practice passes when every note is right first time. Take your time: there's no clock.`;
        else if (opened.metalOpened) says = `That's the one. ${m.name} is open for the fire.`;
        else if (passes < need) says = `A clean practice. ${need - passes} more in ${m.name.toLowerCase()} and I'll let you at the fire.`;
        else says = 'Clean work. Keep it up.';
        const todo = hotChecks(player, b.id, m.id).filter((c) => !c.done);
        if (judged.passed && !todo.length) says += ` You can forge the ${b.name.toLowerCase()} now.`;
        $('forgedForger').replaceChildren(forgerSays(says, todo.length && judged.passed ? [checklist(hotChecks(player, b.id, m.id))] : []));
        const lines = [
          `${judged.notes - judged.slips} of ${judged.notes} notes right first time.`,
          `+${gold} gold for the practice. You have ${player.gold}.`,
          ...debrief(summary).filter((l) => l.startsWith('Needs work') || l.startsWith('Mix-ups')),
        ];
        $('forgedLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
        $('forgeAgain').textContent = 'Practise again';
        if (judged.passed && !todo.length) {
          forgeMode = 'hot';
          rememberForge();
          $('forgeAgain').textContent = bestOf(player, b.id) ? 'Reforge it' : 'Forge it';
        }
        return show('forged');
      }
      const before = { blueprints: openBlueprints(player), master: masterOpen(player, b.id) };
      const score = scoreForging(results, potions.forgiven);
      const heat = { open: true, reason: '' };
      const item = forgeItem(choice, results, Date.now(), potions.forgiven);
      const previous = bestOf(player, b.id);
      const kept = keepForging(player, item);
      spendIngots(player, choice);
      store.persist();
      $('forgedCard').hidden = false;
      $('forgedTitle').textContent = previous && !kept.kept ? 'Forged, but not your best' : item.quality === 'cracked' ? 'Forged, but cracked' : item.master ? 'Master-forged!' : previous ? 'Reforged: a better one!' : 'Forged!';
      $('forgedPicture').innerHTML = itemPicture(item);
      $('forgedName').textContent = item.name;
      $('forgedPower').textContent = `${b.kind === 'weapon' ? 'Attack' : b.kind === 'armour' ? 'Defence' : 'Power'} ${item.power}`;
      const lines = forgedLines({ ...item, armour: b.kind === 'armour' }, score, summary, heat);
      if (potions.forgiven) lines.unshift(`Your steady hand saved ${potions.forgiven === 1 ? 'a strike' : `${potions.forgiven} strikes`}.`);
      const left = player.metals[choice.metal] ?? 0;
      lines.push(`Used ${ingotCost(b.id)} ${m.name.toLowerCase()} ${ingotCost(b.id) === 1 ? 'ingot' : 'ingots'}: ${left} left.`);
      if (b.kind === 'special') lines.push(SPECIAL_EFFECTS[b.id] ?? '');
      // An order in a key pays extra; a new order comes with the next forging.
      let keyWords = '';
      if (choice.key) {
        const order = recordKeyOrder(player, item.quality);
        const l = landOf(choice.key);
        meetPatron(player, choice.key);
        lines.push(`${l.mark} ${l.patron} paid ${order.gold} gold extra. You have ${player.gold}.`);
        lines.push(...giftWords(player, choice.key, recordKeyWork(player, choice.key)));
        if (order.newKeys.length) keyWords = ` Word of your work has spread: ${order.newKeys.map((k) => landOf(k).patron.replace(/^The /, 'the ')).join(' and ')} will send orders too.`;
        store.persist();
      }
      keyOrderFor = '';
      // The Master Forger's verdict: a new best, the master forge, and what comes next.
      const newBlueprints = BLUEPRINTS.filter((x) => openBlueprints(player).has(x.id) && !before.blueprints.has(x.id));
      const words: string[] = [];
      if (previous && kept.kept) words.push(`Better than your last: this one takes its place on the rack, and the old one goes for scrap.`);
      else if (previous) words.push(`Your ${previous.master ? 'master-forged' : QUALITY_NAMES[previous.quality].toLowerCase()} one is still the better, so it stays on the rack. The skill counts all the same.`);
      if (!before.master && masterOpen(player, b.id)) words.push('Flawless! The master forge is open to you for this piece.');
      for (const x of newBlueprints) words.push(`And the ${x.name.toLowerCase()} is open to you now.`);
      const list = listOfKind(b.kind);
      const next = list[list.findIndex((x) => x.id === b.id) + 1];
      const extra: Node[] = [];
      if (next && !openBlueprints(player).has(next.id)) {
        words.push(skilledFor(player, next.id) ? `You have the skill for the ${next.name.toLowerCase()}.` : `Forge it Fine or better for the skill to make the ${next.name.toLowerCase()}.`);
        extra.push(checklist(unlockChecks(player, next.id)));
      }
      $('forgedForger').replaceChildren(forgerSays((words.join(' ') || 'Good work.') + keyWords, extra));
      $('forgedLines').replaceChildren(...lines.filter(Boolean).map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      const again = forgeMode === 'master' ? masterChecks(player, b.id, m.id) : hotChecks(player, b.id, m.id);
      $('forgeAgain').textContent = allDone(again) ? (forgeMode === 'master' ? 'Master forge again' : 'Reforge it') : 'Back to the item';
      show('forged');
    },
  });
  if (forgeMode === 'hot') showBelt(satchel);
  settleStave();
}
$('startForge').addEventListener('click', () => void startForging());
$('forgeAgain').addEventListener('click', () => {
  const player = store.player;
  if (!player) return;
  const checks = forgeMode === 'practice' ? [] : forgeMode === 'hot' ? hotChecks(player, forgeItemId, forgeMetal) : masterChecks(player, forgeItemId, forgeMetal);
  if (allDone(checks)) void startForging();
  else show('item');
});
$('forgedItem').addEventListener('click', () => show('item'));
$('forgedGear').addEventListener('click', () => show('gear'));

// ---- Defend the Village ----
let siegeChoice: { roads: RoadsId; wave: number; key?: number; called?: number } = { roads: 'green', wave: 1 };

function renderSiege() {
  const player = store.player;
  if (!player) return show('players');
  const saved = player.choices.siegeRoads;
  if (typeof saved === 'string' && ROADS.some((r) => r.id === saved)) siegeChoice.roads = saved as RoadsId;
  siegeChoice.wave = nextWave(player, siegeChoice.roads);
  drawSiegeChoices();
}
function drawSiegeChoices() {
  const player = store.player!;
  $('roads').replaceChildren(
    ...ROADS.map((r) =>
      choiceButton(`${r.name}`, `${r.about}. Next: wave ${nextWave(player, r.id)}`, r.id === siegeChoice.roads, true, () => {
        siegeChoice = { roads: r.id, wave: nextWave(player, r.id), called: siegeChoice.called };
        player.choices.siegeRoads = r.id;
        store.persist();
        drawSiegeChoices();
      }),
    ),
  );
  const top = nextWave(player, siegeChoice.roads);
  siegeChoice.wave = Math.max(1, Math.min(top, siegeChoice.wave));
  const w = waveOf(siegeChoice.wave);
  $('waveNumber').textContent = `${siegeChoice.wave}`;
  $<HTMLButtonElement>('waveDown').disabled = siegeChoice.wave <= 1;
  $<HTMLButtonElement>('waveUp').disabled = siegeChoice.wave >= top;
  const kinds = [...new Set(w.kinds)];
  siegeChoice.key = waveLand(player, siegeChoice.roads, siegeChoice.wave, siegeChoice.called);
  const from = siegeChoice.key ? landOf(siegeChoice.key) : null;
  showClans(player);
  $('waveAbout').textContent =
    (from ? `${from.mark} ${from.raiders}! ` : '') +
    `${w.count} ${siegeChoice.roads === 'green' ? 'vulture flocks' : 'raiders'}, ${w.concurrent === 1 ? 'one at a time' : `up to ${w.concurrent} at once`}` +
    (kinds.includes('chieftain') ? ', and a chieftain' : kinds.includes('brute') ? ', with brutes' : '') +
    '.';
  $('siegeGoal').textContent = siegeGoal(w.walls);
  const { weapon } = bestGear(player);
  const power = weapon?.power ?? 2;
  const hits = kinds.map((k) => `${k === 'grunt' ? 'ogres' : k === 'brute' ? 'brutes' : 'the chieftain'} ${hitsFor(k, power) === 1 ? 'in one hit' : `in ${hitsFor(k, power)} hits`}`);
  $('weaponLine').textContent = weapon
    ? `You fight with your ${weapon.name} (attack ${weapon.power}): ${hits.join(', ')}. Better weapons from the Forge mean fewer hits.`
    : `With nothing forged yet, you fight with a stout stick: ${hits.join(', ')}. A weapon from the Forge would help.`;
}
/** Calling out a land's raiders (on the roads), to seek its patron's gifts. */
function showClans(player: NonNullable<typeof store.player>) {
  const box = $('siegeClans');
  const clans = patronsToSeek(player);
  if (siegeChoice.roads === 'green' || !clans.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const row = Object.assign(document.createElement('p'), { className: 'note seek', textContent: 'Call out raiders: ' });
  for (const k of clans) {
    const l = landOf(k);
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: `${l.mark} ${l.raiders}` });
    b.dataset.clan = String(k);
    b.setAttribute('aria-pressed', String(siegeChoice.called === k));
    b.addEventListener('click', () => {
      siegeChoice.called = siegeChoice.called === k ? undefined : k;
      renderSiege();
    });
    row.append(b, ' ');
  }
  box.replaceChildren(row);
}
$('waveDown').addEventListener('click', () => {
  siegeChoice.wave--;
  drawSiegeChoices();
});
$('waveUp').addEventListener('click', () => {
  siegeChoice.wave++;
  drawSiegeChoices();
});

let lastSiege: { roads: RoadsId; wave: number; held: boolean; called?: number } | null = null;
async function startSiege() {
  const player = store.player;
  if (!player) return show('players');
  await inputs.connect();
  // Every third wave past the green may come from one of the lands the pupil knows.
  const choice = { ...siegeChoice, key: waveLand(player, siegeChoice.roads, siegeChoice.wave, siegeChoice.called) };
  const w = waveOf(choice.wave);
  const base = siegeTargets(choice, bestGear(player).weapon, store.stats);
  // Vultures keep a flock's width apart, which depends on how long the road is on this screen.
  const settings = withMicRule({ ...base, convoy: base.convoy && { sides: base.convoy.sides, get gap() { return field.flockGap(); } } });
  drillScreen('siege');
  // Potions taken into battle work by themselves when needed.
  const satchel = new Satchel(player, takenFor('siege'));
  const useUp = (kind: PotionId, act: (p: Potion) => void) => {
    const p = satchel.use(kind);
    if (p) act(p);
    showBelt(satchel);
  };
  siege.run({
    onWrong: () => useUp('clarity', (p) => siege.lightLandmarks(claritySeconds(p))),
    onBreach: () => useUp('mending', () => siege.mend()),
    onNear: () => useUp('slowing', (p) => siege.hold(potionAmount(p))),
    title: innerWidth < 600 ? 'Defend!' : `Defend the Village: ${choice.key ? landOf(choice.key).raiders : roadsOf(choice.roads).name}`,
    waveNumber: choice.wave,
    walls: w.walls,
    settings,
    landmarks: true,
    key: choice.key ?? 0,
    onFinished: ({ finished, defeatedKinds, session, completed }) => {
      store.persist();
      if (!completed) return show('siege');
      const charmed = charms(player);
      const rewards = siegeRewards(defeatedKinds as OgreKind[], finished.breaches, finished.held, Math.random, choice, charmed);
      rewards.gold = withFortune(rewards.gold, charmed);
      const before = metalsFound(player);
      recordDefence(player, choice, rewards);
      store.persist();
      lastSiege = { ...choice, held: finished.held };
      const gifts = choice.key ? giftWords(player, choice.key, recordKeyWork(player, choice.key)) : [];
      if (gifts.length) store.persist();
      $('siegeTitle').textContent = choice.key
        ? finished.held
          ? `The village held! The ${landOf(choice.key).raiders} are beaten.`
          : `The wall fell. The ${landOf(choice.key).raiders} were too much this time.`
        : finished.held
          ? `The village held! Wave ${choice.wave} beaten.`
          : `The wall fell. Wave ${choice.wave} was too much this time.`;
      const asked = session.results.length;
      const firstTry = session.results.filter((r) => r.outcome === 'clean').length;
      const lines = [
        `You stopped ${finished.defeated} of ${w.count} ogres${finished.breaches ? `; ${finished.breaches} reached the wall` : ', and none reached the wall'}.`,
        asked ? `${firstTry} of ${asked} boulders read right first time (${Math.round((firstTry / asked) * 100)}%).` : '',
        rewards.gold ? `+${rewards.gold} gold. You now have ${player.gold}.` : `No gold this time. You have ${player.gold}.`,
        metalLine(rewards.metals, before),
        rewards.scraps
          ? `Found ${rewards.scraps === 1 ? 'a blueprint scrap' : `${rewards.scraps} blueprint scraps`}. You have ${player.scraps}: piece blueprints together at the Forge.`
          : '',
        ...debrief(finished).filter((l) => l.startsWith('Needs work') || l.startsWith('Mix-ups') || l.startsWith('Most mistakes') || l.startsWith('Several') || l.startsWith('Slowed down')),
        ...gifts,
        finished.held ? `Wave ${choice.wave + 1} is ready when you are.` : 'Try the wave again, or forge a stronger weapon first.',
      ].filter(Boolean);
      $('siegeLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      $('siegeAgain').textContent = finished.held ? 'Next wave' : 'Try again';
      show('siegedone');
    },
  });
  showBelt(satchel);
}
$('startSiege').addEventListener('click', () => void startSiege());
$('siegeAgain').addEventListener('click', () => {
  if (!lastSiege) return show('siege');
  siegeChoice = { roads: lastSiege.roads, wave: lastSiege.held ? lastSiege.wave + 1 : lastSiege.wave, called: lastSiege.called };
  void startSiege();
});
$('siegeChange').addEventListener('click', () => show('siege'));

// ---- Potions taken into a game ----
/** Potions chosen to take, by place: the player's own potion objects, from the shelf. */
const toTake: Record<PotionPlace, Set<Potion>> = { siege: new Set(), forge: new Set() };

/** The potions chosen for a place that are still on the shelf. */
function takenFor(place: PotionPlace): Potion[] {
  const player = store.player;
  return player ? player.potions.filter((p) => toTake[place].has(p)) : [];
}

/** Choose potions to take, before a battle or a hot forging: a toggle for each that works there. */
function drawTake(place: PotionPlace, hostId: string) {
  const host = $(hostId);
  const player = store.player;
  if (!player) return;
  const list = player.potions.filter((p) => potionKind(p.potion).where.includes(place));
  for (const p of [...toTake[place]]) if (!list.includes(p)) toTake[place].delete(p);
  if (!list.length) {
    host.replaceChildren(Object.assign(document.createElement('p'), { className: 'note', textContent: 'No potions for this on your shelf. Brew some in the Alchemy Lab.' }));
    return;
  }
  host.replaceChildren(
    ...list.map((p) => {
      const b = document.createElement('button');
      b.className = 'choice take';
      b.setAttribute('aria-pressed', String(toTake[place].has(p)));
      b.innerHTML = bottle(p, 26);
      const text = document.createElement('span');
      text.innerHTML = '<strong></strong><span></span>';
      text.querySelector('strong')!.textContent = potionName(p);
      text.querySelector('span')!.textContent = `${potionAbout(p)} ${WHEN_NEEDED[p.potion]}`;
      b.append(text);
      b.addEventListener('click', () => {
        if (toTake[place].has(p)) toTake[place].delete(p);
        else toTake[place].add(p);
        drawTake(place, hostId);
      });
      return b;
    }),
    Object.assign(document.createElement('p'), { className: 'note', textContent: 'Potions you take work by themselves when they are needed. Any not needed come back to your shelf.' }),
  );
}

/** The potions taken, beside the battle or the anvil: faded once used up. Not buttons: hands stay on the keys. */
function showBelt(satchel: Satchel) {
  const belt = $('belt');
  belt.hidden = satchel.taken.length === 0;
  belt.replaceChildren(
    ...satchel.taken.map((p) => {
      const chip = document.createElement('span');
      const opened = satchel.used.includes(p);
      chip.className = !opened ? 'chip' : satchel.left(p) > 0 ? 'chip working' : 'chip used';
      chip.innerHTML = bottle(p, 18);
      chip.append(potionName(p));
      chip.title = potionAbout(p);
      return chip;
    }),
  );
}

// ---- The Alchemy Lab ----
let labPotion: PotionId = 'clarity';
const cauldron = new Cauldron($('cauldron'));

function renderLab() {
  $('brewGoal').textContent = brewGoal();
  const player = store.player;
  if (!player) return show('players');
  if (isPotionId(player.choices.labPotion)) labPotion = player.choices.labPotion;
  $('labGold').textContent = `· ${player.gold} gold`;

  // The shelf: a bottle for each potion, and the empty places.
  const slots: HTMLElement[] = [];
  for (let i = 0; i < player.shelf; i++) {
    const p = player.potions[i];
    const slot = document.createElement('div');
    slot.className = p ? 'slot' : 'slot empty';
    slot.innerHTML = bottle(p ?? { potion: 'clarity', strength: null }, 40);
    slot.append(p ? potionName(p) : 'Empty');
    if (p) slot.title = potionAbout(p);
    slots.push(slot);
  }
  const more = shelfPrice(player);
  if (more !== null) {
    const b = Object.assign(document.createElement('button'), { className: 'small', textContent: `More shelf space (${more} gold)` });
    b.disabled = player.gold < more;
    b.addEventListener('click', () => {
      buyShelf(player);
      store.persist();
      renderLab();
    });
    slots.push(b);
  }
  $('shelf').replaceChildren(...slots);

  // What to brew, and what it works on.
  $('recipes').replaceChildren(
    ...POTIONS.map((k) => {
      const b = choiceButton(k.name, `${potionAbout({ potion: k.id, strength: 'good' })} ${k.where.length > 1 ? 'Battle or Forge.' : k.where[0] === 'siege' ? 'For battle.' : 'For the Forge.'}`, k.id === labPotion, true, () => {
        labPotion = k.id;
        player.choices.labPotion = k.id;
        store.persist();
        renderLab();
      }, k.colour);
      return b;
    }),
  );
  const plan = planBrew(store.stats);
  const names = plan.notes.map((n) => `${n.pitch.name} (${n.clef})`);
  $('brewNotes').textContent =
    `This brew works on your trickiest notes: ${names.join(', ')}.` +
    (plan.mixup ? ` You sometimes mix up ${plan.mixup[0].pitch.name} and ${plan.mixup[1].pitch.name} on the ${plan.mixup[0].clef} stave, so those two come round most.` : '');
  const rare = $<HTMLInputElement>('rare');
  rare.disabled = player.gold < RARE_PRICE;
  if (rare.disabled) rare.checked = false;
  $('rareLabel').textContent = `Add a rare ingredient (${RARE_PRICE} gold): a strength stronger`;
  const full = shelfRoom(player) <= 0;
  $<HTMLButtonElement>('startBrew').disabled = full;
  $('labError').textContent = full ? 'Your shelf is full: drink a potion in battle or at the Forge, or buy more shelf space.' : '';

  // The apothecary: good potions, ready-made, at a price.
  $('shop').replaceChildren(
    ...POTIONS.map((k) => {
      const b = choiceButton(`${k.name}: ${k.price} gold`, player.gold < k.price ? `You have ${player.gold} gold.` : full ? 'Your shelf is full.' : 'A good one, ready to drink.', false, player.gold >= k.price && !full, () => {
        buyPotion(player, k.id);
        store.persist();
        renderLab();
      }, k.colour);
      return b;
    }),
  );
}

async function startBrew() {
  const player = store.player;
  if (!player || shelfRoom(player) <= 0) return;
  const rare = $<HTMLInputElement>('rare').checked && buyRare(player);
  store.persist();
  await inputs.connect();
  const potion = labPotion;
  const plan = planBrew(store.stats);
  drillScreen('lab');
  cauldron.start(potion, BREW_LENGTH);
  view.run({
    title: `Brewing: ${potionKind(potion).name.toLowerCase()}`,
    settings: withMicRule(brewDrill(plan, store.stats)),
    landmarks: true,
    theme: {
      prompt: () => undefined,
      hit: () => cauldron.add(),
      wrong: (w) => {
        cauldron.fizz();
        return `That was ${w.played}: the cauldron fizzes. Find the right note.`;
      },
      itemDone: (r) => (r.outcome === 'clean' ? 'Into the cauldron!' : 'In it goes.'),
    },
    onFinished: (_summary, results) => {
      store.persist();
      if (results.length < BREW_LENGTH) {
        if (rare) player.gold += RARE_PRICE; // Stopped part-way: the rare ingredient goes back.
        store.persist();
        return show('lab');
      }
      const accuracy = brewAccuracy(results);
      const p: Potion = { potion, strength: brewStrength(accuracy, rare) };
      shelve(player, p);
      store.persist();
      $('brewTitle').textContent = 'Brewed!';
      $('brewBottle').innerHTML = bottle(p, 64);
      $('brewName').textContent = potionName(p);
      $('brewAbout').textContent = potionAbout(p);
      const clean = results.filter((r) => r.outcome === 'clean').length;
      const lines = [
        `${clean} of ${results.length} ingredients right first time (${Math.round(accuracy * 100)}%).`,
        rare ? 'The rare ingredient made it a strength stronger.' : '',
        p.strength !== 'strong' ? 'Get them all right first time for a strong one.' : '',
        `It's on your shelf: take it ${potionKind(potion).where.length > 1 ? 'into battle or to the Forge' : potionKind(potion).where[0] === 'siege' ? 'into battle' : 'to the Forge'}, and it works by itself when it's needed.`,
      ].filter(Boolean);
      $('brewLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      show('labdone');
    },
  });
  settleStave();
}
$('toLab').addEventListener('click', () => show('lab'));
$('startBrew').addEventListener('click', () => void startBrew());
$('brewAgain').addEventListener('click', () => show('lab'));

// ---- The Tavern: play your part with the village band ----
const scoreStrip = new ScoreStrip($('scoreStrip'));
/** The Tavern has no picture above the music yet: the band is heard, not drawn. */
const quietScene: TrackScene = { start: () => {}, step: () => {}, arrive: () => {} };
const tavern = new TrackRun(scoreStrip, quietScene, strip, inputs, { title: $('drillTitle'), progress: $('progress'), feedback: $('feedback'), beats: $('beatDots') });
leaveJourney = () => {
  tavern.leave();
  mineRun.leave();
  yard.leave();
  spellRun.leave();
  cancelSpellRetry();
};
// The app put in the background (home button, another app, screen off): no music playing on.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && tavern.active) tavern.stop();
  if (document.hidden && mineRun.active) mineRun.stop();
  if (document.hidden && yard.active) yard.stop();
  if (document.hidden && spellRun.active) spellRun.stop();
});
let tavernRoute: RouteId = 'fields';
let tavernHand: Hand = 'right';

/** The piano or microphone listened to now, for its timing: a name to keep the check under. */
function deviceName(): string | null {
  const input = store.device.input;
  if (input === 'midi') return pianos.length ? `piano:${pianos.map((p) => p.name).join(', ')}` : null;
  if (input === 'mic') return `mic:${inputs.mic?.label ?? 'microphone'}`;
  return null;
}
/** How late the device's notes arrive: the check's answer, or a fair guess until it's done. */
function deviceLatency(): { seconds: number; checked: boolean } {
  // Inside PianOMG: PianOMG's timing check (the sound and the piano together) is the one used.
  const shared = store.pianomg?.timing;
  if (shared) return shared;
  const input = store.device.input;
  const name = deviceName();
  const saved = name ? store.device.timings[name] : undefined;
  if (saved !== undefined) return { seconds: saved, checked: true };
  return { seconds: input === 'mic' ? 0.12 : input === 'midi' ? 0.03 : 0, checked: input === 'screen' };
}

/** The band's tunes, from fewest notes to most (the journeys' three sets of notes). */
const TAVERN_TUNES: Record<RouteId, string> = { fields: 'A jig', valley: 'A reel', hills: 'The grand ballad' };
const tavernTune = (id: RouteId): string => TAVERN_TUNES[id];

function renderTavern() {
  const player = store.player;
  if (!player) return show('players');
  const c = player.choices;
  if (typeof c.tavernRoute === 'string' && ROUTES.some((r) => r.id === c.tavernRoute)) tavernRoute = c.tavernRoute as RouteId;
  if (c.tavernHand === 'left' || c.tavernHand === 'right') tavernHand = c.tavernHand;
  const pickRoute = (id: RouteId) => {
    tavernRoute = id;
    player.choices.tavernRoute = id;
    store.persist();
    renderTavern();
  };
  $('routes').replaceChildren(
    ...ROUTES.map((r) => {
      const right = journeyProgress(player, r.id, 'right');
      const left = journeyProgress(player, r.id, 'left');
      return choiceButton(tavernTune(r.id), `Right hand: stage ${right.stage}, ${right.tempo} beats a minute. Left hand: stage ${left.stage}, ${left.tempo}.`, r.id === tavernRoute, true, () => pickRoute(r.id));
    }),
  );
  $('hands').replaceChildren(
    ...(['right', 'left'] as const).map((h) =>
      choiceButton(h === 'right' ? 'Right hand' : 'Left hand', h === 'right' ? 'The tune on the treble stave' : 'The tune on the bass stave', h === tavernHand, true, () => {
        tavernHand = h;
        player.choices.tavernHand = h;
        store.persist();
        renderTavern();
      }),
    ),
  );
  const p = journeyProgress(player, tavernRoute, tavernHand);
  const notes = journeyNotes(tavernRoute, tavernHand);
  $('journeyAbout').textContent =
    `Stage ${p.stage} of 4: ${STAGES[p.stage].toLowerCase()}, at ${p.tempo} beats a minute. Notes ${notes[0]!.pitch.name} to ${notes[notes.length - 1]!.pitch.name}. ` +
    '';
  $('journeyGoal').textContent = journeyGoal(p.stage);
  const t = deviceLatency();
  $('tavernTiming').textContent = t.checked ? '' : 'For fair timing, do the timing check in Settings first (about 20 seconds).';
  $('tavernTiming').hidden = t.checked;
}

async function startTavern() {
  const player = store.player;
  if (!player) return show('players');
  await inputs.connect();
  const routeId = tavernRoute;
  const hand = tavernHand;
  const progress = journeyProgress(player, routeId, hand);
  const tune = makeTune(journeyNotes(routeId, hand), progress.stage, Math.random);
  drillScreen('tavern');
  const r = ROUTES.find((x) => x.id === routeId)!;
  tavern.run({
    title: innerWidth < 600 ? 'The Tavern' : `${tavernTune(routeId)} (${hand} hand)`,
    routeId,
    tune,
    tempo: progress.tempo,
    latency: deviceLatency().seconds,
    mic: store.device.input === 'mic',
    octaves: store.device.input === 'mic' && !store.device.micStrict,
    onFinished: ({ score, completed }) => {
      if (!completed) return show('tavern');
      const charmed = charms(player);
      const gold = withFortune(journeyGold(score), charmed);
      player.gold += gold;
      const finds = journeyFinds(score, routeId, progress.stage, Math.random, charmed);
      const before = metalsFound(player);
      for (const [id, n] of Object.entries(finds.metals) as [MetalId, number][]) addMetal(player, id, n);
      player.scraps += finds.scraps;
      const change = recordJourney(player, routeId, hand, score);
      store.persist();
      $('tavernTitle').textContent = score.stars === 3 ? 'The whole tavern is dancing!' : score.stars === 2 ? 'The crowd clapped along.' : 'A few slips, but the band played on.';
      $('tavernStars').innerHTML = starsHtml(score.stars);
      $('tavernStars').setAttribute('aria-label', `${score.stars} of 3 stars`);
      const c = score.counts;
      const timing =
        score.typicalOffset === null
          ? ''
          : Math.abs(score.typicalOffset) <= 0.06
            ? 'Your rhythm was right on the beat.'
            : score.typicalOffset < 0
              ? `Your notes tended to come early${score.typicalOffset < -0.16 ? '' : ', just a little'}: count the beats and wait for yours.`
              : `Your notes tended to come late${score.typicalOffset > 0.16 ? '' : ', just a little'}: get ready a beat ahead.`;
      const next = journeyProgress(player, routeId, hand);
      const lines = [
        `${c.sure} right on the beat${c.wobble ? `, ${c.wobble} a little off it` : ''}${c.stumble ? `, ${c.stumble} with a wrong note first` : ''}${c.splash ? `, ${c.splash} missed` : ''}, out of ${score.steps}.`,
        timing,
        `+${gold} gold. You have ${player.gold}.`,
        metalLine(finds.metals, before).replace('Metal for the Forge', 'Tips from the crowd').replace('No metal this time.', ''),
        finds.scraps ? `A traveller left you a blueprint scrap. You have ${player.scraps}.` : '',
        change.stageUp ? `On to stage ${next.stage}: ${STAGES[next.stage].toLowerCase()}!` : change.tempoUp ? `Next time the music goes a little faster: ${next.tempo} beats a minute.` : '',
      ].filter(Boolean);
      $('tavernLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      show('taverndone');
    },
  });
}
$('toTavern').addEventListener('click', () => show('tavern'));

// ---- The Mine Rails ----
const mineRun = new TrackRun(scoreStrip, new MineScene($('mine')), strip, inputs, { title: $('drillTitle'), progress: $('progress'), feedback: $('feedback'), beats: $('beatDots') });
let mineSeam: RouteId = 'fields';
let mineHand: Hand = 'right';

function renderMine() {
  const player = store.player;
  if (!player) return show('players');
  const c = player.choices;
  if (typeof c.mineSeam === 'string' && SEAMS.some((m) => m.id === c.mineSeam)) mineSeam = c.mineSeam as RouteId;
  if (c.mineHand === 'left' || c.mineHand === 'right') mineHand = c.mineHand;
  const pick = (change: () => void) => {
    change();
    store.persist();
    renderMine();
  };
  $('seams').replaceChildren(
    ...SEAMS.map((m) => {
      const right = mineProgress(player, m.id, 'right');
      const left = mineProgress(player, m.id, 'left');
      return choiceButton(m.name, `${m.about}. Right hand: stage ${right.stage}, ${right.tempo} beats a minute. Left hand: stage ${left.stage}, ${left.tempo}.`, m.id === mineSeam, true, () =>
        pick(() => {
          mineSeam = m.id;
          player.choices.mineSeam = m.id;
        }),
      );
    }),
  );
  $('mineHands').replaceChildren(
    ...(['right', 'left'] as const).map((h) =>
      choiceButton(h === 'right' ? 'Right hand' : 'Left hand', h === 'right' ? 'The track on the treble stave' : 'The track on the bass stave', h === mineHand, true, () =>
        pick(() => {
          mineHand = h;
          player.choices.mineHand = h;
        }),
      ),
    ),
  );
  const p = mineProgress(player, mineSeam, mineHand);
  const notes = journeyNotes(mineSeam, mineHand);
  $('mineAbout').textContent = `Stage ${p.stage} of ${MINE_LAST_STAGE}: ${MINE_STAGES[p.stage as MineStage].toLowerCase()}, at ${p.tempo} beats a minute. Notes ${notes[0]!.pitch.name} to ${notes[notes.length - 1]!.pitch.name}.`;
  $('mineGoal').textContent = mineGoal(p.stage as MineStage);
  $('mineStore').textContent = `Brought up so far: ${player.ore ?? 0} ore and ${player.gems ?? 0} ${player.gems === 1 ? 'gem' : 'gems'}, kept for the Forge's finest weapons.`;
  const t = deviceLatency();
  $('mineTiming').textContent = t.checked ? '' : 'For fair timing, do the timing check in Settings first (about 20 seconds).';
  $('mineTiming').hidden = t.checked;
}

async function startMine() {
  const player = store.player;
  if (!player) return show('players');
  await inputs.connect();
  const seamId = mineSeam;
  const hand = mineHand;
  const progress = mineProgress(player, seamId, hand);
  const stage = progress.stage as MineStage;
  const track = makeTrack(seamId, hand, stage, Math.random);
  drillScreen('mine');
  const m = SEAMS.find((x) => x.id === seamId)!;
  mineRun.run({
    title: innerWidth < 600 ? 'The Mine Rails' : `${m.name} (${hand} hand)`,
    routeId: seamId,
    tune: track,
    tempo: progress.tempo,
    latency: deviceLatency().seconds,
    hook: charms(player).hook,
    mic: store.device.input === 'mic',
    octaves: store.device.input === 'mic' && !store.device.micStrict,
    mine: { lantern: LANTERN_BEATS[stage] },
    onFinished: ({ score, steps, completed }) => {
      if (!completed) return show('mine');
      const gold = withFortune(mineGold(score), charms(player));
      player.gold += gold;
      const finds = mineFinds(score, stage);
      addFinds(player, finds);
      const change = recordMine(player, seamId, hand, score);
      store.persist();
      $('mineTitle').textContent = score.stars === 3 ? 'Straight down the rails!' : score.stars === 2 ? 'A good ride.' : 'A bumpy ride, but you kept going.';
      $('mineStars').innerHTML = starsHtml(score.stars);
      $('mineStars').setAttribute('aria-label', `${score.stars} of 3 stars`);
      const c = score.counts;
      const back = recoveries(steps.map((s) => s.result));
      const next = mineProgress(player, seamId, hand);
      const lines = [
        `${c.sure + c.wobble} of ${score.steps} notes right${c.wobble ? ` (${c.wobble} a little early or late)` : ''}${c.stumble ? `, ${c.stumble} after a wrong key` : ''}${c.splash ? `, ${c.splash} missed` : ''}.`,
        back.slips
          ? back.recovered === back.slips
            ? `Every time you slipped, you were straight back on the next note. That's the trick of reading at sight.`
            : `After a slip, you were straight back on the next note ${back.recovered} of ${back.slips} times. Let a slip go and read on.`
          : 'Not a single slip!',
        `+${gold} gold. You have ${player.gold}.`,
        finds.ore || finds.gems
          ? `The cart brought up ${[finds.ore ? `${finds.ore} ore` : '', finds.gems ? `${finds.gems} ${finds.gems === 1 ? 'gem' : 'gems'}` : ''].filter(Boolean).join(' and ')}. You have ${player.ore ?? 0} ore and ${player.gems ?? 0} ${player.gems === 1 ? 'gem' : 'gems'}.`
          : '',
        change.stageUp ? `Deeper next time, to ${MINE_STAGES[next.stage as MineStage].replace(':', ',').replace(/^The /, 'the ')}!` : change.tempoUp ? `Next time the cart goes a little faster: ${next.tempo} beats a minute.` : '',
      ].filter(Boolean);
      $('mineLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      show('minedone');
    },
  });
}
$('toMine').addEventListener('click', () => show('mine'));
$('startMine').addEventListener('click', () => void startMine());
$('mineAgain').addEventListener('click', () => void startMine());
$('mineChange').addEventListener('click', () => show('mine'));

// ---- The Mage's Tower ----
const spellRun = new SpellRun(new SpellView($('spell')), strip, inputs, { title: $('drillTitle'), progress: $('progress'), feedback: $('feedback') });
/** The new spell the tower offers now: kept while the screen is open, made afresh once begun. */
let towerOffer: Spell | null = null;
/** This visit to a spell: cast at full speed only the first time, and how many fizzles in a row. */
let spellVisit: { id: string; fizzles: number } | null = null;
/** Going straight back in after a fizzle: a moment's pause, which Stop (or leaving) cancels. */
let spellRetry: ReturnType<typeof setTimeout> | null = null;
function cancelSpellRetry(): boolean {
  if (!spellRetry) return false;
  clearTimeout(spellRetry);
  spellRetry = null;
  return true;
}

function pipsOf(record: SpellRecord): HTMLElement {
  const box = document.createElement('span');
  const lit = charge(record.progress);
  box.className = `pips${record.progress.learnt ? ' full' : ''}`;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', record.progress.learnt ? 'Learnt: fully charged' : `Charged ${lit} of ${ROUNDS}`);
  for (let i = 0; i < ROUNDS; i++) box.append(Object.assign(document.createElement('span'), { className: i < lit ? 'on' : '' }));
  return box;
}

function handsWords(spell: Spell): string {
  const hands = new Set(spell.notes.map((n) => n.hand));
  return hands.size === 2 ? 'Both hands' : hands.has('left') ? 'Left hand' : 'Right hand';
}

function spellCard(spell: Spell, opts: { record?: SpellRecord; offer?: boolean; button: string; onClick: () => void }): HTMLElement {
  const card = document.createElement('div');
  card.className = `spellcard${opts.offer ? ' offer' : ''}`;
  const name = Object.assign(document.createElement('strong'), { textContent: opts.offer ? `A new spell: ${spell.name}` : spell.name });
  const about = Object.assign(document.createElement('span'), { className: 'muted', textContent: `${handsWords(spell)}${spell.credit ? ` · ${spell.credit}` : ''}` });
  card.append(name, about);
  if (opts.record) {
    const line = document.createElement('span');
    line.append(pipsOf(opts.record), ` ${opts.record.progress.learnt ? 'Learnt' : roundPlan(spell, opts.record.progress).label}`);
    card.append(line);
  }
  const row = Object.assign(document.createElement('div'), { className: 'row' });
  const b = Object.assign(document.createElement('button'), { className: opts.offer || opts.record?.progress.learnt === false ? 'go' : '', textContent: opts.button });
  b.addEventListener('click', opts.onClick);
  row.append(b);
  card.append(row);
  return card;
}

function rankText(player: KqPlayer): string {
  const level = magicLevel(player);
  const floor = towerFloor(player);
  const learnt = level.learnt ? `, ${level.learnt} ${level.learnt === 1 ? 'spell' : 'spells'} learnt` : '';
  const half = (n: number) => `${Math.floor(n) || (n % 1 ? '' : '0')}${n % 1 ? '½' : ''}`;
  const next = level.next ? ` ${level.next.title} at ${level.next.more + level.points}: you have ${half(level.points)} (a spell from a piece counts 1, a tower spell ½).` : '';
  return `${level.title}${learnt}.${next} You study in ${floor.name}: ${floor.about.charAt(0).toLowerCase()}${floor.about.slice(1)}`;
}

function renderTower() {
  const player = store.player;
  if (!player) return show('players');
  $('towerRank').textContent = rankText(player);
  if (!towerOffer || spellRecord(player, towerOffer.id)) towerOffer = nextTowerSpell(player, Math.random);
  const offer = towerOffer;
  $('towerOffer').replaceChildren(
    spellCard(offer, {
      offer: true,
      button: 'Learn it',
      onClick: () => {
        beginSpell(player, offer);
        store.persist();
        void startSpell(offer.id);
      },
    }),
  );
  const book = spellbook(player);
  $('towerLearningHead').hidden = !book.learning.length;
  $('towerLearning').replaceChildren(...book.learning.map((r) => spellCard(r.spell, { record: r, button: 'Carry on', onClick: () => void startSpell(r.spell.id) })));
  $('towerLearntHead').hidden = !book.learnt.length;
  $('towerLearnt').replaceChildren(...book.learnt.map((r) => spellCard(r.spell, { record: r, button: 'Cast it', onClick: () => void startSpell(r.spell.id) })));
  const t = deviceLatency();
  $('towerTiming').textContent = t.checked ? '' : 'For fair timing, do the timing check in Settings first (about 20 seconds).';
  $('towerTiming').hidden = t.checked;
}

async function startSpell(id: string, again = false) {
  const player = store.player;
  if (!player) return show('players');
  const record = spellRecord(player, id);
  if (!record) return show('tower');
  await inputs.connect();
  const first = spellVisit?.id !== id;
  if (first) spellVisit = { id, fizzles: 0 };
  const plan = roundPlan(record.spell, record.progress);
  const levelBefore = magicLevel(player);
  drillScreen('spell');
  spellRun.run({
    spell: record.spell,
    plan,
    castFirst: first && !again,
    straightIn: again,
    latency: deviceLatency().seconds,
    octaves: store.device.input === 'mic' && !store.device.micStrict,
    onFinished: ({ score, completed }) => {
      if (!completed) return show('tower');
      const { progress, event } = recordRound(record.spell, record.progress, score.passed);
      record.progress = progress;
      const gold = withFortune(roundGold(score, event), charms(player));
      player.gold += gold;
      store.persist();
      const visit = spellVisit!;
      if (score.fizzled) {
        visit.fizzles++;
        // Straight back in, as the spell fizzles: no menu, no fuss. Three in a row, and a breather.
        if (visit.fizzles < 3) {
          spellRetry = setTimeout(() => {
            spellRetry = null;
            if (document.body.dataset.screen === 'drill') void startSpell(id, event !== 'droppedBack');
          }, 1400);
          return;
        }
      } else visit.fizzles = 0;
      const level = magicLevel(player);
      const next = roundPlan(record.spell, progress);
      const words = costume('spell').words;
      const titles: Record<typeof event, string> = {
        passed: progress.round === ROUNDS && progress.fullPasses === 1 ? 'Full speed! Once more to learn it.' : words.passed,
        nextHand: 'Your right hand has it. Now the left.',
        learnt: words.learnt(record.spell.name),
        failed: score.fizzled ? 'The spell keeps fizzling.' : plan.passBy === 'great' && plan.round === 5 ? 'Ahead of the ember, but not quite "Great!". Again!' : 'Nearly. Try that round again.',
        droppedBack: "Let's slow it down a little.",
        cast: `${record.spell.name}, cast!`,
      };
      $('spellDoneTitle').textContent = titles[event];
      $('spellDonePips').replaceChildren(pipsOf(record));
      const c = score.counts;
      const lines = [
        score.fizzled
          ? 'The ember kept catching your wand. Breathe, and try again: keep the pace, and a wrong key costs ground.'
          : `${c.sure} of ${score.notes} notes right and in time${c.wobble ? `, ${c.wobble} a little early or late` : ''}${c.stumble ? `, ${c.stumble} after a wrong key` : ''}.`,
        gold ? `+${gold} gold. You have ${player.gold}.` : '',
        level.title !== levelBefore.title ? `You are now ${/^[AEIOU]/.test(level.title) ? 'an' : 'a'} ${level.title}!` : '',
        event === 'droppedBack' ? `Back to ${next.label.toLowerCase()} for now.` : '',
        progress.learnt ? `It's in your spellbook.${level.next ? ` ${level.next.title} next.` : ''}` : `Next: ${next.label.toLowerCase()}.`,
      ].filter(Boolean);
      $('spellDoneLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      $('spellNext').textContent = progress.learnt ? 'Cast it again' : event === 'failed' || event === 'droppedBack' ? 'Try again' : 'Next round';
      show('spelldone');
    },
  });
}
$('toTower').addEventListener('click', () => show('tower'));
$('spellNext').addEventListener('click', () => spellVisit && void startSpell(spellVisit.id));
$('spellToTower').addEventListener('click', () => show('tower'));

// ---- The Golem Yard (once the Crystal Caves) ----
const yard = new RhythmRun(scoreStrip, new GolemScene($('yard')), strip, inputs, { title: $('drillTitle'), progress: $('progress'), feedback: $('feedback'), beats: $('beatDots') });

function renderYard() {
  const player = store.player;
  if (!player) return show('players');
  const p = rhythmProgress(player);
  const wall = wallProgress(player.wall ?? 0);
  $('yardAbout').textContent = `Stage ${p.stage} of ${RHYTHM_LAST_STAGE}: ${RHYTHM_STAGES[p.stage].toLowerCase()}, at ${p.tempo} beats a minute.`;
  $('yardGoal').textContent =
    p.stage === 5 || p.stage === 6
      ? `The drum falls silent for ${p.stage === 5 ? 'a bar' : 'two bars'} at a time: keep the beat yourself. ${p.stage < RHYTHM_LAST_STAGE ? 'Three stars takes you to the next stage.' : 'Three stars makes the drum a little faster.'}`
      : 'Three stars takes you to the next stage.';
  $('yardWall').textContent = `The wall: ${wall.name.toLowerCase()}, ${player.wall ?? 0} stones laid${wall.toNext !== null ? `, ${wall.toNext} more to the next stretch` : ''}.`;
  $('yardWallFill').style.width = `${Math.round(wall.fraction * 100)}%`;
  const t = deviceLatency();
  $('yardTiming').textContent = t.checked ? '' : 'For fair timing, do the timing check in Settings first (about 20 seconds).';
  $('yardTiming').hidden = t.checked;
}

async function startYard() {
  const player = store.player;
  if (!player) return show('players');
  await inputs.connect();
  const progress = rhythmProgress(player);
  drillScreen('yard');
  yard.run({
    title: 'The Golem Yard',
    tune: makeRhythm(progress.stage, Math.random),
    silent: silentBars(progress.stage, Math.random),
    tempo: progress.tempo,
    latency: deviceLatency().seconds,
    onFinished: ({ score, completed }) => {
      if (!completed) return show('yard');
      const gold = withFortune(rhythmGold(score), charms(player));
      player.gold += gold;
      const scraps = rhythmScraps(score, Math.random);
      player.scraps += scraps;
      const stones = wallStones(score);
      const before = wallProgress(player.wall ?? 0);
      player.wall = (player.wall ?? 0) + stones;
      const after = wallProgress(player.wall);
      const change = recordRhythm(player, score);
      store.persist();
      const next = rhythmProgress(player);
      $('yardTitle').textContent = score.stars === 3 ? 'The golem builds a fine stretch of wall!' : score.stars === 2 ? 'The wall grows.' : 'A few stones laid, and a few gaps.';
      $('yardStars').innerHTML = starsHtml(score.stars);
      $('yardStars').setAttribute('aria-label', `${score.stars} of 3 stars`);
      const c = score.counts;
      const timing =
        score.typicalOffset === null
          ? ''
          : Math.abs(score.typicalOffset) <= 0.05
            ? 'Your notes were right on time.'
            : score.typicalOffset < 0
              ? 'Your notes tended to come early: count, and wait for each one.'
              : 'Your notes tended to come late: get ready a moment ahead.';
      const q = score.silent;
      const held =
        !q
          ? ''
          : q.onTime === q.notes && (q.typicalOffset === null || Math.abs(q.typicalOffset) <= 0.08)
            ? 'When the drum fell silent, you kept the beat steady.'
            : q.typicalOffset !== null && q.typicalOffset < -0.08
              ? 'When the drum fell silent, you hurried: keep counting, and wait for each beat.'
              : q.typicalOffset !== null && q.typicalOffset > 0.08
                ? 'When the drum fell silent, you slowed down: keep the beat moving.'
                : `When the drum fell silent, ${q.onTime} of ${q.notes} notes were in time.`;
      const lines = [
        `${c.sure} ${c.sure === 1 ? 'stone' : 'stones'} laid right on time${c.wobble ? `, ${c.wobble} a little off` : ''}${c.missed ? `, ${c.missed} missed` : ''}, out of ${score.taps}.`,
        score.strays ? `${score.strays} ${score.strays === 1 ? 'stomp' : 'stomps'} where no note started: on rests and long notes, wait.` : '',
        held,
        timing,
        after.stretch > before.stretch ? `The wall is now ${after.name.toLowerCase()}!` : `The wall: ${player.wall} stones${after.toNext !== null ? `, ${after.toNext} to the next stretch` : ''}.`,
        `+${gold} gold. You have ${player.gold}.`,
        scraps ? `Found a blueprint scrap. You have ${player.scraps}.` : '',
        change.stageUp ? `On to stage ${next.stage}: ${RHYTHM_STAGES[next.stage].toLowerCase()}!` : change.tempoUp ? `Next time the drum goes a little faster: ${next.tempo} beats a minute.` : '',
      ].filter(Boolean);
      $('yardLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      show('yarddone');
    },
  });
}
$('toYard').addEventListener('click', () => show('yard'));
$('startYard').addEventListener('click', () => void startYard());
$('yardAgain').addEventListener('click', () => void startYard());
$('startTavern').addEventListener('click', () => void startTavern());
$('tavernAgain').addEventListener('click', () => void startTavern());
$('tavernChange').addEventListener('click', () => show('tavern'));

/**
 * The timing check: eight clicks; play any key with each. How late the notes arrive, typically,
 * is kept for this piano or microphone.
 */
$('timingInPianomg').addEventListener('click', async () => {
  store.persist();
  if (Capacitor.isNativePlatform()) await ScreenOrientation.unlock().catch(() => undefined);
  handBack();
  location.href = 'index.html?timing#/settings';
});
$('timingCheck').addEventListener('click', async () => {
  const button = $<HTMLButtonElement>('timingCheck');
  const status = $('timingStatus');
  button.disabled = true;
  await inputs.connect();
  const name = deviceName();
  if (!name) {
    status.textContent = 'Connect the piano (or choose the microphone) first.';
    button.disabled = false;
    return;
  }
  const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor({ latencyHint: 'interactive' });
  const synth = new BackingSynth(ctx, { volume: 0.7 });
  const gap = 0.75;
  const clicks = 10;
  const start = ctx.currentTime + 1;
  const pageStart = performance.now() / 1000 + 1 + (ctx.outputLatency || ctx.baseLatency || 0);
  for (let i = 0; i < clicks; i++) synth.play({ sound: i < 2 ? 'hat' : 'kick', part: 'drums', midi: [], velocity: 0.9, time: start + i * gap, duration: 0.1 });
  status.textContent = 'Listen to two clicks, then play any key with each of the next eight…';
  const heard: number[] = [];
  const old = inputs.onNote;
  inputs.onNote = (n) => {
    if (n.type === 'on') heard.push(n.time);
  };
  await new Promise((r) => setTimeout(r, (1 + clicks * gap + 0.6) * 1000));
  inputs.onNote = old;
  void ctx.close();
  const offsets = heard
    .map((t) => {
      const i = Math.round((t - pageStart) / gap);
      return i >= 2 && i < clicks ? t - (pageStart + i * gap) : null;
    })
    .filter((o): o is number => o !== null && Math.abs(o) < gap / 2)
    .sort((a, b) => a - b);
  if (offsets.length < 5) {
    status.textContent = `Only ${offsets.length} of the eight clicks had a key with them. Try again, playing with each click.`;
  } else {
    const seconds = Math.max(0, offsets[Math.floor(offsets.length / 2)]!);
    store.device.timings[name] = seconds;
    store.persist();
    status.textContent = `Done: notes arrive about ${Math.round(seconds * 1000)} ms late on this ${name.startsWith('mic') ? 'microphone' : 'piano'}. The games that keep to the beat allow for it.`;
  }
  button.disabled = false;
});

// ---- Key Dash ----
/** A level, the pupil's own notes, or a route through one of the lands (`route:1` for the Glacier Road). */
type DashChoice = DashLevelId | 'deck' | `route:${number}`;
const routeKey = (c: DashChoice): number => (c.startsWith('route:') ? Number(c.slice(6)) : 0);
/** A route's notes: both staves around middle C, written as they write them in its land. */
const ROUTE_LEVEL: DashLevelId = 'middle';
let dashChoice: DashChoice = 'landmarks';

/** Stars as text: three always shown, filled as earned; a fourth and fifth only when earned. */
function starsHtml(stars: number): string {
  let out = '';
  for (let i = 1; i <= 3; i++) out += `<span class="${i <= stars ? 'on' : 'off'}">★</span>`;
  for (let i = 4; i <= stars; i++) out += `<span class="bonus">★</span>`;
  return out;
}
const starsText = (stars: number) => '★'.repeat(Math.min(3, stars)) + '☆'.repeat(Math.max(0, 3 - stars)) + (stars > 3 ? ` +${stars - 3}` : '');

function dashPool(choice: DashChoice): DrillNote[] {
  if (choice === 'deck') {
    const deck = store.player?.choices.deck;
    return parseDeck(typeof deck === 'string' ? deck : '').notes;
  }
  const key = routeKey(choice);
  return key ? poolInKey(dashLevel(ROUTE_LEVEL).notes(), key) : dashLevel(choice as DashLevelId).notes();
}

function renderDash() {
  $('dashGoal').textContent = dashGoal();
  const player = store.player;
  if (!player) return show('players');
  const c = player.choices;
  if (typeof c.dashLevel === 'string' && (c.dashLevel === 'deck' || DASH_LEVELS.some((l) => l.id === c.dashLevel) || keysReached(player).some((k) => c.dashLevel === `route:${k}`))) dashChoice = c.dashLevel as DashChoice;
  $<HTMLInputElement>('dashClockOn').checked = c.dashClock !== false;
  $<HTMLInputElement>('dashHints').checked = c.dashHints !== false;
  $('dashStarsAbout').textContent =
    `Stars by average time per note, wrong-key seconds included: ★ for finishing, ★★ ${STAR_TIMES[0]} s, ★★★ ${STAR_TIMES[1]} s. ` +
    `Bonus stars for ${STAR_TIMES[2]} s and ${STAR_TIMES[3]} s.`;
  $('dashError').textContent = '';
  drawDashLevels();
}
function drawDashLevels() {
  const player = store.player!;
  const buttons = DASH_LEVELS.map((l, i) => {
    const best = player.dash[l.id];
    const b = choiceButton(`${i + 1}. ${l.name}`, l.about, l.id === dashChoice, true, () => pickDash(l.id));
    b.append(bestLine(best));
    return b;
  });
  // The routes through the lands whose patrons have sent orders to the Forge, as further levels.
  keysReached(player).forEach((k, i) => {
    const l = landOf(k);
    const id = `route:${k}` as const;
    const b = choiceButton(`${DASH_LEVELS.length + i + 1}. ${l.mark} ${l.route}`, `Both staves, C3 to G4, as they write them in ${l.land}`, dashChoice === id, true, () => pickDash(id));
    b.append(bestLine(player.dash[dashBestId(ROUTE_LEVEL, k)]));
    buttons.push(b);
  });
  const deck = typeof player.choices.deck === 'string' ? player.choices.deck : '';
  buttons.push(choiceButton('My notes', deck ? `${deck.slice(0, 40)}${deck.length > 40 ? '…' : ''} (set in the Practice room)` : 'Type your own notes in the Practice room', dashChoice === 'deck', !!deck, () => pickDash('deck')));
  $('dashLevels').replaceChildren(...buttons);
}
function bestLine(best: { time: number; stars: number } | undefined): HTMLElement {
  const line = document.createElement('small');
  line.textContent = best ? `${starsText(best.stars)}  best ${best.time.toFixed(1)} s` : 'Not dashed yet';
  return line;
}
function pickDash(choice: DashChoice) {
  dashChoice = choice;
  if (store.player) store.player.choices.dashLevel = choice;
  store.persist();
  $('dashError').textContent = '';
  drawDashLevels();
}
for (const id of ['dashClockOn', 'dashHints']) {
  $<HTMLInputElement>(id).addEventListener('change', () => {
    const player = store.player;
    if (player) Object.assign(player.choices, { dashClock: $<HTMLInputElement>('dashClockOn').checked, dashHints: $<HTMLInputElement>('dashHints').checked });
    store.persist();
  });
}

async function startDash() {
  const player = store.player;
  if (!player) return show('players');
  const choice = dashChoice;
  let pool: DrillNote[];
  try {
    pool = dashPool(choice);
  } catch (error) {
    $('dashError').textContent = (error as Error).message;
    return show('dash');
  }
  const key = routeKey(choice);
  await inputs.connect();
  const name = choice === 'deck' ? 'My notes' : key ? landOf(key).route : dashLevel(choice as DashLevelId).name;
  $('dashHud').classList.toggle('noclock', player.choices.dashClock === false);
  drillScreen('dash');
  dash.run({
    title: innerWidth < 600 ? 'Key Dash' : `Key Dash: ${name}`,
    pool,
    stats: store.stats,
    hints: player.choices.dashHints !== false,
    key,
    withRules: withMicRule,
    onFinished: ({ score, summary, completed }) => {
      store.persist();
      if (!completed) return show('dash');
      const level = key ? ROUTE_LEVEL : (choice as DashLevelId);
      const previous = choice === 'deck' ? undefined : player.dash[dashBestId(level, key)];
      const best = choice !== 'deck' && recordDash(player, level, score, key);
      store.persist();
      $('dashTitle').textContent = `Key Dash: ${name}`;
      $('dashTime').textContent = `${score.time.toFixed(1)} s`;
      $('dashBest').innerHTML = best && previous ? '<span class="newbest">New best!</span>' : '';
      $('dashStars').innerHTML = starsHtml(score.stars);
      $('dashStars').setAttribute('aria-label', `${score.stars} ${score.stars === 1 ? 'star' : 'stars'}`);
      const next = STAR_TIMES[score.stars - 1];
      const lines = [
        `${score.perNote.toFixed(2)} s a note on average.`,
        score.wrong
          ? `${score.clean} of ${score.notes} right first time; ${score.wrong} wrong ${score.wrong === 1 ? 'key' : 'keys'} added ${score.penalty} s.`
          : `All ${score.notes} right first time!`,
        next !== undefined ? `For ${score.stars < 3 ? 'the next star' : 'a bonus star'}: ${next} s a note, or ${(next * DASH_LENGTH).toFixed(0)} s for the dash.` : 'Five stars: the fastest there is!',
        previous && !best ? `Your best here is ${previous.time.toFixed(1)} s.` : best && previous ? `That beats your old best of ${previous.time.toFixed(1)} s.` : best ? 'Your first dash here: that is the time to beat.' : '',
        ...debrief(summary).filter((l) => l.startsWith('Needs work') || l.startsWith('Mix-ups') || l.startsWith('Most mistakes') || l.startsWith('Several')),
      ].filter(Boolean);
      $('dashLines').replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
      show('dashdone');
    },
  });
  settleStave();
}
$('toDash').addEventListener('click', () => show('dash'));
$('startDash').addEventListener('click', () => void startDash());
$('dashAgain').addEventListener('click', () => void startDash());
$('dashChange').addEventListener('click', () => show('dash'));

/** The metal a defence brought in, with any new to the smith called out. */
function metalLine(metals: Partial<Record<MetalId, number>>, before: Set<MetalId>): string {
  const got = METALS.filter((m) => (metals[m.id] ?? 0) > 0);
  if (!got.length) return 'No metal this time.';
  const parts = got.map((m) => `${metals[m.id]} ${m.name.toLowerCase()}${before.has(m.id) ? '' : ' (new!)'}`);
  return `Metal for the Forge: ${parts.join(', ')}.`;
}

// ---- Microphone check-up ----
let diagResult: CheckupResult | null = null;
function renderDiag() {
  $('diagSetup').hidden = false;
  $('diagRun').hidden = true;
  $('diagDone').hidden = true;
  $('diagError').textContent = '';
  aboutDiag();
}
function aboutDiag() {
  const range = $<HTMLSelectElement>('diagRange').value as RangeId;
  const rounds = Number($<HTMLSelectElement>('diagRounds').value);
  const pace = $<HTMLSelectElement>('diagPace').value as PaceId;
  const keys = range === 'middle' ? 15 : 29;
  const notes = rounds * (2 * keys - 2) + 1;
  const seconds = notes * (BEATS.ready + BEATS.hold + BEATS.gap) * PACES[pace];
  $('diagAbout').textContent = `${notes} notes, about ${Math.max(1, Math.round(seconds / 60))} ${seconds < 90 ? 'minute' : 'minutes'}. ${RANGES[range].name}. Use the piano you normally play, in its usual place, with the tablet where it usually sits. Best done in a normally quiet room: talking and other sounds will be recorded too.`;
}
$('diagRange').addEventListener('change', aboutDiag);
$('diagRounds').addEventListener('change', aboutDiag);
$('diagPace').addEventListener('change', aboutDiag);
$('toDiag').addEventListener('click', () => show('diag'));
$('diagStart').addEventListener('click', async () => {
  $('diagError').textContent = '';
  $('diagSetup').hidden = true;
  $('diagRun').hidden = false;
  try {
    const result = await checkup.run(
      $<HTMLSelectElement>('diagRange').value as RangeId,
      Number($<HTMLSelectElement>('diagRounds').value),
      $<HTMLSelectElement>('diagPace').value as PaceId,
      store.device.roomThreshold ?? null,
    );
    $('diagRun').hidden = true;
    if (!result) return renderDiag();
    diagResult = result;
    $('diagSummary').textContent = result.summary;
    $<HTMLTextAreaElement>('diagReport').value = result.report;
    $('diagShareStatus').textContent = '';
    $('diagDone').hidden = false;
  } catch (error) {
    renderDiag();
    $('diagError').textContent = (error as Error).message;
  }
});
$('diagStop').addEventListener('click', () => checkup.stop());
$('diagAgain').addEventListener('click', renderDiag);
$('diagBack').addEventListener('click', () => {
  checkup.stop();
  show('settings');
});
$('diagShare').addEventListener('click', async () => {
  if (!diagResult) return;
  const status = $('diagShareStatus');
  try {
    status.textContent = await shareFiles('KeyQuest microphone check-up', diagResult.summary, diagResult.files);
  } catch (error) {
    status.textContent = `Couldn't share: ${(error as Error).message}. Use "Copy the report" instead.`;
  }
});
$('diagCopy').addEventListener('click', async () => {
  const box = $<HTMLTextAreaElement>('diagReport');
  try {
    await navigator.clipboard.writeText(box.value);
    $('diagShareStatus').textContent = 'Copied. Paste it into a message to share it.';
  } catch {
    box.focus();
    box.select();
    $('diagShareStatus').textContent = 'The report is selected: copy it from here.';
  }
});

// ---- Gear ----
function renderGear() {
  const player = store.player;
  if (!player) return show('players');
  const items = inventoryNewestFirst(player);
  const { weapon, armour } = bestGear(player);
  drawHero(player, weapon, armour);
  $('gearEmpty').hidden = items.length > 0;
  $('gearPurse').textContent =
    `Gold: ${player.gold}.` +
    ` Metal: ${METALS.filter((m) => (player.metals[m.id] ?? 0) > 0).map((m) => `${m.name.toLowerCase()} ×${player.metals[m.id]}`).join(', ') || 'none'}.` +
    (player.scraps ? ` Blueprint scraps: ${player.scraps}, to piece blueprints together at the Forge.` : ' No blueprint scraps yet: raiders sometimes carry them.');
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
      // Armour is worn a piece in each place, mixed across sets.
      if (placeOf(item)) {
        const on = isWorn(player, item);
        if (on) card.classList.add('wearing');
        const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: on ? 'Take off' : 'Wear' });
        btn.dataset.wear = item.blueprint;
        btn.addEventListener('click', () => {
          wearArmour(player, item, !on);
          store.persist();
          renderGear();
        });
        card.append(btn);
      }
      return card;
    }),
  );
}

/** An outfit's name inside a sentence: "a villager's tunic", "noble finery". */
function aOrThe(name: string): string {
  const lower = name.charAt(0).toLowerCase() + name.slice(1);
  return /'s /.test(name) ? `a ${lower}` : lower;
}

/** A picture from the art folder, or the fallback while it's still to be made. */
function warePicture(name: string, fallback: string | Node): HTMLElement {
  const box = document.createElement('div');
  box.className = 'pic';
  const img = document.createElement('img');
  img.src = artUrl(name);
  img.alt = '';
  img.decoding = 'async';
  img.addEventListener('error', () => {
    // Until its picture is made: a small stand-in, not a large empty frame.
    box.classList.remove('tall');
    box.classList.add('missing');
    box.replaceChildren(fallback);
  });
  box.append(img);
  return box;
}

/** A plain figure, standing in for the hero until the painted outfits exist. */
const HERO_OUTLINE =
  '<svg viewBox="0 0 60 120" aria-hidden="true"><circle cx="30" cy="16" r="11" fill="#6b5a44"/><path d="M14 36 q16-8 32 0 l4 44 h-10 l-2 36 h-8 l-0 -30 h-0 l-0 30 h-8 l-2-36 h-10z" fill="#6b5a44"/></svg>';

const SLOT_NAMES: Record<Exclude<Slot, 'outfit'>, string> = { bag: 'Bag', trinket: 'Trinket', light: 'Light' };
const SLOT_ICONS: Record<Exclude<Slot, 'outfit'>, string> = { bag: '🎒', trinket: '🔮', light: '🏮' };

/** What the hero wears over their own clothes, from the Market. */
function extrasOf(player: NonNullable<typeof store.player>): Extras {
  const look = (s: Slot) => worn(player, s)?.look;
  const light = look('light');
  const gifts = Object.fromEntries(Object.entries(giftsWorn(player)).map(([place, id]) => [place, giftById(id)!.look]));
  // The Forge's armour, in its metal's colour (a piece without a picture yet isn't drawn).
  const forged: Extras = {};
  const tints: Record<string, string> = {};
  for (const [place, item] of Object.entries(armourWorn(player))) {
    const where = ARMOUR_DRAWN[place as keyof typeof ARMOUR_DRAWN];
    const part = `${where.prefix}-${item!.blueprint}`;
    if (!HERO_LIBRARY.parts[part]) continue;
    forged[where.slot] = part;
    tints[where.slot] = armourColour(item!);
  }
  // The best weapon, in the hero's hand and its metal's colour; one held in both hands puts the
  // shield (or lantern) down.
  const weapon = bestGear(player).weapon;
  const held = weapon ? WEAPON_PICTURE[weapon.blueprint] : undefined;
  if (weapon && held && HERO_LIBRARY.parts[held]) {
    forged.near = held;
    tints.near = armourColour(weapon);
    if (blueprintOf(weapon.blueprint).tier === 'twohand') return { outfit: look('outfit'), back: look('bag'), ...gifts, ...forged, far: undefined, tints };
  }
  return { outfit: look('outfit'), back: look('bag'), far: light, ...gifts, ...forged, tints };
}

/** Where each place's forged armour is drawn, and its pictures' names (art/hero: "abody-hauberk"). */
const ARMOUR_DRAWN = {
  head: { slot: 'head', prefix: 'ahead' },
  body: { slot: 'chest', prefix: 'abody' },
  arms: { slot: 'arms', prefix: 'aarms' },
  legs: { slot: 'legs', prefix: 'alegs' },
  shield: { slot: 'far', prefix: 'ashield' },
} as const;

/** A canvas showing the hero, with a plain outline if the pictures can't be had. */
function dollFigure(look: Look, extras: Extras, alt: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.className = 'doll';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', alt);
  void drawDoll(canvas, look, extras).then((ok) => {
    if (!ok) canvas.replaceWith(Object.assign(document.createElement('div'), { className: 'outline', innerHTML: HERO_OUTLINE }));
  });
  return canvas;
}

/** The hero: the outfit worn, and beside it the best forged weapon and armour and the accessories. */
function drawHero(player: NonNullable<typeof store.player>, weapon: ReturnType<typeof bestGear>['weapon'], armour: ReturnType<typeof bestGear>['armour']) {
  const outfit = worn(player, 'outfit')!;
  const figure = document.createElement('figure');
  figure.className = 'figure';
  const img = dollFigure(player.look ?? DEFAULT_LOOK, extrasOf(player), `${player.name}'s hero in ${aOrThe(outfit.name)}`);
  const caption = Object.assign(document.createElement('figcaption'), { textContent: outfit.name });
  const mirror = Object.assign(document.createElement('button'), { type: 'button', className: 'small mirrorOpen', textContent: 'Change how you look' });
  mirror.id = 'toMirror';
  mirror.addEventListener('click', () => show('mirror'));
  figure.append(img, caption);
  const slot = (label: string, name: string | null, pic: Node | string) => {
    const el = document.createElement('div');
    el.className = 'slot';
    let box: Node;
    if (pic instanceof HTMLElement && pic.classList.contains('pic')) box = pic;
    else {
      const b = document.createElement('div');
      b.className = 'pic';
      if (typeof pic === 'string') b.innerHTML = pic;
      else b.append(pic);
      box = b;
    }
    el.append(box, Object.assign(document.createElement('strong'), { textContent: name ?? 'Empty' }), Object.assign(document.createElement('span'), { textContent: label }));
    return el;
  };
  const slots = document.createElement('div');
  slots.className = 'slots';
  slots.append(
    slot('Weapon', weapon?.name ?? null, weapon ? itemPicture(weapon) : '⚔️'),
    slot('Armour', Object.keys(armourWorn(player)).length ? `Defence ${defence(player)}` : null, armour ? itemPicture(armour) : '🛡️'),
    ...(['bag', 'trinket', 'light'] as const).map((s) => {
      const w = worn(player, s);
      return slot(SLOT_NAMES[s], w?.name ?? null, w ? warePicture(w.art, SLOT_ICONS[s]) : SLOT_ICONS[s]);
    }),
  );
  const side = document.createElement('div');
  side.className = 'side';
  side.append(figure, mirror);
  $('hero').replaceChildren(side, slots);
}

// ---- The mirror: how the hero looks ----
type Picker = { label: string; key: 'face' | 'hair' | 'beard' | 'mark' | 'top' | 'bottoms' | 'feet'; slot: string; none?: string };
/**
 * The mirror's tabs: each a part of the hero, shown as a grid of small pictures to tap (cropped to
 * where that part is, x y width height on the hero), and the colours that go with it.
 */
interface MirrorTab {
  label: string;
  key: 'face' | 'hair' | 'beard' | 'mark' | 'top' | 'bottoms' | 'feet';
  none?: string;
  crop: [number, number, number, number];
  colours: readonly { label: string; key: 'skin' | 'eyes' | 'hairColour' | 'topColour' | 'bottomsColour' | 'feetColour'; colours: readonly string[]; asMade?: boolean }[];
}
const HEAD: [number, number, number, number] = [150, 25, 200, 230];
const MIRROR_TABS: readonly MirrorTab[] = [
  { label: 'Face', key: 'face', none: 'Your own', crop: HEAD, colours: [{ label: 'Skin', key: 'skin', colours: SKIN_TONES }, { label: 'Eyes', key: 'eyes', colours: EYE_COLOURS }] },
  { label: 'Hair', key: 'hair', none: 'None', crop: [125, 0, 250, 300], colours: [{ label: 'Hair colour', key: 'hairColour', colours: HAIR_COLOURS }] },
  { label: 'Beard', key: 'beard', none: 'None', crop: HEAD, colours: [{ label: 'Hair colour', key: 'hairColour', colours: HAIR_COLOURS }] },
  { label: 'Marks', key: 'mark', none: 'None', crop: HEAD, colours: [] },
  { label: 'Top', key: 'top', crop: [70, 150, 360, 380], colours: [{ label: 'Colour', key: 'topColour', colours: CLOTH_COLOURS, asMade: true }] },
  { label: 'Bottoms', key: 'bottoms', crop: [90, 330, 320, 380], colours: [{ label: 'Colour', key: 'bottomsColour', colours: CLOTH_COLOURS, asMade: true }] },
  { label: 'Boots', key: 'feet', none: 'Bare feet', crop: [70, 580, 360, 169], colours: [{ label: 'Colour', key: 'feetColour', colours: CLOTH_COLOURS, asMade: true }] },
];
let mirrorTab: MirrorTab['key'] = 'face';

const GIFT_LABELS: Record<GiftPlace, string> = { head: 'Head', cloak: 'Cloak', chest: 'Body', arms: 'Arms', legs: 'Legs' };

/**
 * After a gift goes on: what it can't be worn with comes off (gifts only: the outfit stays, and a
 * gift it can't take is taken off instead), with plain words for each.
 */
function takeOffClashes(player: NonNullable<typeof store.player>, place: GiftPlace): string[] {
  const lib = HERO_LIBRARY;
  if (!lib) return [];
  const extras = extrasOf(player);
  const { off } = fitTogether(lib, extras, place);
  const words: string[] = [];
  const name = (look: string) => giftsHad(player).find((g) => g.look === look)?.name ?? 'it';
  for (const o of off) {
    const gift = GIFT_PLACES.includes(o.place as GiftPlace) ? (giftsWorn(player)[o.place as GiftPlace] ?? null) : null;
    if (gift) wearGift(player, gift, false);
    const why = o.because === 'suit' ? 'a whole suit of armour takes nothing over it' : o.because === 'long' ? 'a long robe takes no leg guards' : 'it needs both hands';
    if (gift) words.push(`Took off the ${giftById(gift)!.name}: ${why}.`);
    else words.push(`The ${name(o.by)} can't go on: your outfit is ${o.because === 'suit' ? 'a whole suit of armour already' : 'a long robe, which takes no leg guards'}.`);
  }
  // A gift the outfit won't take was put on and comes straight off again.
  for (const o of off) if (!GIFT_PLACES.includes(o.place as GiftPlace) && o.by && giftsWorn(player)[place]) wearGift(player, giftsWorn(player)[place]!, false);
  return words;
}

let mirrorCanvas: HTMLCanvasElement | null = null;
async function renderMirror() {
  const player = store.player;
  if (!player) return show('players');
  const lib = await loadLibrary();
  const look: Look = (player.look ??= { ...DEFAULT_LOOK });
  $('mirrorWelcome').hidden = !welcoming;
  $('mirrorDone').textContent = welcoming ? 'Into the village' : 'Done';
  mirrorCanvas ??= Object.assign(document.createElement('canvas'), { className: 'doll' });
  mirrorCanvas.setAttribute('role', 'img');
  mirrorCanvas.setAttribute('aria-label', `${player.name}'s hero`);
  const redraw = () => void drawDoll(mirrorCanvas!, look, extrasOf(player));
  $('mirrorFigure').replaceChildren(mirrorCanvas);
  redraw();
  if (!lib) {
    $('mirrorControls').textContent = 'The pictures for your hero are missing.';
    return;
  }
  const rows: HTMLElement[] = [];
  const tab = MIRROR_TABS.find((t) => t.key === mirrorTab)!;
  // The tabs.
  const tabs = document.createElement('div');
  tabs.className = 'tabs';
  tabs.setAttribute('role', 'tablist');
  for (const t of MIRROR_TABS) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: t.label });
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(t === tab));
    b.dataset.tab = t.key;
    b.addEventListener('click', () => {
      mirrorTab = t.key;
      void renderMirror();
    });
    tabs.append(b);
  }
  rows.push(tabs);
  // The grid: every choice for this part, drawn on the hero as they are now.
  const grid = document.createElement('div');
  grid.className = 'tiles';
  const options: (string | null)[] = [...(tab.none ? [null] : []), ...partsIn(lib, tab.key)];
  const chosen = () => look[tab.key] ?? null;
  const tiles = options.map((id) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'tile' });
    b.style.aspectRatio = `${tab.crop[2]} / ${tab.crop[3]}`;
    b.dataset.pick = `${tab.key}:${id ?? 'none'}`;
    b.setAttribute('aria-pressed', String(chosen() === id));
    b.setAttribute('aria-label', id ? `${tab.label} ${options.indexOf(id) + (tab.none ? 0 : 1)}` : tab.none!);
    b.addEventListener('click', () => {
      (look as unknown as Record<string, string | null>)[tab.key] = id;
      for (const t of tiles) t.setAttribute('aria-pressed', String(t === b));
      redraw();
    });
    return b;
  });
  grid.append(...tiles);
  rows.push(grid);
  // The pictures, drawn one after another so the screen answers at once.
  const drawTiles = async () => {
    const [cx, cy, cw, ch] = tab.crop;
    const src = document.createElement('canvas');
    for (const [n, id] of options.entries()) {
      if (mirrorTab !== tab.key || !tiles[n]!.isConnected) return;
      await drawDoll(src, { ...look, [tab.key]: id }, extrasOf(player));
      const c = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
      c.getContext('2d')!.drawImage(src, cx, cy, cw, ch, 0, 0, cw, ch);
      tiles[n]!.replaceChildren(c);
      if (!id) tiles[n]!.append(Object.assign(document.createElement('span'), { textContent: tab.none! }));
    }
  };
  // The colours for this part.
  for (const sw of tab.colours) {
    const row = document.createElement('div');
    row.className = 'swatches';
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', sw.label);
    const values: (string | null)[] = [...(sw.asMade ? [null] : []), ...sw.colours];
    const buttons = values.map((c, i) => {
      const b = Object.assign(document.createElement('button'), { type: 'button' });
      if (c) b.style.background = c;
      else {
        b.className = 'asmade';
        b.textContent = 'As made';
      }
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', c ? `${sw.label} ${i + (sw.asMade ? 0 : 1)}` : 'As made');
      b.addEventListener('click', () => {
        (look as unknown as Record<string, string | null>)[sw.key] = c;
        for (const o of buttons) o.setAttribute('aria-checked', String(o === b));
        redraw();
        void drawTiles();
      });
      b.setAttribute('aria-checked', String((look[sw.key] ?? null) === c));
      return b;
    });
    row.append(Object.assign(document.createElement('strong'), { textContent: sw.label }), ...buttons);
    rows.push(row);
  }
  // Patrons' gifts, by where they're worn: put one on, and anything it can't be worn with comes off.
  const had = giftsHad(player);
  const note = $('mirrorNote');
  note.hidden = true;
  for (const place of GIFT_PLACES) {
    const options: (string | null)[] = [null, ...had.filter((g) => g.place === place).map((g) => g.id)];
    if (options.length < 2) continue;
    const row = document.createElement('div');
    row.className = 'pick';
    const value = document.createElement('span');
    const current = () => giftsWorn(player)[place] ?? null;
    const say = () => {
      const id = current();
      value.textContent = id ? giftById(id)!.name : 'None';
    };
    const step = (by: number) => () => {
      const i = Math.max(0, options.indexOf(current()));
      const id = options[(i + by + options.length) % options.length]!;
      const was = current();
      const forgedBefore = Object.values(armourWorn(player)).map((i) => i!);
      if (id) wearGift(player, id);
      else if (was) wearGift(player, was, false);
      const off = id ? takeOffClashes(player, place) : [];
      // A forged piece in the same place comes off for the gift.
      for (const i of forgedBefore) if (!isWorn(player, i)) off.unshift(`Took off your ${i.name.charAt(0).toLowerCase() + i.name.slice(1)}.`);
      note.hidden = !off.length;
      note.textContent = off.join(' ');
      say();
      redraw();
    };
    const label = GIFT_LABELS[place];
    const prev = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: '‹' });
    const next = Object.assign(document.createElement('button'), { type: 'button', className: 'small', textContent: '›' });
    prev.setAttribute('aria-label', `Previous ${label.toLowerCase()}`);
    next.setAttribute('aria-label', `Next ${label.toLowerCase()}`);
    prev.dataset.pick = `gift-${place}-prev`;
    next.dataset.pick = `gift-${place}-next`;
    prev.addEventListener('click', step(-1));
    next.addEventListener('click', step(1));
    say();
    row.append(Object.assign(document.createElement('strong'), { textContent: label }), prev, value, next);
    rows.push(row);
  }
  $('mirrorControls').replaceChildren(...rows);
  void drawTiles();
}

$('mirrorSurprise').addEventListener('click', async () => {
  const player = store.player;
  const lib = await loadLibrary();
  if (!player || !lib) return;
  const any = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;
  const maybe = (slot: string, chance: number) => (Math.random() < chance ? any(partsIn(lib, slot)) : null);
  player.look = {
    face: maybe('face', 0.7),
    hair: maybe('hair', 0.95),
    hairColour: any(HAIR_COLOURS.slice(0, 9)),
    beard: maybe('beard', 0.15),
    mark: maybe('mark', 0.25),
    skin: any(SKIN_TONES),
    eyes: any(EYE_COLOURS),
    top: any(partsIn(lib, 'top')),
    bottoms: any(partsIn(lib, 'bottoms')),
    feet: maybe('feet', 0.85),
    topColour: Math.random() < 0.6 ? any(CLOTH_COLOURS) : null,
    bottomsColour: Math.random() < 0.6 ? any(CLOTH_COLOURS) : null,
    feetColour: Math.random() < 0.3 ? any(CLOTH_COLOURS) : null,
  };
  void renderMirror();
});
$('mirrorDone').addEventListener('click', () => {
  store.persist();
  const first = welcoming;
  welcoming = false;
  show(first ? 'home' : 'gear');
});

// ---- The Market: clothes and trinkets for the hero ----
function renderMarket() {
  const player = store.player;
  if (!player) return show('players');
  const earned = collectEarned(player);
  if (earned.length) store.persist();
  $('marketNews').hidden = !earned.length;
  $('marketNews').textContent = earned.length ? `You've earned ${earned.map((w) => aOrThe(w.name)).join(' and ')}! It's yours to wear.` : '';
  $('marketPurse').textContent = `You have ${player.gold} gold. Everything here is for looks.`;
  const card = (w: Ware) => {
    const el = document.createElement('article');
    const wearing = worn(player, w.slot)?.id === w.id;
    if (wearing) el.className = 'wearing';
    let pic: HTMLElement;
    if (w.slot === 'outfit') {
      pic = Object.assign(document.createElement('div'), { className: 'pic tall' });
      pic.append(dollFigure(player.look ?? DEFAULT_LOOK, { outfit: w.look }, `Your hero in ${aOrThe(w.name)}`));
    } else pic = warePicture(w.art, SLOT_ICONS[w.slot as Exclude<Slot, 'outfit'>]);
    const line = document.createElement('span');
    const btn = document.createElement('button');
    btn.dataset.ware = w.id;
    if (owns(player, w.id)) {
      line.textContent = wearing ? 'Wearing' : 'Yours';
      btn.textContent = wearing ? (w.slot === 'outfit' ? 'Wearing' : 'Take off') : 'Wear';
      btn.disabled = wearing && w.slot === 'outfit';
      btn.addEventListener('click', () => {
        wear(player, w.id);
        store.persist();
        renderMarket();
      });
    } else if (w.price !== undefined) {
      const short = w.price - player.gold;
      line.textContent = `${w.price} gold`;
      btn.textContent = short > 0 ? `${short} more gold` : `Buy for ${w.price} gold`;
      btn.disabled = short > 0;
      btn.addEventListener('click', () => {
        if (buy(player, w.id) === 'bought') {
          store.persist();
          renderMarket();
          $('purse').textContent = `${player.gold} gold`;
        }
      });
    } else {
      line.textContent = w.earned?.how ?? '';
    }
    el.append(pic, Object.assign(document.createElement('strong'), { textContent: w.name }), line);
    if (btn.textContent) el.append(btn);
    return el;
  };
  $('tailor').replaceChildren(...WARES.filter((w) => w.slot === 'outfit').map(card));
  $('trinkets').replaceChildren(...WARES.filter((w) => w.slot !== 'outfit').map(card));
}

// ---- Drill screen ----
$('stop').addEventListener('click', () => (tavern.active ? tavern.stop() : mineRun.active ? mineRun.stop() : yard.active ? yard.stop() : spellRun.active ? spellRun.stop() : cancelSpellRetry() ? show('tower') : siege.active ? siege.stop() : dash.active ? dash.stop() : view.stop()));
addEventListener('resize', () => {
  if (document.body.dataset.screen !== 'drill') return;
  if (!$('battlefield').hidden) return fitBattlefield();
  fitStave();
  if (dash.active) dash.draw();
  else view.draw();
  settleStave();
});
// The music font is built in, but the browser loads it asynchronously: wait before the first drawing.
void document.fonts?.load('30px Bravura').then(() => document.body.dataset.screen === 'drill' && view.draw());

// Read-only, for automated play-through tests: which notes the drill is asking.
(globalThis as { keyquestTest?: object }).keyquestTest = {
  /** Heroes side by side, each a look and what's worn, cropped and laid out in a grid (for checking pairings). */
  heroSheet: async (heroes: [Look, Extras, string][], cols: number, crop: [number, number, number, number], scale = 0.5) => {
    const [cx, cy, cw, ch] = crop;
    const w = Math.round(cw * scale), h = Math.round(ch * scale);
    const sheet = Object.assign(document.createElement('canvas'), { width: w * cols, height: h * Math.ceil(heroes.length / cols) });
    const g = sheet.getContext('2d')!;
    g.fillStyle = '#f1e8d6';
    g.fillRect(0, 0, sheet.width, sheet.height);
    for (const [i, [look, extras, label]] of heroes.entries()) {
      const c = document.createElement('canvas');
      await drawDoll(c, look, extras);
      const x = (i % cols) * w, y = Math.floor(i / cols) * h;
      g.drawImage(c, cx, cy, cw, ch, x, y, w, h);
      g.fillStyle = '#a00';
      g.font = '11px sans-serif';
      g.fillText(label, x + 3, y + 12);
    }
    return sheet.toDataURL('image/png');
  },
  asking: () => (dash.active ? dash.asking : view.asking),
  ogres: () => siege.liveNotes,
  /** The Tavern's notes still to come, and when each is due on the page clock. */
  tavern: () => tavern.upcoming,
  /** The Mine Rails' notes still to come, and when each is due on the page clock. */
  mine: () => mineRun.upcoming,
  /** Put forged pieces on the pupil's rack (for automated tests). */
  rackAt: (pieces: Array<[BlueprintId, MetalId, number]>) => {
    const p = store.player;
    if (!p) return;
    for (const [blueprint, metal, power] of pieces) {
      const item = { id: `t-${blueprint}`, blueprint, metal, quality: 'fine' as const, edge: null, power, made: Date.now(), darkQuench: false, hot: true, accuracy: 1, typicalReaction: null };
      p.inventory.push({ ...item, name: itemName(item) });
    }
    store.persist();
  },
  /** Ready the pupil to forge an item for real, with silver found (for automated tests). */
  forgeAt: (blueprint: BlueprintId, metal: MetalId) => {
    const p = store.player;
    if (!p) return;
    p.practice.metals[metal] = 9;
    if (!p.practice.items.includes(blueprint)) p.practice.items.push(blueprint);
    p.metals[metal] = 9;
    if (!p.found.includes('silver')) p.found.push('silver');
    Object.assign(p.choices, { forgeMetal: metal, forgeBlueprint: blueprint, forgeMode: 'hot' });
    store.persist();
  },
  /** Give the pupil Silver and this many orders done in a key, so keys are reached (for automated tests). */
  keysAt: (orders: number) => {
    const p = store.player;
    if (!p) return;
    if (!p.found.includes('silver')) p.found.push('silver');
    p.keyOrders = orders;
    store.persist();
  },
  /** Give the pupil this much work done in a key, for its patron's gifts (for automated tests). */
  keyWorkAt: (key: number, n: number) => {
    const p = store.player;
    if (!p) return;
    p.gifts ??= { work: {}, worn: {} };
    p.gifts.work[String(key)] = n;
    store.persist();
  },
  /** Give the pupil this much gold (for automated tests). */
  goldAt: (gold: number) => {
    if (!store.player) return;
    store.player.gold = gold;
    store.persist();
  },
  /** Put the pupil past this many waves on a road (for automated tests). */
  wavesAt: (roads: RoadsId, held: number) => {
    if (!store.player) return;
    store.player.waves[roads] = held;
    store.persist();
  },
  /** Have the Forger offer an order in this key for the piece on the anvil (for automated tests). */
  keyOrder: (key: number) => {
    const c = store.player?.choices;
    if (c && isBlueprint(c.forgeBlueprint) && isMetal(c.forgeMetal)) {
      forgeItemId = c.forgeBlueprint;
      forgeMetal = c.forgeMetal;
      forgeMode = c.forgeMode as ForgeMode;
      forgeKind = blueprintOf(forgeItemId).kind;
    }
    keyOrderFor = `${forgeItemId}/${forgeMetal}`;
    keyOrder = key;
    keyOrderTaken = false;
    show('item');
  },
  /** Put the pupil at a stage and tempo of a seam (for automated tests). */
  mineAt: (seam: RouteId, hand: Hand, stage: MineStage, tempo: number) => {
    if (!store.player) return;
    store.player.mines = { ...(store.player.mines ?? {}), [`${seam}-${hand}`]: { stage, tempo, best: 0 } };
    store.persist();
  },
  /** When each note of the yard's rhythm is due, on the page clock. */
  rhythm: () => yard.upcoming,
  /** Put the pupil at a stage and tempo of the Golem Yard (for automated tests). */
  yardAt: (stage: RhythmStage, tempo: number) => {
    if (!store.player) return;
    store.player.caves = { stage, tempo, best: 0 };
    store.persist();
  },
  /** The spell's notes still to play, and when each is due on the page clock (null: the music waits). */
  spell: () => spellRun.upcoming,
  /** Play a note as if from a keyboard (for automated tests). */
  play: (midi: number, time = performance.now() / 1000) => inputs.onNote({ type: 'on', midi, time, source: 'midi', confidence: 1 }),
};

// The screen keys, and a digital piano in the Android app, start straight away, so a Bluetooth
// piano reconnects while the village is showing. The microphone and Web MIDI wait for a tap.
if (store.device.input === 'screen' || (store.device.input === 'midi' && nativeMidiAvailable())) void inputs.connect();
else $('inputStatus').textContent = 'Connects when you start.';
showIndicator();
show(store.player ? 'home' : 'players');
