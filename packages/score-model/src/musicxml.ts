import { isStep, pitchFromSpelling } from './pitch.js';
import { buildScore, type RawMeasure, type RawNote } from './build.js';
import { endingNumbers, jumpWords, playOrder, type BarNav } from './repeats.js';
import type { Articulation, DynamicMark, Hand, Part, Score, TempoMark, TimeSignature, ValidationIssue } from './types.js';
import { child, children, elements, num, parseXml, path, ScoreParseError, text, type XmlElement } from './xml.js';

/** Noteheads that mean a sound rather than a pitch, such as a finger click or a knock: tapped on any key. */
const TAP_HEADS = new Set(['x', 'circle-x', 'cross']);

const ARTICULATIONS = new Set<Articulation>([
  'staccato',
  'staccatissimo',
  'spiccato',
  'accent',
  'strong-accent',
  'tenuto',
  'detached-legato',
]);

/** Loudness for each printed dynamic, from 0 to 1. */
export const DYNAMIC_VELOCITY: Record<string, number> = {
  pppp: 0.15, ppp: 0.2, pp: 0.3, p: 0.4, mp: 0.5, mf: 0.6, f: 0.72, ff: 0.84, fff: 0.92, ffff: 1,
  sf: 0.8, sfz: 0.8, sffz: 0.9, fz: 0.8, rf: 0.72, rfz: 0.75, fp: 0.72, sfp: 0.8,
};

const DEFAULT_VELOCITY = 0.6;

const BEAT_UNIT_QUARTERS: Record<string, number> = {
  breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125,
};

/** Parse an uncompressed MusicXML document (score-partwise) into a Score. */
export function parseMusicXml(xml: string): Score {
  const root = parseXml(xml);
  if (root.nodeName === 'score-timewise') {
    throw new ScoreParseError('Timewise MusicXML is not supported yet. Re-export the score as partwise MusicXML.');
  }
  if (root.nodeName !== 'score-partwise') {
    throw new ScoreParseError(`This is not a MusicXML score (root element is <${root.nodeName}>).`);
  }

  const title = path(root, ['work', 'work-title'])?.textContent?.trim() || text(root, 'movement-title');
  const identification = child(root, 'identification');
  const composer = identification
    ? children(identification, 'creator')
        .find((c) => c.getAttribute('type') === 'composer')
        ?.textContent?.trim()
    : undefined;

  const partNames = new Map<string, string>();
  const partList = child(root, 'part-list');
  if (partList) {
    for (const sp of children(partList, 'score-part')) {
      partNames.set(sp.getAttribute('id') ?? '', text(sp, 'part-name') ?? '');
    }
  }

  const parts: Part[] = [];
  const rawNotes: RawNote[] = [];
  const tempos: Array<Omit<TempoMark, 'start'> & { measureIndex: number; beatInMeasure: number }> = [];
  const dynamics: Array<Omit<DynamicMark, 'start'> & { beatInMeasure: number }> = [];
  const issues: ValidationIssue[] = [];
  const measuresByPart: RawMeasure[][] = [];
  const words: NonNullable<Score['words']> = [];
  const hairpins: NonNullable<Score['hairpins']> = [];
  let order: number[] | undefined;

  children(root, 'part').forEach((partEl, partIndex) => {
    const partId = partEl.getAttribute('id') ?? `P${partIndex + 1}`;
    const parsed = parsePart(partEl, partId, partIndex === 0);
    parts.push({ id: partId, name: partNames.get(partId) ?? '', staves: parsed.staves });
    rawNotes.push(...parsed.notes);
    tempos.push(...parsed.tempos);
    dynamics.push(...parsed.dynamics);
    words.push(...parsed.words);
    hairpins.push(...parsed.hairpins);
    measuresByPart.push(parsed.measures);
    // The first part's repeats and jumps set the order the bars are played in.
    if (partIndex === 0 && parsed.hasRepeats) order = playOrder(parsed.nav);
  });

  const programNote = identification
    ? children(child(identification, 'miscellaneous') ?? identification, 'miscellaneous-field')
        .find((f) => f.getAttribute('name') === 'program-note')
        ?.textContent?.trim()
    : undefined;
  const score = buildScore({
    title: title || undefined,
    composer: composer || undefined,
    source: 'musicxml',
    parts,
    measuresByPart,
    notes: rawNotes,
    tempos,
    dynamics,
    issues,
    ...(order ? { order } : {}),
  });
  return { ...score, ...(words.length ? { words } : {}), ...(hairpins.length ? { hairpins } : {}), ...(programNote ? { programNote } : {}) };
}

