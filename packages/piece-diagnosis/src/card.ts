import { pitchFromMidi, type Score, type Section } from '@pianomg/score-model';
import { BAR_REASON_WORDS, mapPiece, type PieceMap } from './score-map.js';
import { findLikenesses, findPhrases, type Phrase } from './structure.js';

/**
 * The piece's info card: what a teacher would point out before starting. How it's built (which bits repeat, which
 * are like each other), what to watch out for (in order through the piece), its feel, the hands, the markings.
 * All of it comes from the notes; the card is for the pupil, with one line for grown-ups.
 */
export interface PieceCard {
  title: string;
  /** "C major · 4/4 · lively, 132 beats a minute · 30 bars, about a minute" */
  facts: string;
  /** The form, one part per phrase: a letter ("A", or "A again"), its bars, and the phrase. */
  form: Array<{ letter: string; bars: string; phrase: Phrase }>;
  /** What repeats and what's alike, one sentence each. */
  built: string[];
  /** Tricky spots, in order through the piece: where, and why. */
  watch: Array<{ bars: string; from: number; to: number; why: string }>;
  /** The feel, if anything stands out (off-beat rhythm, quick notes). */
  feel: string[];
  hands: string[];
  markings: string[];
  /** For grown-ups. */
  difficulty: number;
}

const bars = (score: Score, from: number, to: number) => {
  const a = score.measures[from]?.number ?? String(from + 1);
  const b = score.measures[to]?.number ?? String(to + 1);
  return from === to ? `bar ${a}` : `bars ${a}–${b}`;
};
const Bars = (score: Score, from: number, to: number) => {
  const s = bars(score, from, to);
  return s[0]!.toUpperCase() + s.slice(1);
};

/** A note's name for a pupil: middle C called so. */
function noteName(midi: number): string {
  if (midi === 60) return 'middle C';
  return pitchFromMidi(midi).name;
}

function tempoWord(bpm: number): string {
  if (bpm < 70) return 'slow';
  if (bpm < 100) return 'steady';
  if (bpm < 125) return 'bright';
  return 'lively';
}

function lengthWords(seconds: number): string {
  if (seconds < 45) return 'under a minute';
  if (seconds < 75) return 'about a minute';
  const minutes = Math.round(seconds / 30) / 2;
  return `about ${minutes} minutes`;
}

