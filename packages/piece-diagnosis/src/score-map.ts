import type { Hand, NoteEvent, Score } from '@pianomg/score-model';

/**
 * Reading a piece before it is played: what a teacher sees at a glance. Key, time and tempo; the hands' ranges
 * and where they move; how hard each bar looks and why; the probably-hardest bar; and a rough difficulty rating.
 * Everything here is a guess from the notes on the page, and is shown as one.
 */

/** Why a bar looks hard. */
export type BarReason = 'quickNotes' | 'busyHands' | 'offBeat' | 'leaps' | 'wideChords' | 'handMoves' | 'accidentals';

export const BAR_REASON_WORDS: Record<BarReason, string> = {
  quickNotes: 'lots of quick notes',
  busyHands: 'both hands busy at once',
  offBeat: 'off-beat rhythm',
  leaps: 'big leaps',
  wideChords: 'wide chords',
  handMoves: 'the hand moves to a new position',
  accidentals: 'sharps or flats outside the key',
};

export interface BarDifficulty {
  /** 0-based bar, in played order. */
  index: number;
  /** The bar number as printed. */
  number: string;
  /** Higher is harder; only meaningful against the piece's other bars. 0 for a bar with nothing to play. */
  score: number;
  /** The main reasons, most important first (at most two). */
  reasons: BarReason[];
  /** The counts behind the score. */
  /** onsetsPerBeat: notes a beat, each hand's counted; momentsPerBeat: moments a beat when something is played. */
  counts: { onsetsPerBeat: number; momentsPerBeat: number; offBeat: number; leaps: number; wideChords: number; handMoves: number; accidentals: number };
}

/** Where a hand sits for a while: a span it can cover without moving. */
export interface HandPosition {
  /** First and last bar (0-based, played order) in this position. */
  from: number;
  to: number;
  low: number;
  high: number;
}

export interface HandMap {
  /** Lowest and highest notes (MIDI), or null if the hand has nothing to play. */
  low: number | null;
  high: number | null;
  positions: HandPosition[];
}

export interface TrickySpot {
  /** First and last bar (0-based, played order, inclusive). */
  from: number;
  to: number;
  /** The hardest bar in the spot. */
  peak: BarDifficulty;
  /** Why, from all the spot's bars, most important first (at most two). */
  reasons: BarReason[];
}

export interface PieceMap {
  key: { fifths: number; name: string };
  time: { beats: number; beatType: number };
  /** Quarter notes per minute at the start. */
  bpm: number;
  bars: BarDifficulty[];
  /** The bar that probably needs most work, first time it is played; null if nothing is to be played. */
  hardest: BarDifficulty | null;
  /**
   * The tricky spots: runs of bars that stand out from the rest of the piece, hardest first. A longer piece can
   * have several; each may need its own work. Repeats of the same printed bars are listed once.
   */
  tricky: TrickySpot[];
  hands: Record<Hand, HandMap>;
  /** Each bar's difficulty for each hand on its own, scored as `bars` are. */
  handBars: Record<Hand, BarDifficulty[]>;
  /** A rough difficulty, 1 (a first piece) to 10 (well beyond beginners), for sizing a quest. */
  difficulty: number;
}

const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClass = (name: string) => (PITCH_CLASS[name[0]!]! + (name.includes('#') ? 1 : name.length > 1 && name.endsWith('b') ? -1 : 0) + 12) % 12;

/** The key's name. Minor when the piece ends on the relative minor's keynote in the bass, else major. */
export function keyName(score: Score): { fifths: number; name: string } {
  const fifths = score.measures[0]?.keyFifths ?? 0;
  const i = Math.max(-7, Math.min(7, fifths)) + 7;
  const last = score.notes.filter((n) => !n.grace && !n.tap).at(-1);
  const bass = last ? Math.min(...score.notes.filter((n) => n.start === last.start && !n.tap).map((n) => n.pitch.midi)) : null;
  const minor = bass !== null && bass % 12 === pitchClass(MINOR[i]!);
  return { fifths, name: minor ? `${MINOR[i]} minor` : `${MAJOR[i]} major` };
}

/** The alteration the key signature gives each letter. */
function keyAlters(fifths: number): Record<string, number> {
  const sharps = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const out: Record<string, number> = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  if (fifths > 0) for (const s of sharps.slice(0, fifths)) out[s] = 1;
  if (fifths < 0) for (const s of [...sharps].reverse().slice(0, -fifths)) out[s] = -1;
  return out;
}

