import { parseNote, type DrillNote } from '@pianomg/drill-engine';
import type { Player } from './players.js';
import type { Hand } from './traversal.js';

/**
 * Spells: Copy Me in costume, learnt at the Mage's Tower. The mage casts a short passage; its notes sit on
 * the stave as printed, joined by curls of light. The pupil learns it in rounds: first at half speed with
 * the music waiting for each note (no chase), then faster, round by round, to full speed, racing an ember
 * along the path (see chase.ts). Each round passed charges the spell; full speed passed twice in a row, and
 * played well, and it is learnt for good.
 */

export interface SpellNote {
  /** When it starts, in crotchet beats from the start of the spell, and how long it lasts. */
  beat: number;
  length: number;
  note: DrillNote;
  hand: Hand;
}

/**
 * Which hands play, as the music suggests:
 * - `one`: a single hand;
 * - `together`: both hands share one line, or play together throughout: both from the start;
 * - `apart`: both hands with new music: each hand alone in the slow round, then together;
 * - `familiar`: one hand repeats a pattern learnt earlier in the piece: the app plays it in the slow round.
 */
export type HandPlan = { kind: 'one' } | { kind: 'together' } | { kind: 'apart' } | { kind: 'familiar'; hand: Hand };

export type SpellSource = 'tower' | 'classic' | 'piece';

export interface Spell {
  /** Stable: the same passage always has the same id. */
  id: string;
  name: string;
  source: SpellSource;
  /** Where it comes from, for the spellbook: "Beethoven: Ode to Joy", or the piece's title and bars. */
  credit?: string;
  /** Time signature, and how many bars. */
  time: [number, number];
  bars: number;
  /** Full speed: crotchet beats a minute. */
  tempo: number;
  notes: SpellNote[];
  hands: HandPlan;
  /** The tower floor it belongs to (tower and classic spells). */
  floor?: number;
}

/** Crotchet beats in a bar of `time`. */
export const barBeats = (time: readonly [number, number]): number => (time[0] * 4) / time[1];

/** The spell's length in crotchet beats. */
export const spellBeats = (spell: Pick<Spell, 'time' | 'bars'>): number => barBeats(spell.time) * spell.bars;

export const handsOf = (spell: Pick<Spell, 'notes'>): Hand[] => (['right', 'left'] as const).filter((h) => spell.notes.some((n) => n.hand === h));

// ---- Rounds ----

/** The speed of each round, as a share of full speed. Round 1 waits for each note. */
export const ROUND_SPEEDS = [0.5, 0.65, 0.8, 0.9, 1] as const;
export type RoundNumber = 1 | 2 | 3 | 4 | 5;
export const ROUNDS = ROUND_SPEEDS.length as 5;
/** A round passes at "Great!". */
export const ROUND_PASS = 0.9;
/** Full speed passed this many times in a row and the spell is learnt. */
export const FULL_PASSES = 2;

export interface SpellProgress {
  /** The round to play next. */
  round: RoundNumber;
  /** In a slow round with the hands apart: the hand now learning. */
  part?: Hand;
  /** Rounds failed in a row at this speed: two drop back a speed. */
  fails: number;
  /** Full-speed rounds passed in a row. */
  fullPasses: number;
  learnt: boolean;
  /** When first and last practised (ms since 1970). */
  started: number;
  last: number;
  /** Rounds played to the end, passed or not: practice counts too. */
  rounds: number;
}

export function newProgress(spell: Spell, now = Date.now()): SpellProgress {
  return { round: 1, fails: 0, fullPasses: 0, learnt: false, started: now, last: now, rounds: 0, ...(spell.hands.kind === 'apart' ? { part: 'right' as Hand } : {}) };
}

export interface RoundPlan {
  round: RoundNumber;
  speed: number;
  /** The music waits for each note: no ember, no clock. */
  waits: boolean;
  /** The hands the pupil plays, and those the app plays for them. */
  pupil: Hand[];
  app: Hand[];
  /** "Round 2 of 5, at 65%". */
  label: string;
  /**
   * What passes it: `great` (90% or more, nothing missed) in the slow round and at full speed, where learning
   * a spell means playing it well; `uncaught` (reaching the end ahead of the ember) in the rounds between.
   */
  passBy: 'great' | 'uncaught';
  /** What passes the round, said before and during it. */
  goal: string;
}

