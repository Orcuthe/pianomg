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
  /** A note about the piece that came with the score, if any. */
  about?: string;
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
    // Back to an earlier phrase: a repeat of it, or (the second time through a repeat sign) like it, with a
    // different ending.
    const like = first && (score.measures[first.from]?.pass ?? 1) > 1 ? likenesses.get(first.index)?.of : undefined;
    const startsAs = first?.repeatOf ?? like;
    const backTo = p.repeatOf ?? (startsAs !== undefined ? phrases.find((q) => q.index < p.index && q.sections[0] === startsAs)?.index : undefined);
    let letter: string;
    if (backTo !== undefined && letterOf.has(backTo)) letter = `${letterOf.get(backTo)!.split(' ')[0]} again`;
    else letter = String.fromCharCode(65 + next++);
    letterOf.set(p.index, letter);
    return { letter, bars: printedBars(score, p.from, p.to), phrase: p };
  });

  // What repeats and what's alike. Repeat signs first: the printed bars played twice, as whole stretches, and
  // where the second time ends differently (a 2nd-time ending).
  const built: string[] = [];
  const printed = (i: number) => score.measures[i]?.number ?? String(i + 1);
  const again = (s: Section) => (score.measures[s.from]?.pass ?? 1) > 1;
  const stretches: Array<{ first: string; last: string; endings: string[] }> = [];
  for (const s of sections) {
    if (!again(s)) continue;
    const like = likenesses.get(s.index);
    const of = s.repeatOf !== undefined ? sections[s.repeatOf] : like ? sections[like.of] : undefined;
    if (!of) continue;
    const endings = like ? like.differ.map((d) => `bar ${printed(d)} instead of bar ${printed(of.from + (d - s.from))}`) : [];
    const prev = stretches.at(-1);
    const prevSection = sections[s.index - 1];
    if (prev && prevSection && again(prevSection) && prevSection.to + 1 === s.from) {
      prev.last = printed(of.to);
      prev.endings.push(...endings);
    } else stretches.push({ first: printed(of.from), last: printed(of.to), endings });
  }
  if (stretches.length) {
    const named = stretches.map((r) => (r.first === r.last ? `bar ${r.first}` : `bars ${r.first}–${r.last}`));
    const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0]!;
    built.push(`${list[0]!.toUpperCase()}${list.slice(1)} ${stretches.length > 1 ? 'are each' : 'are'} played twice (repeat signs): you learn ${stretches.length > 1 ? 'each' : 'them'} once.`);
    for (const r of stretches) if (r.endings.length) built.push(`The second time through bars ${r.first}–${r.last}, play ${r.endings.join(', ')}.`);
  }
  for (const s of sections) {
    if (s.repeatOf === undefined || again(s)) continue;
    const of = sections[s.repeatOf]!;
    const writtenOut = score.measures[s.from]?.written === undefined;
    const what = of.from === 0 ? `the opening (${bars(score, of.from, of.to)})` : bars(score, of.from, of.to);
    built.push(`${Bars(score, s.from, s.to)} ${writtenOut ? 'are' : 'repeat'} ${what}${writtenOut ? ' again' : ''}: you learn them once.`);
  }
  for (const [index, like] of likenesses) {
    const s = sections[index]!;
    if (again(s)) continue;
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
  // Repeat signs first; the rest in order through the piece.
  const signs = built.splice(0, stretches.length ? 1 + stretches.filter((r) => r.endings.length).length : 0);
  built.sort((a, b) => firstBar(a) - firstBar(b));
  built.unshift(...signs);

  // Watch out for: the tricky spots, in order through the piece.
  const watch = [...map.tricky]
    .sort((a, b) => a.from - b.from)
    .map((t) => ({ bars: Bars(score, t.from, t.to), from: t.from, to: t.to, why: t.reasons.map((r) => BAR_REASON_WORDS[r]).join(', ') || 'lots going on' }));

  // The feel.
  const played = map.bars.filter((b) => b.score > 0);
  const offBeat = played.filter((b) => b.counts.offBeat > 0).length / Math.max(1, played.length);
  const quick = played.filter((b) => b.counts.momentsPerBeat >= 2).length / Math.max(1, played.length);
  const feel: string[] = [];
  const { beats, beatType } = map.time;
  if (beats === 3 && beatType === 4) feel.push('In three: a strong first beat in every bar, like a dance.');
  else if (beats === 6 && beatType === 8) feel.push('In two big beats a bar, each split into three.');

  if (offBeat >= 0.3) feel.push('Lots of notes start just before the beat and are held over it: count carefully, and feel the beat.');
  if (quick >= 0.3) feel.push('Plenty of quick notes: keep them even.');
  const marks = new Set(score.dynamics.map((d) => d.mark));
  const loud = ['f', 'ff', 'fff', 'sf', 'sfz'].some((d) => marks.has(d));
  const soft = ['p', 'pp', 'ppp'].some((d) => marks.has(d));
  if (loud && soft) feel.push('Loud and soft parts take turns: make the difference clear.');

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
  const pins = new Set((score.hairpins ?? []).map((h) => h.type));
  if (pins.size) markings.push(pins.size === 2 ? 'Getting louder and softer (hairpins)' : pins.has('crescendo') ? 'Getting louder (a hairpin)' : 'Getting softer (a hairpin)');
  // Words that tell how to play: the mood, and slowing down or speeding up. Bracketed notes ("(on repeat: 2)") aren't.
  const said = [...new Set((score.words ?? []).map((w) => w.text.replace(/\s+/g, ' ').trim()).filter((t) => /^[A-Za-z]/.test(t)))];
  if (said.length) markings.push(`Words: ${said.map((t) => `“${t}”${meaning(t)}`).join(', ')}`);
  const has = (a: string) => score.notes.some((n) => n.articulations.includes(a as never));
  if (has('accent') || has('strong-accent')) markings.push('Accents');
  if (has('staccato') || has('staccatissimo')) markings.push('Staccato');
  if (score.notes.some((n) => n.slurs.length)) markings.push('Slurs');
  if (has('fermata')) markings.push('A pause (fermata)');

  const seconds = (score.duration / Math.max(1, map.bpm)) * 60;
  return {
    title: score.title ?? 'This piece',
    facts: [map.key.name, `${map.time.beats}/${map.time.beatType}`, `${tempoWord(map.bpm)}, ${Math.round(map.bpm)} beats a minute`, `${barCount(score)}, ${lengthWords(seconds)}`].join(' · '),
    form,
    built,
    watch,
    feel,
    hands,
    markings,
    ...(score.programNote ? { about: score.programNote } : {}),
    difficulty: map.difficulty,
  };
}