/** One moment a hand plays: a single note or a chord. */
interface Onset {
  start: number;
  /** When its longest note ends. */
  end: number;
  bar: number;
  midis: number[];
}

function onsets(notes: readonly NoteEvent[], hand: Hand): Onset[] {
  const out: Onset[] = [];
  for (const n of notes) {
    // Taps (clicks, knocks: any key) say nothing of where the hand is.
    if (n.hand !== hand || n.grace || n.tap) continue;
    const last = out.at(-1);
    if (last && Math.abs(last.start - n.start) < 1e-6) {
      last.midis.push(n.pitch.midi);
      last.end = Math.max(last.end, n.start + n.duration);
    } else out.push({ start: n.start, end: n.start + n.duration, bar: n.measureIndex, midis: [n.pitch.midi] });
  }
  for (const o of out) o.midis.sort((a, b) => a - b);
  return out;
}

/** The widest span a hand covers without moving: a sixth (9 semitones), as for a young pupil's hand. */
export const HAND_SPAN = 9;
/** A leap: more than a fifth between one moment and the next, measured on the outer voice. */
const LEAP = 8;
/** A wide chord: more than a fifth within one hand. */
const WIDE = 8;

function handPositions(list: readonly Onset[]): { positions: HandPosition[]; movesInBar: Map<number, number> } {
  const positions: HandPosition[] = [];
  const movesInBar = new Map<number, number>();
  for (const o of list) {
    const lo = o.midis[0]!;
    const hi = o.midis.at(-1)!;
    const here = positions.at(-1);
    if (here && Math.max(here.high, hi) - Math.min(here.low, lo) <= HAND_SPAN) {
      here.low = Math.min(here.low, lo);
      here.high = Math.max(here.high, hi);
      here.to = o.bar;
      continue;
    }
    if (here) movesInBar.set(o.bar, (movesInBar.get(o.bar) ?? 0) + 1);
    positions.push({ from: o.bar, to: o.bar, low: lo, high: hi });
  }
  return { positions, movesInBar };
}