/** What the next round is, for a spell not yet learnt; a learnt spell is cast at full speed. */
export function roundPlan(spell: Spell, progress: SpellProgress): RoundPlan {
  const round: RoundNumber = progress.learnt ? 5 : progress.round;
  const speed = ROUND_SPEEDS[round - 1]!;
  const waits = round === 1 && !progress.learnt;
  const all = handsOf(spell);
  let pupil = all;
  if (waits && spell.hands.kind === 'apart') pupil = [progress.part ?? 'right'];
  if (waits && spell.hands.kind === 'familiar') pupil = all.filter((h) => h !== (spell.hands as { hand: Hand }).hand);
  if (!pupil.length) pupil = all;
  const app = all.filter((h) => !pupil.includes(h));
  const handWords = pupil.length === 2 ? 'both hands' : pupil[0] === 'right' ? 'your right hand' : 'your left hand';
  const pct = Math.round(speed * 100);
  const label = progress.learnt ? 'Cast it at full speed' : `Round ${round} of ${ROUNDS}, at ${pct === 100 ? 'full speed' : `${pct}%`}`;
  const passBy = waits || round === 5 ? 'great' : 'uncaught';
  const goal = waits
    ? `Every note right, with ${handWords}: the music waits for you.${app.length ? ` I'll play the ${app[0]} hand.` : ''}`
    : round === 5 && !progress.learnt
      ? `Stay ahead of the ember with ${handWords}, and play it well: twice in a row to learn it.`
      : progress.learnt
        ? `Stay ahead of the ember with ${handWords}, and play it well.`
        : `Stay ahead of the ember with ${handWords}: notes in time knock it back; a wrong key freezes your wand.`;
  return { round, speed, waits, pupil, app, label, goal, passBy };
}

export type RoundEvent = 'passed' | 'nextHand' | 'learnt' | 'failed' | 'droppedBack' | 'cast';

/** Record a round played: passed (at "Great!") or not. */
export function recordRound(spell: Spell, progress: SpellProgress, passed: boolean, now = Date.now()): { progress: SpellProgress; event: RoundEvent } {
  const p: SpellProgress = { ...progress, last: now, rounds: progress.rounds + 1 };
  if (p.learnt) return { progress: p, event: passed ? 'cast' : 'failed' };
  if (!passed) {
    p.fails++;
    p.fullPasses = 0;
    if (p.fails >= 2 && p.round > 1) {
      p.round = (p.round - 1) as RoundNumber;
      p.fails = 0;
      if (p.round === 1 && spell.hands.kind === 'apart') p.part = 'right';
      return { progress: p, event: 'droppedBack' };
    }
    return { progress: p, event: 'failed' };
  }
  p.fails = 0;
  if (p.round === 1 && spell.hands.kind === 'apart' && (p.part ?? 'right') === 'right') {
    p.part = 'left';
    return { progress: p, event: 'nextHand' };
  }
  delete p.part;
  if (p.round < ROUNDS) {
    p.round = (p.round + 1) as RoundNumber;
    return { progress: p, event: 'passed' };
  }
  p.fullPasses++;
  if (p.fullPasses >= FULL_PASSES) {
    p.learnt = true;
    return { progress: p, event: 'learnt' };
  }
  return { progress: p, event: 'passed' };
}

/** How charged a spell is: 0 to 5, a pip for each round passed; a learnt spell is fully charged. */
export function charge(progress: SpellProgress): number {
  if (progress.learnt) return ROUNDS;
  return Math.min(ROUNDS, progress.round - 1 + (progress.fullPasses > 0 ? 1 : 0));
}

// ---- Judging ----

export type NoteResult = 'sure' | 'wobble' | 'stumble' | 'missed';
const NOTE_VALUE: Record<NoteResult, number> = { sure: 1, wobble: 0.7, stumble: 0.5, missed: 0 };

export interface RoundScore {
  notes: number;
  counts: Record<NoteResult, number>;
  /** 0 to 1: in time counts fully, a little early or late 0.7, a wrong key first 0.5, a missed note nothing. */
  score: number;
  passed: boolean;
  /** The ember caught the wand: a note wasn't played in time, and the spell fizzled. */
  fizzled: boolean;
}

/** Mark a round. `passBy`: what passes it (the round's plan says); by default "Great!". */
export function scoreRound(results: readonly NoteResult[], total: number, passBy: RoundPlan['passBy'] = 'great'): RoundScore {
  const counts: Record<NoteResult, number> = { sure: 0, wobble: 0, stumble: 0, missed: 0 };
  for (const r of results) counts[r]++;
  const fizzled = counts.missed > 0 || results.length < total;
  const score = total ? results.reduce((s, r) => s + NOTE_VALUE[r], 0) / total : 0;
  return { notes: total, counts, score, passed: !fizzled && (passBy === 'uncaught' || score >= ROUND_PASS - 1e-9), fizzled };
}

