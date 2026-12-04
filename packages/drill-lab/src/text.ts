import type { DrillNote, DrillStyleName, DrillSummary, NoteSetName, Readiness } from '@pianomg/drill-engine';

/** How a note is named on screen: "G4", or "middle C (bass)" where the stave matters. */
export function noteLabel(note: DrillNote): string {
  if (note.pitch.midi === 60) return `middle C (${note.clef})`;
  // Only the accidental after the letter, never the letter B itself. (No lookbehind: older phones lack it.)
  return note.pitch.name.replace(/^([A-G])#/, '$1♯').replace(/^([A-G])b/, '$1♭');
}

export const SET_NAMES: Record<NoteSetName, string> = {
  landmarks: 'Landmarks: bass F, middle C, treble G',
  landmarksAndNeighbours: 'Landmarks and their neighbours',
  middle: 'Middle of the keyboard: C3 to G4',
  treble: 'Treble stave: C4 to A5',
  bass: 'Bass stave: F2 to C4',
  grandStaff: 'Both staves with ledger lines: C2 to C6',
};

export const STYLE_TEXT: Record<DrillStyleName, { name: string; about: string }> = {
  accuracy: { name: 'Careful reading', about: 'No clock. Find each note; only the first try counts. Start here with new notes.' },
  speed: { name: 'Against the clock', about: 'A clock that follows you: beat it about four times in five, and it gets quicker as you do.' },
  review: { name: 'Fix weak notes', about: 'Calm practice of the five notes you find hardest, from your record.' },
  flow: { name: 'Steps and skips', about: 'Short runs of notes that climb or fall. Read them left to right.' },
  switching: { name: 'Switch staves', about: 'Treble and bass mixed, four seconds each. Six mistakes and it ends.' },
  octaves: { name: 'Octave locks', about: 'The same letter in different octaves. Exactly the right key every time.' },
};

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** A key's name from its MIDI number, such as "G4" or "C♯5". */
export function keyName(midi: number): string {
  return `${SHARP_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

const percent = (x: number) => `${Math.round(x * 100)}%`;
const seconds = (x: number) => `${x.toFixed(1)} s`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** Whether the clock is a good idea yet, in a sentence. */
export function readinessText(r: Readiness, setSize: number): string {
  if (r.unseen === setSize) return 'New notes: start with careful reading.';
  if (r.readyForTiming) {
    return `Ready for the clock: ${percent(r.firstTryRate)} right first time, typically ${seconds(r.typicalSpeed ?? 0)}.`;
  }
  const reasons: string[] = [];
  if (r.unseen > 0) reasons.push(`${r.unseen} ${r.unseen === 1 ? 'note needs' : 'notes need'} more practice first`);
  if (r.firstTryRate < 0.9) reasons.push(`${percent(r.firstTryRate)} right first time (aim for 90%)`);
  if (r.typicalSpeed !== null && r.typicalSpeed > 2.5) reasons.push(`typically ${seconds(r.typicalSpeed)} (aim for 2.5 s)`);
  return `Not ready for the clock yet: ${reasons.join(', ')}.`;
}

/** The debrief, as short lines of plain English. */
export function debrief(s: DrillSummary): string[] {
  if (s.notes === 0) return ['No notes played.'];
  const lines: string[] = [];
  const right = Math.round(s.firstTryRate * s.notes);
  lines.push(`${right} of ${s.notes} right first time (${percent(s.firstTryRate)}).`);
  if (s.typicalReaction !== null) {
    const fastest = s.fastest ? ` Quickest: ${noteLabel(s.fastest.note)} in ${seconds(s.fastest.reaction)}.` : '';
    lines.push(`Typical answer ${seconds(s.typicalReaction)}.${fastest}`);
  }
  if (s.missedNotes.length) lines.push(`Needs work: ${s.missedNotes.map(noteLabel).join(', ')}.`);
  const slowOnly = s.slowNotes.filter((n) => !s.missedNotes.some((m) => m.key === n.key));
  if (slowOnly.length) lines.push(`Right, but slow: ${slowOnly.map(noteLabel).join(', ')}.`);
  const mixUps = s.confusions.slice(0, 3).map((c) => `${c.played} for ${noteLabel(c.expected)}${c.count > 1 ? ` (${times(c.count)})` : ''}`);
  if (mixUps.length) lines.push(`Mix-ups: played ${mixUps.join('; ')}.`);
  const pattern = mistakePattern(s.wrongDistances);
  if (pattern) lines.push(pattern);
  if (s.timeouts) lines.push(`Out of time ${times(s.timeouts)}.`);
  if (s.fizzles) lines.push(`Slowed down for mashing keys ${times(s.fizzles)}: read first, then play.`);
  if (s.longestStreak >= 5) lines.push(`Best run: ${s.longestStreak} clean in a row.`);
  return lines;
}

/** What the spread of wrong-key distances suggests, if there is a clear pattern. */
export function mistakePattern(distances: Record<number, number>): string | null {
  const total = Object.values(distances).reduce((a, b) => a + b, 0);
  if (total < 3) return null;
  const share = (d: number) => (distances[d] ?? 0) / total;
  if (share(1) >= 0.6) return 'Most mistakes were the note next door: check line or space before you play.';
  if (share(2) >= 0.5) return 'Most mistakes were two notes out: count lines and spaces from a landmark.';
  if (share(7) >= 0.4) return 'Several mistakes were the right letter in the wrong octave: look for which stave and how high.';
  if (share(0) >= 0.4) return 'Several mistakes were a sharp or flat out: check for accidentals.';
  return null;
}

/** The lines under a freshly forged item: how it went, what made the grade, and what's next. */
export function forgedLines(
  item: { quality: string; edge: string | null; hot: boolean; darkQuench: boolean; metal: string; armour?: boolean },
  score: { notes: number; cracks: number; cooled: number; typicalReaction: number | null; accuracy: number },
  summary: DrillSummary,
  heat: { open: boolean; reason: string },
): string[] {
  const lines: string[] = [];
  const judged = score.notes - score.cooled;
  const right = judged - score.cracks;
  if (judged > 0) lines.push(`${right} of ${judged} notes struck true first time (${percent(score.accuracy)}).`);
  if (score.cracks) lines.push(item.armour ? `Dented ${times(score.cracks)}: a wrong key costs quality.` : `The steel cracked ${times(score.cracks)}: a wrong key costs quality.`);
  if (score.cooled)
    lines.push(
      item.armour
        ? `${score.cooled === 1 ? 'A ring' : `${score.cooled} rings`} missed the beat. That doesn't cost quality, but too many cost the edge.`
        : `The metal cooled ${times(score.cooled)}. It only needed reheating, so the quality is untouched.`,
    );
  if (score.typicalReaction !== null) lines.push(`Typical strike ${seconds(score.typicalReaction)}.`);
  if (item.hot && !item.edge) {
    if (score.accuracy < 0.85) lines.push('No edge this time: an edge needs at least 85% struck true.');
    else if (score.cooled > score.notes * 0.2) lines.push(item.armour ? 'No edge this time: too many rings missed the beat.' : 'No edge this time: too many notes cooled.');
    else lines.push('No edge this time: edges come with strikes quicker than 2 seconds.');
  }
  if (item.darkQuench) lines.push('Dark-quenched: forged without the landmark lines, for extra power.');
  for (const line of debrief(summary)) if (line.startsWith('Needs work') || line.startsWith('Mix-ups') || line.startsWith('Most mistakes') || line.startsWith('Several')) lines.push(line);
  if (!item.hot) lines.push(heat.open ? 'These notes are ready for hot forging.' : heat.reason);
  return lines;
}
