import { isStep, pitchFromSpelling } from './pitch.js';
import { buildScore, type RawMeasure, type RawNote } from './build.js';
import type { Articulation, DynamicMark, Part, Score, TempoMark, TimeSignature, ValidationIssue } from './types.js';
import { child, children, elements, num, parseXml, path, ScoreParseError, text, type XmlElement } from './xml.js';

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

  children(root, 'part').forEach((partEl, partIndex) => {
    const partId = partEl.getAttribute('id') ?? `P${partIndex + 1}`;
    const parsed = parsePart(partEl, partId, partIndex === 0);
    parts.push({ id: partId, name: partNames.get(partId) ?? '', staves: parsed.staves });
    rawNotes.push(...parsed.notes);
    tempos.push(...parsed.tempos);
    dynamics.push(...parsed.dynamics);
    measuresByPart.push(parsed.measures);
    if (parsed.hasRepeats && !issues.some((i) => i.code === 'unsupported-repeat')) {
      issues.push({
        severity: 'info',
        code: 'unsupported-repeat',
        message: 'This score has repeat signs. They are played through once; repeats are not expanded yet.',
      });
    }
  });

  return buildScore({
    title: title || undefined,
    composer: composer || undefined,
    source: 'musicxml',
    parts,
    measuresByPart,
    notes: rawNotes,
    tempos,
    dynamics,
    issues,
  });
}

interface ParsedPart {
  staves: number;
  notes: RawNote[];
  measures: RawMeasure[];
  tempos: Array<{ bpm: number; measureIndex: number; beatInMeasure: number }>;
  dynamics: Array<Omit<DynamicMark, 'start'> & { beatInMeasure: number }>;
  hasRepeats: boolean;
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

  children(partEl, 'measure').forEach((measureEl, measureIndex) => {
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
          for (const dt of children(el, 'direction-type')) {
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
          const t = Number(el.getAttribute('tempo'));
          if (collectTempo && t > 0) tempos.push({ bpm: t, measureIndex, beatInMeasure: beatOf(pos) });
          break;
        }
        case 'barline': {
          if (child(el, 'repeat') || child(el, 'ending')) hasRepeats = true;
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
          const pitchEl = child(el, 'pitch');
          if (!pitchEl) break;
          const step = text(pitchEl, 'step') ?? '';
          const octave = num(pitchEl, 'octave');
          if (!isStep(step) || octave === undefined) break;
          const alter = Math.round(num(pitchEl, 'alter') ?? 0);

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
          notes.push({
            partId,
            pitch: pitchFromSpelling(step, alter, octave),
            measureIndex,
            beatInMeasure: beatOf(start),
            duration: beatOf(duration),
            staff,
            voice,
            hand: staves >= 2 ? (staff === 1 ? 'right' : 'left') : clef === 'F' ? 'left' : 'right',
            fingering,
            articulations,
            slurs,
            grace,
            velocity,
            tieStart: ties.includes('start'),
            tieStop: ties.includes('stop'),
          });
          break;
        }
        default:
          break;
      }
    }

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
      handForStaff: (s: number) => (staves >= 2 ? (s === 1 ? 'right' : 'left') : clefs.get(s) === 'F' ? 'left' : 'right'),
    });
  });

  return { staves, notes, measures, tempos, dynamics, hasRepeats };
}