// ---- Rewards ----

/** Gold for a round played to the end: practice pays, a pass pays more, learning a spell most. */
export function roundGold(score: RoundScore, event: RoundEvent): number {
  if (score.fizzled) return 0;
  const played = score.counts.sure + score.counts.wobble;
  return Math.ceil(played / 2) + (event === 'learnt' ? 25 : score.passed ? 5 : 0);
}

/**
 * Magic titles, by spells learnt, spaced for a pupil's years on KeyQuest: some ten pieces a grade, up to
 * grade 3 or 4, with half to one spell a piece, is 20 to 40 spells. A spell from a piece counts one; a
 * tower spell (made up, or a classic) counts half, so titles mostly mark pieces learnt.
 */
export const MAGIC_TITLES: ReadonlyArray<{ spells: number; title: string }> = [
  { spells: 0, title: 'Novice' },
  { spells: 1, title: 'Apprentice' },
  { spells: 3, title: 'Initiate' },
  { spells: 6, title: 'Acolyte' },
  { spells: 10, title: 'Adept' },
  { spells: 15, title: 'Conjurer' },
  { spells: 20, title: 'Enchanter' },
  { spells: 26, title: 'Sorcerer' },
  { spells: 33, title: 'Magus' },
  { spells: 40, title: 'Mage' },
  { spells: 50, title: 'High Mage' },
  { spells: 60, title: 'Archmage' },
];

/** What a learnt spell counts towards titles: one from a piece, half from the tower. */
export const spellWorth = (spell: Pick<Spell, 'source'>): number => (spell.source === 'piece' ? 1 : 0.5);

export interface MagicLevel {
  /** Spells learnt, of any kind (they open the tower's floors). */
  learnt: number;
  /** What they count towards titles. */
  points: number;
  title: string;
  /** The next title, and how much more it needs (in pieces' spells; tower spells count half); null at the top. */
  next: { title: string; more: number } | null;
}

export function magicLevel(player: Pick<Player, 'spells'>): MagicLevel {
  const learnt = (player.spells ?? []).filter((s) => s.progress.learnt);
  const points = learnt.reduce((sum, s) => sum + spellWorth(s.spell), 0);
  let at = 0;
  MAGIC_TITLES.forEach((t, i) => {
    if (points >= t.spells) at = i;
  });
  const next = MAGIC_TITLES[at + 1];
  return { learnt: learnt.length, points, title: MAGIC_TITLES[at]!.title, next: next ? { title: next.title, more: next.spells - points } : null };
}

// ---- The spellbook ----

export interface SpellRecord {
  spell: Spell;
  progress: SpellProgress;
}

/** The player's record of a spell, if they've begun it. */
export const spellRecord = (player: Pick<Player, 'spells'>, id: string): SpellRecord | undefined => (player.spells ?? []).find((s) => s.spell.id === id);

/** Begin a spell (or carry on with it): its record in the spellbook. */
export function beginSpell(player: Player, spell: Spell, now = Date.now()): SpellRecord {
  const had = spellRecord(player, spell.id);
  if (had) return had;
  const record = { spell, progress: newProgress(spell, now) };
  player.spells = [...(player.spells ?? []), record];
  return record;
}

/** Spells begun and not yet learnt, most recently practised first; then those learnt. */
export function spellbook(player: Pick<Player, 'spells'>): { learning: SpellRecord[]; learnt: SpellRecord[] } {
  const all = [...(player.spells ?? [])].sort((a, b) => b.progress.last - a.progress.last);
  return { learning: all.filter((s) => !s.progress.learnt), learnt: all.filter((s) => s.progress.learnt) };
}

// ---- Names ----

/** Words for what the music does, by its shape. */
const FORMS: Record<string, readonly string[]> = {
  rising: ['Updraught', 'Ascent', 'Uplift', 'Skyward Charm'],
  falling: ['Cascade', 'Downpour', 'Descent', 'Falling Charm'],
  wave: ['Ripple', 'Tide', 'Swell', 'Wave Charm'],
  repeated: ['Pulse', 'Drumbeat', 'Echo', 'Knock'],
  leaping: ['Spark', 'Bolt', 'Leap', 'Flash'],
  plain: ['Ward', 'Charm', 'Song', 'Weave'],
};