interface ParsedPart {
  staves: number;
  notes: RawNote[];
  measures: RawMeasure[];
  tempos: Array<{ bpm: number; measureIndex: number; beatInMeasure: number }>;
  dynamics: Array<Omit<DynamicMark, 'start'> & { beatInMeasure: number }>;
  words: NonNullable<Score['words']>;
  hairpins: NonNullable<Score['hairpins']>;
  /** True when any bar has a repeat, an ending or a jump. */
  hasRepeats: boolean;
  /** Each bar's repeats, endings and jumps. */
  nav: BarNav[];
}

function parsePart(partEl: XmlElement, partId: string, collectTempo: boolean): ParsedPart {
  let divisions = 1;
  let keyFifths = 0;
  let time: TimeSignature = { beats: 4, beatType: 4 };
  let staves = 1;
  const clefs = new Map<number, string>();
  let velocity = DEFAULT_VELOCITY;
  let hasRepeats = false;

  const notes: RawNote[] = [];
  const measures: RawMeasure[] = [];
  const tempos: ParsedPart['tempos'] = [];
  const dynamics: ParsedPart['dynamics'] = [];
  const words: ParsedPart['words'] = [];
  const hairpins: ParsedPart['hairpins'] = [];
  const nav: BarNav[] = [];
  /** The ending bracket open at the end of the last bar, if any. */
  let openEnding: number[] | null = null;
  /** A hand written over a staff's notes ("LH", "R.H.", "m.s."), for when the hands cross: staff → hand. */
  const handMarks = new Map<number, Hand>();

  children(partEl, 'measure').forEach((measureEl, measureIndex) => {
    /** Staves with a note in this bar: a hand mark lasts until a bar where its staff has none. */
    const sounding = new Set<number>();
    let pos = 0;
    let maxPos = 0;
    let lastNoteStart = 0;
    const voiceTotals = new Map<string, { staff: number; voice: string; total: number }>();
    // A voice's length is where it ends in the bar, so gaps written as <forward> (MuseScore writes
    // these for hidden rests, often without a voice) count towards it.
    let lastVoice: string | undefined;
    // Voices are numbered across the part, so a voice that crosses to the other staff stays one voice
    // (it is filed under the staff it starts on). Notes with no voice number are grouped by staff.
    const voiceReaches = (staff: number, voice: string | undefined, end: number) => {
      const key = voice ?? `staff ${staff}`;
      const entry = voiceTotals.get(key) ?? { staff, voice: voice ?? '1', total: 0 };
      entry.total = Math.max(entry.total, end);
      voiceTotals.set(key, entry);
      lastVoice = key;
    };
    const beatOf = (divs: number) => divs / divisions;
    let mark: string | undefined;
    let sectionEnd = false;
    const bar: BarNav = openEnding ? { ending: openEnding } : {};
    let closeEnding = false;
    /** Playback marks on a <sound>: they say plainly where to go. */
    const readSound = (sound: XmlElement | undefined) => {
      if (!sound) return;
      if (sound.getAttribute('dacapo') === 'yes') bar.daCapo = true;
      const dalSegno = sound.getAttribute('dalsegno');
      if (dalSegno) bar.dalSegno = dalSegno;
      const toCoda = sound.getAttribute('tocoda');
      if (toCoda) bar.toCoda = toCoda;
      const fine = sound.getAttribute('fine');
      if (fine !== null && fine !== undefined && fine !== 'no') bar.fine = true;
      const segno = sound.getAttribute('segno');
      if (segno) bar.segno = segno;
      const coda = sound.getAttribute('coda');
      if (coda) bar.coda = coda;
    };

    for (const el of elements(measureEl)) {
      switch (el.nodeName) {
        case 'attributes': {
          divisions = num(el, 'divisions') ?? divisions;
          const key = child(el, 'key');
          if (key) keyFifths = num(key, 'fifths') ?? keyFifths;
          const timeEl = child(el, 'time');
          if (timeEl) {
            const beatsText = text(timeEl, 'beats');
            const beatType = num(timeEl, 'beat-type');
            if (beatsText && beatType) {
              const beats = beatsText.split('+').reduce((sum, b) => sum + Number(b), 0);
              if (Number.isFinite(beats) && beats > 0) time = { beats, beatType };
            }
          }
          staves = num(el, 'staves') ?? staves;
          for (const clef of children(el, 'clef')) {
            clefs.set(Number(clef.getAttribute('number') ?? '1'), text(clef, 'sign') ?? 'G');
          }
          break;
        }
        case 'backup':
          pos -= num(el, 'duration') ?? 0;
          if (pos < 0) pos = 0;
          break;
        case 'forward': {
          const d = num(el, 'duration') ?? 0;
          const voice = text(el, 'voice');
          pos += d;
          if (voice) voiceReaches(num(el, 'staff') ?? 1, voice, pos);
          else if (lastVoice) {
            const entry = voiceTotals.get(lastVoice)!;
            entry.total = Math.max(entry.total, pos);
          }
          maxPos = Math.max(maxPos, pos);
          break;
        }
        case 'direction': {
          const offset = num(el, 'offset') ?? 0;
          const at = beatOf(pos + offset);
          readSound(child(el, 'sound'));
          for (const dt of children(el, 'direction-type')) {
            if (child(dt, 'segno') && bar.segno === undefined) bar.segno = 'segno';
            if (child(dt, 'coda') && bar.coda === undefined) bar.coda = 'coda';
            for (const w of children(dt, 'words')) {
              const said = (w.textContent ?? '').trim();
              // A hand mark says which hand plays, not how: it isn't one of the piece's words.
              const hand = handWord(said);
              if (hand) handMarks.set(num(el, 'staff') ?? 1, hand);
              else if (said) words.push({ writtenMeasure: measureIndex, text: said });
            }
            const wedge = child(dt, 'wedge')?.getAttribute('type');
            if (wedge === 'crescendo' || wedge === 'diminuendo') hairpins.push({ writtenMeasure: measureIndex, type: wedge });
            for (const words of children(dt, 'words')) {
              // Written-out jumps, for scores without playback marks: the marks, where present, win.
              for (const [key, value] of Object.entries(jumpWords(words.textContent ?? ''))) {
                if ((bar as Record<string, unknown>)[key] === undefined) (bar as Record<string, unknown>)[key] = value;
              }
            }
            const rehearsal = text(dt, 'rehearsal')?.trim();
            if (rehearsal && !mark) mark = rehearsal;
            const dyn = child(dt, 'dynamics');
            if (dyn) {
              const mark = elements(dyn)[0]?.nodeName;
              if (mark && mark !== 'other-dynamics') {
                dynamics.push({ mark, measureIndex, beatInMeasure: at, partId });
                velocity = DYNAMIC_VELOCITY[mark] ?? velocity;
              }
            }
            const metronome = child(dt, 'metronome');
            const perMinute = metronome ? num(metronome, 'per-minute') : undefined;
            const unit = metronome ? text(metronome, 'beat-unit') : undefined;
            if (collectTempo && perMinute && unit && BEAT_UNIT_QUARTERS[unit]) {
              const dots = metronome ? children(metronome, 'beat-unit-dot').length : 0;
              const dotFactor = 2 - 1 / 2 ** dots;
              tempos.push({ bpm: perMinute * BEAT_UNIT_QUARTERS[unit]! * dotFactor, measureIndex, beatInMeasure: at });
            }
          }
          const sound = child(el, 'sound');
          const soundTempo = Number(sound?.getAttribute('tempo'));
          if (collectTempo && soundTempo > 0) tempos.push({ bpm: soundTempo, measureIndex, beatInMeasure: at });
          const soundDynamics = Number(sound?.getAttribute('dynamics'));
          if (soundDynamics > 0) velocity = Math.min(1, (soundDynamics / 100) * (90 / 127));
          break;
        }
        case 'sound': {
          readSound(el);
          const t = Number(el.getAttribute('tempo'));
          if (collectTempo && t > 0) tempos.push({ bpm: t, measureIndex, beatInMeasure: beatOf(pos) });
          break;
        }
        case 'barline': {
          if (child(el, 'repeat') || child(el, 'ending')) hasRepeats = true;
          const repeatEl = child(el, 'repeat');
          if (repeatEl?.getAttribute('direction') === 'forward') bar.forward = true;
          if (repeatEl?.getAttribute('direction') === 'backward') bar.backward = Number(repeatEl.getAttribute('times')) || 2;
          const ending = child(el, 'ending');
          if (ending) {
            const type = ending.getAttribute('type');
            if (type === 'start') {
              const numbers = endingNumbers(ending.getAttribute('number') ?? '1');
              bar.ending = numbers.length ? numbers : [1];
              bar.endingStart = true;
              openEnding = bar.ending;
            } else if (type === 'stop' || type === 'discontinue') closeEnding = true;
          }
          // A double bar line or a repeat sign marks the end of a section: on the right of this
          // bar, or on the left of this bar (which closes the bar before).
          const style = text(el, 'bar-style') ?? '';
          const repeat = child(el, 'repeat')?.getAttribute('direction');
          const closes = /^(light-light|light-heavy|heavy-light|heavy-heavy)$/.test(style) || repeat === 'backward' || repeat === 'forward';
          if (closes) {
            if ((el.getAttribute('location') ?? 'right') === 'left') {
              const before = measures[measureIndex - 1];
              if (before) before.sectionEnd = true;
            } else sectionEnd = true;
          }
          break;
        }
        case 'note': {
          const grace = !!child(el, 'grace');
          const chord = !!child(el, 'chord');
          const duration = grace ? 0 : num(el, 'duration') ?? 0;
          const staff = num(el, 'staff') ?? 1;
          const voice = text(el, 'voice') ?? '1';
          const start = chord ? lastNoteStart : pos;
          if (!chord && !grace) {
            lastNoteStart = pos;
            pos += duration;
            maxPos = Math.max(maxPos, pos);
            voiceReaches(staff, text(el, 'voice'), pos);
          }
          if (child(el, 'rest') || child(el, 'cue')) break;
          // A note with no pitch (percussion-style), or an x-shaped notehead (a click, a knock): a tap on any key,
          // drawn where it sits on the stave.
          const pitchEl = child(el, 'pitch');
          const unpitched = pitchEl ? undefined : child(el, 'unpitched');
          const at = pitchEl ?? unpitched;
          if (!at) break;
          const step = text(at, pitchEl ? 'step' : 'display-step') ?? '';
          const octave = num(at, pitchEl ? 'octave' : 'display-octave');
          if (!isStep(step) || octave === undefined) break;
          const alter = pitchEl ? Math.round(num(pitchEl, 'alter') ?? 0) : 0;
          const tap = !!unpitched || TAP_HEADS.has((text(el, 'notehead') ?? '').trim());

          const ties = children(el, 'tie').map((t) => t.getAttribute('type'));
          const articulations: Articulation[] = [];
          const fingering: number[] = [];
          const slurs: RawNote['slurs'] = [];
          for (const notations of children(el, 'notations')) {
            for (const art of children(notations, 'articulations')) {
              for (const a of elements(art)) {
                if (ARTICULATIONS.has(a.nodeName as Articulation)) articulations.push(a.nodeName as Articulation);
              }
            }
            if (child(notations, 'fermata')) articulations.push('fermata');
            for (const technical of children(notations, 'technical')) {
              for (const f of children(technical, 'fingering')) {
                for (const ch of (f.textContent ?? '').replace(/[^1-5]/g, '')) fingering.push(Number(ch));
              }
            }
            for (const slur of children(notations, 'slur')) {
              const type = slur.getAttribute('type');
              if (type === 'start' || type === 'stop' || type === 'continue') slurs.push(type);
            }
            for (const tied of children(notations, 'tied')) {
              const type = tied.getAttribute('type');
              if (type && !ties.includes(type)) ties.push(type);
            }
          }

          const clef = clefs.get(staff) ?? (staff === 1 ? 'G' : 'F');
          sounding.add(staff);
          notes.push({
            partId,
            pitch: pitchFromSpelling(step, alter, octave),
            measureIndex,
            beatInMeasure: beatOf(start),
            duration: beatOf(duration),
            staff,
            ...(clef === 'G' ? { clef: 'treble' as const } : clef === 'F' ? { clef: 'bass' as const } : {}),
            voice,
            hand: handMarks.get(staff) ?? (staves >= 2 ? (staff === 1 ? 'right' : 'left') : clef === 'F' ? 'left' : 'right'),
            fingering,
            articulations,
            slurs,
            grace,
            velocity,
            tieStart: ties.includes('start'),
            tieStop: ties.includes('stop'),
            ...(tap ? { tap: true } : {}),
          });
          break;
        }
        default:
          break;
      }
    }

    // A hand mark ends with the passage: at a bar where its staff plays nothing.
    for (const staff of [...handMarks.keys()]) if (!sounding.has(staff)) handMarks.delete(staff);
    if (closeEnding) openEnding = null;
    if (bar.daCapo || bar.dalSegno !== undefined || bar.toCoda !== undefined || bar.fine) hasRepeats = true;
    nav.push(bar);
    const nominal = (time.beats * 4) / time.beatType;
    measures.push({
      number: measureEl.getAttribute('number') ?? String(measureIndex + 1),
      implicit: measureEl.getAttribute('implicit') === 'yes',
      duration: maxPos > 0 ? beatOf(maxPos) : nominal,
      timeSignature: { ...time },
      keyFifths,
      voiceTotals: [...voiceTotals.values()].map((v) => ({ ...v, total: beatOf(v.total) })),
      ...(mark ? { mark } : {}),
      ...(sectionEnd ? { sectionEnd } : {}),
      ...(bar.ending ? { ending: true } : {}),
      handForStaff: (s: number) => (staves >= 2 ? (s === 1 ? 'right' : 'left') : clefs.get(s) === 'F' ? 'left' : 'right'),
    });
  });

  // The last bracket of a run of endings is the one taken after a D.C. or D.S.
  nav.forEach((b, i) => {
    if (!b.ending) return;
    let j = i;
    while (j + 1 < nav.length && nav[j + 1]!.ending && !nav[j + 1]!.endingStart) j++;
    if (!nav[j + 1]?.endingStart) b.endingLast = true;
  });
  return { staves, notes, measures, tempos, dynamics, words, hairpins, hasRepeats, nav };
}

/**
 * The hand a word written over the music names, for passages where the hands cross: "LH", "L.H.", "RH",
 * "R.H. over", and the Italian and French "m.s."/"m.g." (left) and "m.d." (right). Anything else: none.
 */
export function handWord(said: string): Hand | undefined {
  const m = /^\(?\s*(l|r|m\.?\s*s|m\.?\s*g|m\.?\s*d)\.?\s*(h\.?)?\s*\)?(\s+(over|under|sopra|sotto|dessus|dessous))?\s*$/i.exec(said.trim());
  if (!m) return undefined;
  const which = m[1]!.toLowerCase().replace(/[.\s]/g, '');
  // A bare "l" or "r" isn't a hand: "LH"/"RH" need their "H".
  if ((which === 'l' || which === 'r') && !m[2]) return undefined;
  if (which === 'l' || which === 'ms' || which === 'mg') return 'left';
  return 'right';
}