export function mapPiece(score: Score): PieceMap {
  const key = keyName(score);
  const alters = keyAlters(key.fifths);
  const first = score.measures[0];
  const hands: Hand[] = ['right', 'left'];
  // Printed bars played the first time: a later pass of one of these is a repeat. (A 2nd-time ending is
  // printed bars of its own, played only once, so it counts.)
  const firstPassWritten = new Set(score.measures.filter((m) => (m.pass ?? 1) === 1).map((m) => m.written ?? m.index));
  const firstPassHas = (bar: number) => firstPassWritten.has(score.measures[bar]?.written ?? bar);
  const handOnsets = Object.fromEntries(hands.map((h) => [h, onsets(score.notes, h)])) as Record<Hand, Onset[]>;
  const handInfo = Object.fromEntries(
    hands.map((h) => {
      const list = handOnsets[h];
      const all = list.flatMap((o) => o.midis);
      const { movesInBar } = handPositions(list);
      // Positions for the hand's map once through the printed music: a repeat doesn't add new positions.
      const { positions } = handPositions(list.filter((o) => (score.measures[o.bar]?.pass ?? 1) === 1 || !firstPassHas(o.bar)));
      return [h, { map: { low: all.length ? Math.min(...all) : null, high: all.length ? Math.max(...all) : null, positions }, movesInBar }];
    }),
  ) as Record<Hand, { map: HandMap; movesInBar: Map<number, number> }>;

  /** Each bar's difficulty for these hands: both for the piece, one for a hand on its own. */
  const barsFor = (hands: readonly Hand[]): BarDifficulty[] => score.measures.map((m) => {
    // Notes played, hand by hand (both hands busy is more to do), and the moments something is played (how
    // quick the music is: both hands together count once).
    let onsetCount = 0;
    const moments = new Set<number>();
    let leaps = 0;
    let wideChords = 0;
    let handMoves = 0;
    for (const h of hands) {
      const list = handOnsets[h];
      list.forEach((o, i) => {
        if (o.bar !== m.index) return;
        onsetCount++;
        moments.add(Math.round(o.start * 1000));
        if (o.midis.at(-1)! - o.midis[0]! >= WIDE) wideChords++;
        const prev = list[i - 1];
        if (prev) {
          // The melody's top note in the right hand, the bass's bottom note in the left.
          const a = h === 'right' ? prev.midis.at(-1)! : prev.midis[0]!;
          const b = h === 'right' ? o.midis.at(-1)! : o.midis[0]!;
          const jump = Math.abs(b - a);
          if (jump >= LEAP) leaps += jump >= 12 ? 2 : 1;
        }
      });
      handMoves += handInfo[h].movesInBar.get(m.index) ?? 0;
    }
    // Off-beat: a moment that starts between beats and is held over the next beat (syncopation).
    let offBeat = 0;
    for (const h of hands) {
      for (const o of handOnsets[h]) {
        if (o.bar !== m.index) continue;
        const inBeat = o.start - Math.floor(o.start + 1e-6);
        if (inBeat > 1e-6 && o.end > Math.ceil(o.start) + 1e-6) offBeat++;
      }
    }
    const accidentals = score.notes.filter((n) => n.measureIndex === m.index && !n.grace && hands.includes(n.hand) && n.pitch.alter !== alters[n.pitch.step]).length;
    const onsetsPerBeat = m.duration > 0 ? onsetCount / m.duration : 0;
    const momentsPerBeat = m.duration > 0 ? moments.size / m.duration : 0;
    // More than a note a beat counts; split between quick notes and both hands being busy at once.
    const parts: Array<[BarReason, number]> = [
      ['quickNotes', Math.max(0, momentsPerBeat - 1) * 1.5],
      ['busyHands', Math.max(0, onsetsPerBeat - Math.max(1, momentsPerBeat)) * 1.5],
      ['offBeat', offBeat * 0.9],
      ['leaps', leaps * 1.5],
      ['wideChords', wideChords * 0.8],
      ['handMoves', handMoves * 1.2],
      ['accidentals', accidentals * 0.6],
    ];
    const score_ = onsetCount ? onsetsPerBeat + parts.reduce((s, [, v]) => s + v, 0) : 0;
    const reasons = parts
      .filter(([, v]) => v >= 1)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([r]) => r);
    return { index: m.index, number: m.number, score: Math.round(score_ * 100) / 100, reasons, counts: { onsetsPerBeat: Math.round(onsetsPerBeat * 100) / 100, momentsPerBeat: Math.round(momentsPerBeat * 100) / 100, offBeat, leaps, wideChords, handMoves, accidentals } };
  });
  const bars = barsFor(hands);
  const byHand = { right: barsFor(['right']), left: barsFor(['left']) };

  // The hardest bar the first time it's played: a repeat of a printed bar is the same music.
  const seen = new Set<number>();
  let hardest: BarDifficulty | null = null;
  for (const bar of bars) {
    const written = score.measures[bar.index]?.written ?? bar.index;
    if (seen.has(written)) continue;
    seen.add(written);
    if (bar.score > 0 && (!hardest || bar.score > hardest.score)) hardest = bar;
  }

  return {
    key,
    tricky: trickySpots(score, bars),
    time: { beats: first?.timeSignature.beats ?? 4, beatType: first?.timeSignature.beatType ?? 4 },
    bpm: score.tempos[0]?.bpm ?? 100,
    bars,
    hardest,
    hands: { right: handInfo.right.map, left: handInfo.left.map },
    handBars: byHand,
    difficulty: rateDifficulty(score, bars, handOnsets),
  };
}

/**
 * The tricky spots: bars clearly harder than the piece's usual bar (half as hard again, and at least 1.5 more),
 * joined into runs, hardest first; at most one for every six bars. A piece that's even throughout has none
 * beyond its hardest bar.
 */
function trickySpots(score: Score, bars: readonly BarDifficulty[]): TrickySpot[] {
  const played = bars.filter((b) => b.score > 0);
  if (!played.length) return [];
  const sorted = played.map((b) => b.score).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  // A bar with exactly the same notes as an earlier one (a repeat, or written out again) is the same spot.
  const firstTime = new Set<string>();
  const content = barContents(score);
  const isTricky = (b: BarDifficulty) => {
    const key = content[b.index] || `bar${score.measures[b.index]?.written ?? b.index}`;
    if (firstTime.has(key)) return false;
    firstTime.add(key);
    return b.score >= median * 1.5 && b.score >= median + 1.5;
  };
  const spots: TrickySpot[] = [];
  for (const bar of bars) {
    if (!isTricky(bar)) continue;
    const last = spots.at(-1);
    if (last && last.to === bar.index - 1) {
      last.to = bar.index;
      if (bar.score > last.peak.score) last.peak = bar;
    } else spots.push({ from: bar.index, to: bar.index, peak: bar, reasons: [] });
  }
  for (const spot of spots) {
    const tally = new Map<BarReason, number>();
    for (const b of bars.slice(spot.from, spot.to + 1)) b.reasons.forEach((r, i) => tally.set(r, (tally.get(r) ?? 0) + (i === 0 ? 2 : 1)));
    spot.reasons = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([r]) => r);
  }
  return spots.sort((a, b) => b.peak.score - a.peak.score).slice(0, Math.max(1, Math.ceil(bars.length / 6)));
}