/** What a common Italian word on the music means, for a young pupil. */
function meaning(text: string): string {
  const t = text.toLowerCase();
  if (/^(rit|ritard|rall)/.test(t)) return ' (slow down)';
  if (/^accel/.test(t)) return ' (speed up)';
  if (/^a tempo/.test(t)) return ' (back to the speed)';
  if (/^(cresc)/.test(t)) return ' (get louder)';
  if (/^(dim|decresc)/.test(t)) return ' (get softer)';
  if (/^legato/.test(t)) return ' (smoothly)';
  return '';
}

/** Printed bar numbers for some played bars, runs joined: "9–15 and 17" where a 2nd-time ending jumps. */
function printedBars(score: Score, from: number, to: number): string {
  const runs: string[][] = [];
  for (let i = from; i <= to; i++) {
    const n = score.measures[i]?.number ?? String(i + 1);
    const run = runs.at(-1);
    const prev = run?.at(-1);
    if (run && prev !== undefined && Number(n) === Number(prev) + 1) run.push(n);
    else runs.push([n]);
  }
  const words = runs.map((r) => (r.length > 1 ? `${r[0]}–${r.at(-1)}` : r[0]!));
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]!;
}

/** "17 bars (32 with the repeats)", or "30 bars". */
function barCount(score: Score): string {
  const written = score.writtenMeasures?.length ?? score.measures.length;
  return written === score.measures.length ? `${written} bars` : `${written} bars (${score.measures.length} with the repeats)`;
}

const firstBar = (sentence: string) => Number(/\d+/.exec(sentence)?.[0] ?? 0);
