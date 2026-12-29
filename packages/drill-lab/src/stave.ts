import { Accidental, Formatter, GhostNote, Renderer, Stave, StaveConnector, StaveNote, Voice } from 'vexflow/bravura';
import { keyAlter, vexKeySpec, type DrillItem, type DrillNote } from '@pianomg/drill-engine';

/** How each note of the prompt is shown. */
export type NoteState = 'due' | 'later' | 'done' | 'answer';

export interface StaveFrame {
  item: DrillItem | null;
  /** Index of the note due now (earlier ones are done). */
  noteIndex: number;
  /** A wrong key to show beside the prompt, in red. */
  wrong?: DrillNote | null;
  /** Show the answer in green (after a miss or timeout). */
  reveal?: boolean;
  /** Light the landmark lines: treble G, bass F, and middle C. */
  landmarks: boolean;
  /** A potion of clarity: the Cs lit too (middle C, and C5 and C3 in their spaces). */
  clarity?: boolean;
  /** A landmark note to read from, shown in gold before the note asked (Key Dash hints). */
  hint?: DrillNote | null;
  /** A key signature (sharps positive, flats negative): drawn on both staves; notes show only the accidentals it doesn't give. */
  key?: number;
}

const COLOURS = { ink: '#16161d', later: '#8a8a99', done: '#1d7a46', wrong: '#d0312d', answer: '#1d7a46', landmark: 'rgba(240,180,0,0.45)', hint: '#c08a00' };

function vexKey(note: DrillNote): string {
  const acc = note.pitch.alter > 0 ? '#'.repeat(note.pitch.alter) : 'b'.repeat(-note.pitch.alter);
  return `${note.pitch.step.toLowerCase()}${acc}/${note.pitch.octave}`;
}

function staveNote(notes: DrillNote[], colour: string, key = 0): StaveNote {
  const clef = notes[0]!.clef;
  const sn = new StaveNote({ keys: notes.map(vexKey), duration: 'w', clef });
  notes.forEach((n, i) => {
    // Only what the key signature doesn't already say: F♯ in G major needs no sign; F♮ needs a natural.
    const fromKey = keyAlter(key, n.pitch.step);
    if (n.pitch.alter === fromKey) return;
    const sign = n.pitch.alter === 0 ? 'n' : n.pitch.alter > 0 ? '#'.repeat(n.pitch.alter) : 'b'.repeat(-n.pitch.alter);
    sn.addModifier(new Accidental(sign), i);
  });
  sn.setStyle({ fillStyle: colour, strokeStyle: colour });
  return sn;
}

/**
 * A grand stave showing one prompt: a note, a run of notes, or a chord, sized for a music
 * stand at arm's length. Redraws from scratch on every `render`, which is plenty quick for
 * a few notes.
 */
export class GrandStave {
  /** The most height the stave may take, in pixels, so everything else on the drill screen still fits. Null: a guess from the window. */
  maxHeight: number | null = null;

  constructor(private readonly host: HTMLElement) {}

