/** A spelled note: letter, sharps or flats, and scientific octave (middle C is C4). */
export interface SpelledPitch {
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  /** -1 flat, 1 sharp, 0 natural. */
  alter: number;
  octave: number;
}

/** A clef as OpenSheetMusicDisplay reads it: G, F or C, on a line counted from the bottom (1 to 5). */
export interface ClefLike {
  /** 0 G (treble), 1 F (bass), 2 C. Anything else is drawn as treble. */
  type: number;
  line: number;
  /** Octaves up or down, as for a treble clef with an 8 underneath. */
  octaveOffset?: number;
}

const STEP_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 } as const;

/** Lines and spaces from C0, so that one step is one line or space. */
export function diatonic(p: Pick<SpelledPitch, 'step' | 'octave'>): number {
  return p.octave * 7 + STEP_INDEX[p.step];
}

/**
 * Where a note sits on a five-line staff, in staff spaces (1 = the gap between two lines),
 * measured down from the top line, and the ledger lines it needs (same units).
 */
export function placeOnStaff(pitch: SpelledPitch, clef: ClefLike): { y: number; ledgers: number[] } {
  // Each clef names the pitch on its line: G4 for treble, F3 for bass, C4 for alto and tenor.
  const anchor = clef.type === 1 ? diatonic({ step: 'F', octave: 3 }) : clef.type === 2 ? diatonic({ step: 'C', octave: 4 }) : diatonic({ step: 'G', octave: 4 });
  const defaultLine = clef.type === 1 ? 4 : clef.type === 2 ? 3 : 2;
  const line = clef.line >= 1 && clef.line <= 5 ? clef.line : defaultLine;
  const anchorY = 5 - line; // the top line is 0, the bottom line 4
  const steps = diatonic(pitch) - (anchor + 7 * (clef.octaveOffset ?? 0));
  const y = anchorY - steps / 2;
  const ledgers: number[] = [];
  for (let l = -1; l >= Math.ceil(y - 1e-9); l--) ledgers.push(l);
  for (let l = 5; l <= Math.floor(y + 1e-9); l++) ledgers.push(l);
  return { y, ledgers };
}
