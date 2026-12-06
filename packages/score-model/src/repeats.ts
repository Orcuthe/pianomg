/**
 * The order bars are played in: repeat signs, first- and second-time endings, D.C. and D.S. (al Fine or al Coda),
 * read the way a player reads them.
 */

/** What a written bar says about where to go, read from its bar lines and directions. */
export interface BarNav {
  /** A forward repeat sign at the start of this bar. */
  forward?: boolean;
  /** A backward repeat sign at the end of this bar: how many times the section is played in all (usually 2). */
  backward?: number;
  /** The ending bracket this bar is in, by the passes it is for ("1." is [1], "1, 2." is [1, 2]). */
  ending?: number[];
  /** True on the first bar of an ending bracket. */
  endingStart?: boolean;
  /** True for the bars of the last bracket in a run of endings: the one taken after a D.C. or D.S. */
  endingLast?: boolean;
  /** A segno sign in this bar, by name ("segno" when unnamed). */
  segno?: string;
  /** A coda sign in this bar, by name ("coda" when unnamed): where "To Coda" goes. */
  coda?: string;
  /** "To Coda" at the end of this bar, taken after a D.C. or D.S. */
  toCoda?: string;
  /** "D.C." at the end of this bar: back to the start. */
  daCapo?: boolean;
  /** "D.S." at the end of this bar: back to the segno of this name. */
  dalSegno?: string;
  /** "Fine" at the end of this bar: where the piece ends after a D.C. or D.S. */
  fine?: boolean;
}

/**
 * The written bars (0-based) in the order they are played. Repeats are played the number of times marked; after a
 * D.C. or D.S. the music is played through without repeats, taking the last ending, to the Fine, or to "To Coda" and
 * on from the coda. A piece with no repeats plays each bar once, in order.
 */
export function playOrder(nav: readonly BarNav[]): number[] {
  const n = nav.length;
  const out: number[] = [];
  let i = 0;
  let start = 0;
  let pass = 1;
  let jumped = false;
  let afterEnding = false;
  const played = new Map<number, number>();
  const limit = n * 16 + 64;
  while (i < n && out.length < limit) {
    const bar = nav[i]!;
    if (bar.ending) {
      const wanted = jumped ? !!bar.endingLast : bar.ending.includes(pass);
      if (!wanted) {
        // Skip the whole bracket.
        let j = i;
        while (j + 1 < n && nav[j + 1]!.ending && !nav[j + 1]!.endingStart) j++;
        i = j + 1;
        continue;
      }
    } else if (afterEnding) {
      // Out of the endings: the next repeat goes back to here.
      pass = 1;
      start = i;
    }
    if (bar.forward && i !== start) {
      start = i;
      pass = 1;
    }
    out.push(i);
    afterEnding = !!bar.ending;
    if (jumped && bar.fine) break;
    if (jumped && bar.toCoda !== undefined) {
      const coda = findSign(nav, 'coda', bar.toCoda, i + 1);
      if (coda > i) {
        i = coda;
        afterEnding = false;
        continue;
      }
    }
    if (bar.backward && !jumped) {
      const times = Math.max(2, bar.backward);
      const count = played.get(i) ?? 1;
      if (count < times) {
        played.set(i, count + 1);
        pass = count + 1;
        i = start;
        afterEnding = false;
        continue;
      }
      played.delete(i);
      if (!bar.ending) {
        pass = 1;
        start = i + 1;
      }
    }
    if (!jumped && (bar.daCapo || bar.dalSegno !== undefined)) {
      jumped = true;
      const to = bar.daCapo ? 0 : findSign(nav, 'segno', bar.dalSegno!, 0);
      i = Math.max(0, to);
      start = i;
      pass = 1;
      afterEnding = false;
      continue;
    }
    i++;
  }
  return out.length ? out : nav.map((_, index) => index);
}

/** The bar at or after `from` with a segno or coda of this name, or the first such sign there, or else anywhere. */
function findSign(nav: readonly BarNav[], kind: 'segno' | 'coda', name: string, from: number): number {
  const named = nav.findIndex((b, i) => i >= from && b[kind] === name);
  if (named >= 0) return named;
  const after = nav.findIndex((b, i) => i >= from && b[kind] !== undefined);
  if (after >= 0) return after;
  return nav.findIndex((b) => b[kind] !== undefined);
}

/** Ending numbers as written ("1.", "1, 2", "2"). */
export function endingNumbers(text: string): number[] {
  return (text.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0);
}

/** Words that tell the player where to go, for scores that write them as text without the hidden playback marks. */
export function jumpWords(words: string): Pick<BarNav, 'daCapo' | 'dalSegno' | 'fine' | 'toCoda'> {
  const w = words.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^(d\.\s?c\.|da capo)/.test(w)) return { daCapo: true };
  if (/^(d\.\s?s\.|dal segno)/.test(w)) return { dalSegno: 'segno' };
  if (/^(to coda|al coda)\b/.test(w)) return { toCoda: 'coda' };
  if (/^fine\.?$/.test(w)) return { fine: true };
  return {};
}