  render(frame: StaveFrame): void {
    this.host.innerHTML = '';
    const width = Math.max(320, this.host.clientWidth || 600);
    // Big enough to read from the music stand, small enough to leave room for the keyboard.
    const short = (globalThis.innerHeight || 800) < 520;
    const roomHeight = Math.max(120, this.maxHeight ?? (globalThis.innerHeight || 800) - (short ? 190 : 330));
    const scale = Math.max(0.48, Math.min(2.2, width / 260, roomHeight / 250));
    const height = 250 * scale;
    const renderer = new Renderer(this.host as HTMLDivElement, Renderer.Backends.SVG);
    renderer.resize(width, height);
    const ctx = renderer.getContext();
    ctx.scale(scale, scale);
    const w = width / scale;
    const staveWidth = w - 20;
    const key = frame.key ?? 0;
    const treble = new Stave(10, 10, staveWidth).addClef('treble');
    const bass = new Stave(10, 120, staveWidth).addClef('bass');
    if (key) {
      treble.addKeySignature(vexKeySpec(key));
      bass.addKeySignature(vexKeySpec(key));
    }
    treble.setContext(ctx).draw();
    bass.setContext(ctx).draw();
    new StaveConnector(treble, bass).setType('brace').setContext(ctx).draw();
    new StaveConnector(treble, bass).setType('singleLeft').setContext(ctx).draw();
    new StaveConnector(treble, bass).setType('singleRight').setContext(ctx).draw();

    if (frame.landmarks) {
      ctx.save();
      ctx.setStrokeStyle(COLOURS.landmark);
      ctx.setLineWidth(4);
      for (const [stave, line] of [[treble, 3], [bass, 1]] as const) {
        const y = stave.getYForLine(line);
        ctx.beginPath();
        ctx.moveTo(stave.getNoteStartX() - 4, y);
        ctx.lineTo(stave.getX() + stave.getWidth() - 4, y);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (frame.clarity) {
      ctx.save();
      ctx.setStrokeStyle('rgba(240,180,0,0.3)');
      // C5 and C3 sit in spaces: a broad soft band. Middle C, a ledger line each side.
      const bands: Array<[number, number]> = [
        [(treble.getYForLine(1) + treble.getYForLine(2)) / 2, 7],
        [(bass.getYForLine(2) + bass.getYForLine(3)) / 2, 7],
        [treble.getYForLine(5), 4],
        [bass.getYForLine(-1), 4],
      ];
      for (const [y, w] of bands) {
        ctx.setLineWidth(w);
        ctx.beginPath();
        ctx.moveTo(treble.getNoteStartX() - 4, y);
        ctx.lineTo(treble.getX() + treble.getWidth() - 4, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    const item = frame.item;
    if (!item) return;
    const columns: Array<{ treble: StaveNote | GhostNote; bass: StaveNote | GhostNote }> = [];
    const colourFor = (state: NoteState) =>
      state === 'done' ? COLOURS.done : state === 'later' ? COLOURS.later : state === 'answer' ? COLOURS.answer : COLOURS.ink;
    const add = (notes: DrillNote[], state: NoteState) => {
      const clef = notes[0]!.clef;
      const sn = staveNote(notes, colourFor(state), key);
      columns.push({ treble: clef === 'treble' ? sn : new GhostNote('w'), bass: clef === 'bass' ? sn : new GhostNote('w') });
    };

    if (frame.hint) {
      const sn = staveNote([frame.hint], COLOURS.hint, key);
      columns.push({ treble: frame.hint.clef === 'treble' ? sn : new GhostNote('w'), bass: frame.hint.clef === 'bass' ? sn : new GhostNote('w') });
    }
    if (item.shape === 'chord') {
      add(item.notes, frame.reveal ? 'answer' : 'due');
    } else {
      item.notes.forEach((n, i) => {
        const state: NoteState = i < frame.noteIndex ? 'done' : i === frame.noteIndex ? (frame.reveal ? 'answer' : 'due') : 'later';
        add([n], state);
      });
    }
    if (frame.wrong) {
      // The key that was played, beside the note it should have been.
      const sn = staveNote([frame.wrong], COLOURS.wrong, key);
      const at = Math.min((item.shape === 'chord' ? 0 : frame.noteIndex) + (frame.hint ? 1 : 0), columns.length - 1);
      const column = { treble: new GhostNote('w') as StaveNote | GhostNote, bass: new GhostNote('w') as StaveNote | GhostNote };
      column[frame.wrong.clef] = sn;
      columns.splice(at + 1, 0, column);
    }

    const voices = (['treble', 'bass'] as const).map((clef) => {
      const v = new Voice({ numBeats: 4 * columns.length, beatValue: 4 });
      v.setMode(Voice.Mode.SOFT);
      v.addTickables(columns.map((c) => c[clef]));
      return v;
    });
    const noteSpace = treble.getX() + treble.getWidth() - treble.getNoteStartX() - 30;
    // Few notes sit in the middle of the stave rather than spread to its ends.
    const used = Math.min(noteSpace, 90 * columns.length);
    new Formatter().joinVoices([voices[0]!]).joinVoices([voices[1]!]).format(voices, used);
    const shift = (noteSpace - used) / 2;
    treble.setNoteStartX(treble.getNoteStartX() + shift);
    bass.setNoteStartX(bass.getNoteStartX() + shift);
    voices[0]!.draw(ctx, treble);
    voices[1]!.draw(ctx, bass);
  }
}