/**
 * A rough difficulty, 1 to 10, from how busy the hardest quarter of the piece is (its bar scores, and notes per
 * second at the marked tempo), how often the hands leap or move, the range, and the hands mostly playing together.
 */
function rateDifficulty(score: Score, bars: readonly BarDifficulty[], handOnsets: Record<Hand, Onset[]>): number {
  const played = bars.filter((b) => b.score > 0);
  if (!played.length) return 1;
  const bpm = score.tempos[0]?.bpm ?? 100;
  const top = [...played].sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.ceil(played.length / 4)));
  const intensity = top.reduce((s, b) => s + b.score, 0) / top.length;
  const notesPerSecond = (top.reduce((s, b) => s + b.counts.onsetsPerBeat, 0) / top.length) * (bpm / 60);
  // How much the hands play at the same time: 0 (one hand at a time) to 1.
  const lh = new Set(handOnsets.left.map((o) => o.start));
  const together = handOnsets.right.length ? handOnsets.right.filter((o) => lh.has(o.start)).length / handOnsets.right.length : 0;
  const midis = score.notes.filter((n) => !n.tap).map((n) => n.pitch.midi);
  const range = Math.max(...midis) - Math.min(...midis);
  const moves = played.reduce((n, b) => n + b.counts.handMoves + b.counts.leaps, 0) / played.length;
  const offBeat = played.reduce((n, b) => n + b.counts.offBeat, 0) / played.length;
  // Calibrated on real pieces: Twinkle, Lightly Row and Ode to Joy 1 (barely registering); Hip-hop (132 bpm,
  // syncopated chords) 5; Berry's Smoothie (quick notes, wide chords, a left hand that roams down to G1) 6.
  const raw =
    1 +
    Math.max(0, intensity - 2.5) * 0.25 +
    Math.max(0, notesPerSecond - 2.5) * 0.5 +
    Math.max(0, range - 24) / 16 +
    moves +
    offBeat * 1.2 +
    (together > 0.6 ? 0.5 : 0);
  return Math.max(1, Math.min(10, Math.round(raw)));
}

/** Each bar's notes as text, the same for the same music. */
function barContents(score: Score): string[] {
  const out: string[][] = score.measures.map(() => []);
  for (const n of score.notes) {
    const m = score.measures[n.measureIndex];
    if (m && !n.grace) out[n.measureIndex]!.push(`${n.hand[0]}${n.pitch.midi}@${Math.round((n.start - m.start) * 48)}:${Math.round(n.duration * 48)}`);
  }
  return out.map((x) => x.sort().join(' '));
}

/**
 * Where a loop or join should start so it never begins halfway through a held (tied) note: the earliest start
 * of any note still sounding as `bar` begins, else the bar itself.
 */
export function tieSafeStart(score: Score, bar: number): { bar: number; beat: number } {
  const m = score.measures[bar];
  if (!m) return { bar, beat: 0 };
  let beat = m.start;
  let startBar = bar;
  for (const n of score.notes) {
    if (n.start >= m.start - 1e-6) break;
    if (n.start + n.duration > m.start + 1e-6 && n.start < beat) {
      beat = n.start;
      startBar = n.measureIndex;
    }
  }
  return { bar: startBar, beat };
}

/**
 * What a hand has to do in some bars (0-based, inclusive), for deciding whether it needs practising on its own:
 * - none: nothing to play;
 * - simple: long notes (a minim or longer, on average) on the beat: a held bass or chord, say. At that pace a
 *   move to another position has time to happen, so it doesn't make the part harder;
 * - real: anything more, which is worth learning on its own before the hands go together.
 */
export type HandPart = 'none' | 'simple' | 'real';

export function handPart(map: PieceMap, hand: Hand, from: number, to: number): HandPart {
  const bars = map.handBars[hand].filter((b) => b.index >= from && b.index <= to);
  const playing = bars.filter((b) => b.score > 0);
  if (!playing.length) return 'none';
  const perBeat = playing.reduce((s, b) => s + b.counts.onsetsPerBeat, 0) / playing.length;
  const busy = playing.some((b) => b.counts.offBeat > 0);
  return perBeat <= 0.5 + 1e-6 && !busy ? 'simple' : 'real';
}
