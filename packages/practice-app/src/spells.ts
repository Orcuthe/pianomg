import { CopyMeCoach, type CopyMeState } from '@pianomg/practice-coach';
import { loadScore, type Score, type Section } from '@pianomg/score-model';
import { spellName, type Spell, type Spellbook, type Spellbooks } from '@pianomg/piano-connect';
import { Library, learnableSections, type PieceRecord } from './library.js';
import { copyMeSections } from './structure.js';

/**
 * KeyQuest's spells, worked out from PianOMG's own records: each learnable section of a piece the pupil has
 * started is a spell. Known once Copy me has passed its bars (on the trail or from the Tower); cast once
 * the pupil has proved it by playing it in time from the Tower.
 */

/** Cast it: Play in time on the section at this speed, "Great!" to pass. */
export const CAST_SPEED = 0.7;
export const CAST_PASS = 90;

const scores = new Map<string, Score>();
function scoreOf(piece: PieceRecord): Score | null {
  let s = scores.get(piece.id);
  if (!s) {
    try {
      s = loadScore(piece.data);
    } catch {
      return null;
    }
    scores.set(piece.id, s);
  }
  return s;
}

/**
 * Whether Copy me has passed a section (just the bars it teaches, for one like an earlier one): every bar
 * learnt, and Copy me moved on past it, as the trail counts it. Skipping ahead to a later section doesn't
 * make the ones before known.
 */
export function copied(state: CopyMeState | undefined, range: { from: number; to: number }, coachSections: ReadonlyArray<{ from: number; to: number }>): boolean {
  if (!state) return false;
  const learnt = new Set(state.learnt);
  for (let b = range.from; b <= range.to; b++) if (!learnt.has(b)) return false;
  const coach = new CopyMeCoach({ sections: coachSections }, state);
  return coach.finished || coach.chunk.to > range.to;
}

/** One pupil's spellbooks: the pieces they've started (listened to or copied), a spell for each section. */
export async function spellbooksFor(library: Library, pupil: string | null, pieces: readonly PieceRecord[]): Promise<Spellbook[]> {
  const mine = Object.assign(new Library(library.store), { pupil });
  const books: Spellbook[] = [];
  for (const piece of pieces) {
    const hands = (await library.settings(piece.id)).youPlay;
    const [plan, state] = await Promise.all([mine.plan(piece.id), mine.copyState<CopyMeState>(piece.id, hands)]);
    if (!plan.listened.length && !state) continue;
    const score = scoreOf(piece);
    if (!score) continue;
    const sections = library.sections(piece);
    const learnable = learnableSections(sections);
    const all: Section[] = learnable.length ? learnable : [{ index: 0, label: '1', from: 0, to: score.measures.length - 1, firstNumber: score.measures[0]?.number ?? '1', lastNumber: score.measures.at(-1)?.number ?? '1' }];
    const coachSections = learnable.length ? copyMeSections(score, sections) : [{ from: 0, to: score.measures.length - 1 }];
    const used = new Set<string>();
    const spells: Spell[] = all.map((s, k) => {
      let name = spellName(piece.id, s.index);
      for (let n = 1; used.has(name); n++) name = spellName(piece.id, s.index + 100 * n);
      used.add(name);
      const range = coachSections[k] ?? { from: s.from, to: s.to };
      const state2 = plan.spells?.[s.index] === 'cast' ? 'cast' : copied(state, range, coachSections) ? 'known' : 'unknown';
      return { section: s.index, name, bars: s.firstNumber === s.lastNumber ? s.firstNumber : `${s.firstNumber}–${s.lastNumber}`, state: state2 };
    });
    books.push({ pieceId: piece.id, title: piece.title, spells });
  }
  return books;
}

/** Every pupil's spellbooks, for KeyQuest. */
export async function allSpellbooks(library: Library, pupils: ReadonlyArray<{ id: string }>): Promise<Spellbooks> {
  const pieces = (await library.list()).map((p) => p.piece);
  const out: Spellbooks = {};
  for (const id of pupils.length ? pupils.map((p) => p.id) : [null]) out[id ?? 'anyone'] = await spellbooksFor(library, id, pieces);
  return out;
}