/** Words for what the spell is made of: from the title if it suggests one, else from the music's character. */
const TITLE_ELEMENTS: ReadonlyArray<[RegExp, readonly string[]]> = [
  [/\b(wind|winds|windy|breeze|gale|air)\b/i, ['Gale', 'Wind', 'Breeze']],
  [/\b(storm|thunder|lightning)\b/i, ['Storm', 'Thunder']],
  [/\b(rain|rainy|raindrops?|shower)\b/i, ['Rain', 'Drizzle']],
  [/\b(snow|winter|ice|icy|frost|cold)\b/i, ['Frost', 'Snow', 'Ice']],
  [/\b(sun|sunny|summer|morning|dawn|day)\b/i, ['Sun', 'Dawn', 'Daylight']],
  [/\b(moon|night|evening|dusk|dream|dreams|lullaby|sleep)\b/i, ['Moon', 'Night', 'Dusk']],
  [/\b(stars?|starry|twinkle)\b/i, ['Star', 'Starlight']],
  [/\b(sea|ocean|waves?|river|stream|water|rain)\b/i, ['Sea', 'River', 'Water']],
  [/\b(fire|flames?|dragon|volcano)\b/i, ['Flame', 'Ember', 'Fire']],
  [/\b(forest|woods?|trees?|leaf|leaves|garden|flower|flowers)\b/i, ['Oak', 'Leaf', 'Bramble']],
  [/\b(mountains?|hills?|rock|stone|giant|king)\b/i, ['Stone', 'Mountain', 'Granite']],
  [/\b(birds?|wings?|owl|eagle|cuckoo|lark)\b/i, ['Wing', 'Feather']],
  [/\b(ghost|ghosts|spooky|haunted|shadow|shadows)\b/i, ['Shadow', 'Phantom']],
  [/\b(dance|waltz|minuet|jig|march)\b/i, ['Dancing', 'Whirling', 'Marching']],
];
const MOOD_ELEMENTS = {
  minor: ['Frost', 'Shadow', 'Mist', 'Moon'],
  major: ['Sun', 'Light', 'Dawn', 'Star'],
  low: ['Stone', 'Earth', 'Root'],
  swift: ['Swift', 'Storm', 'Quicksilver'],
};

export interface NameInput {
  notes: readonly SpellNote[];
  /** Crotchet beats a minute, at full speed. */
  tempo: number;
  title?: string;
  /** In a minor key. */
  minor?: boolean;
}

/** The music's shape: rising, falling, a wave, repeated notes, leaps, or plain. */
export function shapeOf(notes: readonly SpellNote[]): keyof typeof FORMS {
  // One line through the spell: the top note at each moment.
  const tops = [...new Map([...notes].sort((a, b) => a.beat - b.beat || b.note.pitch.midi - a.note.pitch.midi).map((n) => [n.beat, n.note.pitch.midi])).values()];
  if (tops.length < 2) return 'plain';
  const steps = tops.slice(1).map((m, i) => m - tops[i]!);
  const repeats = steps.filter((s) => s === 0).length;
  const leaps = steps.filter((s) => Math.abs(s) >= 5).length;
  const turns = steps.slice(1).filter((s, i) => s !== 0 && steps[i] !== 0 && Math.sign(s) !== Math.sign(steps[i]!)).length;
  const net = tops[tops.length - 1]! - tops[0]!;
  const span = Math.max(...tops) - Math.min(...tops);
  if (repeats >= steps.length / 2) return 'repeated';
  if (leaps >= steps.length / 3) return 'leaping';
  if (net >= 5 && net >= span * 0.6) return 'rising';
  if (net <= -5 && -net >= span * 0.6) return 'falling';
  if (turns >= 3 && span >= 3) return 'wave';
  return 'plain';
}

/** A number from a string, for choosing words the same way for the same spell every time. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * A spell's name: what it is made of, then what it does, such as "Gale Updraught" or "Frost Cascade". The
 * material comes from the piece's title when the title suggests one (wind, the sea, a dragon), else from the
 * music: a minor key, the low notes of the left hand, a swift tempo, or else a bright major. The shape gives
 * the second word. `seed` picks among the words, the same way for the same spell; `taken` names are avoided.
 */