export function pieceCard(score: Score, sections: readonly Section[], map: PieceMap = mapPiece(score)): PieceCard {
  const phrases = findPhrases(score, sections);
  const likenesses = findLikenesses(score, sections);

  // The form: a new letter for new music; a phrase that starts with an earlier phrase's opening gets its letter.
  const letterOf = new Map<number, string>();
  let next = 0;
  const form = phrases.map((p) => {
    const first = sections[p.sections[0]!];
    const backTo = p.repeatOf ?? (first?.repeatOf !== undefined ? phrases.find((q) => q.index < p.index && q.sections[0] === first.repeatOf)?.index : undefined);
    let letter: string;
    if (backTo !== undefined && letterOf.has(backTo)) letter = `${letterOf.get(backTo)!.split(' ')[0]} again`;
    else letter = String.fromCharCode(65 + next++);
    letterOf.set(p.index, letter);
    return { letter, bars: bars(score, p.from, p.to).replace(/^bars? /, ''), phrase: p };
  });

  // What repeats and what's alike.
  const built: string[] = [];
  for (const s of sections) {
    if (s.repeatOf === undefined) continue;
    const of = sections[s.repeatOf]!;
    const writtenOut = score.measures[s.from]?.written === undefined;
    const what = of.from === 0 ? `the opening (${bars(score, of.from, of.to)})` : bars(score, of.from, of.to);
    built.push(`${Bars(score, s.from, s.to)} ${writtenOut ? 'are' : 'repeat'} ${what}${writtenOut ? ' again' : ''}: you learn them once.`);
  }
  for (const [index, like] of likenesses) {
    const s = sections[index]!;
    const of = sections[like.of]!;
    const firstDiffer = Math.min(...like.differ);
    if (like.sameHands.length === 1) {
      const other = like.sameHands[0] === 'left' ? 'right' : 'left';
      built.push(`${Bars(score, s.from, s.to)} start like ${bars(score, of.from, of.to)}: the ${like.sameHands[0]} hand is the same, the ${other} hand goes somewhere new.`);
    } else if (firstDiffer > s.from) {
      built.push(`${Bars(score, s.from, s.to)} are like ${bars(score, of.from, of.to)} until ${bars(score, firstDiffer, firstDiffer)}, then something new.`);
    } else {
      const numbers = like.differ.map((i) => score.measures[i]?.number ?? String(i + 1));
      const list = numbers.length > 1 ? `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}` : numbers[0];
      built.push(`${Bars(score, s.from, s.to)} are like ${bars(score, of.from, of.to)}, with changes in bar${numbers.length > 1 ? 's' : ''} ${list}.`);
    }
  }
  built.sort((a, b) => firstBar(a) - firstBar(b));

  // Watch out for: the tricky spots, in order through the piece.
  const watch = [...map.tricky]
    .sort((a, b) => a.from - b.from)
    .map((t) => ({ bars: Bars(score, t.from, t.to), from: t.from, to: t.to, why: t.reasons.map((r) => BAR_REASON_WORDS[r]).join(', ') || 'lots going on' }));

  // The feel.
  const played = map.bars.filter((b) => b.score > 0);
  const offBeat = played.filter((b) => b.counts.offBeat > 0).length / Math.max(1, played.length);
  const quick = played.filter((b) => b.counts.onsetsPerBeat >= 2).length / Math.max(1, played.length);
  const feel: string[] = [];
  if (offBeat >= 0.3) feel.push('Lots of notes start just before the beat and are held over it: count carefully, and feel the beat.');
  if (quick >= 0.3) feel.push('Plenty of quick notes: keep them even.');

  // The hands.
  const hands: string[] = [];
  for (const h of ['right', 'left'] as const) {
    const m = map.hands[h];
    if (m.low === null || m.high === null) continue;
    const moves = m.positions.length - 1;
    const where = `from ${noteName(m.low)} to ${noteName(m.high)}`;
    const moving = moves === 0 ? 'and stays in one place' : moves <= 2 ? `and moves position ${moves === 1 ? 'once' : 'twice'}` : `and moves about (${moves} new positions)`;
    hands.push(`${h === 'right' ? 'Right' : 'Left'} hand: ${where}, ${moving}.`);
  }

  // The markings.
  const markings: string[] = [];
  const dynamics = [...new Set(score.dynamics.map((d) => d.mark))];
  if (dynamics.length) markings.push(`Loud and soft: ${dynamics.join(', ')}`);
  const has = (a: string) => score.notes.some((n) => n.articulations.includes(a as never));
  if (has('accent') || has('strong-accent')) markings.push('Accents');
  if (has('staccato') || has('staccatissimo')) markings.push('Staccato');
  if (score.notes.some((n) => n.slurs.length)) markings.push('Slurs');
  if (has('fermata')) markings.push('A pause (fermata)');

  const seconds = (score.duration / Math.max(1, map.bpm)) * 60;
  return {
    title: score.title ?? 'This piece',
    facts: [map.key.name, `${map.time.beats}/${map.time.beatType}`, `${tempoWord(map.bpm)}, ${Math.round(map.bpm)} beats a minute`, `${score.measures.length} bars, ${lengthWords(seconds)}`].join(' · '),
    form,
    built,
    watch,
    feel,
    hands,
    markings,
    difficulty: map.difficulty,
  };
}

const firstBar = (sentence: string) => Number(/\d+/.exec(sentence)?.[0] ?? 0);
