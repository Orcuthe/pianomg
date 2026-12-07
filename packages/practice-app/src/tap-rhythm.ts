import type { Hand, NoteEvent, Score } from '@pianomg/score-model';

/**
 * Tap the rhythm: the trail's rhythm step. The pupil taps the bars' rhythm on any key, with the click: one
 * tap where each note (or chord, or both hands together) starts. It's marked by Play in time's own scorer,
 * on a copy of the score with one note per onset, all on this key, and every key heard counted as this key.
 */
export const TAP_KEY = 60;

/** One note per moment a note starts in these hands, on `TAP_KEY`. */
export function tapScore(score: Score, hands: readonly Hand[]): Score {
  const onsets = new Map<number, NoteEvent>();
  for (const n of score.notes) {
    if (n.grace || !hands.includes(n.hand)) continue;
    const key = Math.round(n.start * 1000);
    const held = onsets.get(key);
    // The longest note starting there, so a held note in one hand isn't cut short by a quick one in the other.
    if (held && held.duration >= n.duration) continue;
    onsets.set(key, { ...n, id: held?.id ?? n.id, pitch: { ...n.pitch, midi: TAP_KEY }, hand: 'right', staff: 1 });
  }
  return { ...score, notes: [...onsets.values()].sort((a, b) => a.start - b.start) };
}

/** The pupil's real notes starting at a beat: what a tap there marks on the music. */
export function notesAt(score: Score, hands: readonly Hand[], beat: number): NoteEvent[] {
  return score.notes.filter((n) => !n.grace && hands.includes(n.hand) && Math.abs(n.start - beat) < 1e-3);
}