export function nameSpell(input: NameInput, seed: number, taken: ReadonlySet<string> = new Set()): string {
  const fromTitle = input.title ? TITLE_ELEMENTS.find(([re]) => re.test(input.title!))?.[1] : undefined;
  const low = input.notes.length > 0 && input.notes.every((n) => n.hand === 'left');
  const quick = input.tempo * (Math.min(...input.notes.map((n) => n.length)) <= 0.5 ? 2 : 1) >= 220;
  const elements = fromTitle ?? (input.minor ? MOOD_ELEMENTS.minor : low ? MOOD_ELEMENTS.low : quick ? MOOD_ELEMENTS.swift : MOOD_ELEMENTS.major);
  const forms = FORMS[shapeOf(input.notes)]!;
  for (let i = 0; i < elements.length * forms.length; i++) {
    const k = seed + i;
    const name = `${elements[k % elements.length]} ${forms[Math.floor(k / elements.length) % forms.length]}`;
    if (!taken.has(name)) return name;
  }
  return `${elements[seed % elements.length]} ${forms[seed % forms.length]} ${taken.size + 1}`;
}

// ---- Saving ----

type StoredNote = [number, number, string, 'r' | 'l'];
interface StoredSpell extends Omit<Spell, 'notes'> {
  notes: StoredNote[];
}

export function storeSpell(spell: Spell): StoredSpell {
  return { ...spell, notes: spell.notes.map((n) => [n.beat, n.length, n.note.key, n.hand === 'right' ? 'r' : 'l']) };
}

function readSpell(data: unknown): Spell | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const s = data as Partial<StoredSpell>;
  if (typeof s.id !== 'string' || typeof s.name !== 'string' || !Array.isArray(s.notes) || !Array.isArray(s.time)) return undefined;
  const notes: SpellNote[] = [];
  for (const n of s.notes) {
    if (!Array.isArray(n) || typeof n[0] !== 'number' || typeof n[1] !== 'number' || typeof n[2] !== 'string') return undefined;
    try {
      notes.push({ beat: n[0], length: n[1], note: parseNote(n[2]), hand: n[3] === 'l' ? 'left' : 'right' });
    } catch {
      return undefined;
    }
  }
  if (!notes.length) return undefined;
  const hands = s.hands && typeof s.hands === 'object' && ['one', 'together', 'apart', 'familiar'].includes((s.hands as HandPlan).kind) ? (s.hands as HandPlan) : { kind: 'one' as const };
  return {
    id: s.id,
    name: s.name,
    source: s.source === 'classic' || s.source === 'piece' ? s.source : 'tower',
    ...(typeof s.credit === 'string' ? { credit: s.credit } : {}),
    time: [Number(s.time[0]) || 4, Number(s.time[1]) || 4],
    bars: typeof s.bars === 'number' && s.bars > 0 ? s.bars : 1,
    tempo: typeof s.tempo === 'number' && s.tempo > 0 ? s.tempo : 80,
    notes,
    hands,
    ...(typeof s.floor === 'number' ? { floor: s.floor } : {}),
  };
}

function readProgress(data: unknown, spell: Spell): SpellProgress {
  const fresh = newProgress(spell, 0);
  if (!data || typeof data !== 'object') return fresh;
  const p = data as Partial<SpellProgress>;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : d);
  return {
    round: num(p.round, 1, ROUNDS, 1) as RoundNumber,
    ...(p.part === 'left' || p.part === 'right' ? { part: p.part } : {}),
    fails: num(p.fails, 0, 9, 0),
    fullPasses: num(p.fullPasses, 0, FULL_PASSES, 0),
    learnt: p.learnt === true,
    started: num(p.started, 0, Number.MAX_SAFE_INTEGER, 0),
    last: num(p.last, 0, Number.MAX_SAFE_INTEGER, 0),
    rounds: num(p.rounds, 0, 1e6, 0),
  };
}

/** The spellbook as saved: each spell with its progress. */
export function storeSpellbook(records: readonly SpellRecord[]): unknown[] {
  return records.map((r) => ({ spell: storeSpell(r.spell), progress: r.progress }));
}

export function parseSpellbook(data: unknown): SpellRecord[] {
  if (!Array.isArray(data)) return [];
  const out: SpellRecord[] = [];
  for (const d of data) {
    if (!d || typeof d !== 'object') continue;
    const raw = (d as { spell?: unknown }).spell;
    // Saved spells are stored compactly; a spell straight from the game (with note objects) reads too.
    const spell =
      readSpell(raw) ??
      (raw && typeof raw === 'object' && Array.isArray((raw as Spell).notes) && (raw as Spell).notes[0] && typeof (raw as Spell).notes[0] === 'object' && !Array.isArray((raw as Spell).notes[0])
        ? readSpell(storeSpell(raw as Spell))
        : undefined);
    if (!spell || out.some((r) => r.spell.id === spell.id)) continue;
    out.push({ spell, progress: readProgress((d as { progress?: unknown }).progress, spell) });
  }
  return out;
}
