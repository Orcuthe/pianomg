import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadScore, parseMusicXml } from '@pianomg/score-model';
import type { TrackWindow } from '@pianomg/practice-player';
import { describe, expect, it } from 'vitest';
import { Accompaniment, chordAt, chordName, findChords, makeGroove, type ScheduledBacking } from '../src/index.js';

const piece = (name: string) => loadScore(readFileSync(join(process.cwd(), '../practice-app/src/pieces', name), 'utf8'));

/** A one-part piano score from bars of notes such as "C4:4" (pitch:quarter beats) or "C3+E3+G3:4" for a chord. */
function score(time: string, fifths: number, bars: string[]): ReturnType<typeof parseMusicXml> {
  const [beats, beatType] = time.split('/');
  const divisions = 2;
  const note = (p: string, dur: number, chord: boolean) => {
    const m = /^([A-G])(#|b)?(\d)$/.exec(p)!;
    const alter = m[2] === '#' ? '<alter>1</alter>' : m[2] === 'b' ? '<alter>-1</alter>' : '';
    return `<note>${chord ? '<chord/>' : ''}<pitch><step>${m[1]}</step>${alter}<octave>${m[3]}</octave></pitch><duration>${dur * divisions}</duration></note>`;
  };
  const rest = (dur: number) => `<note><rest/><duration>${dur * divisions}</duration></note>`;
  const measures = bars.map((bar, i) => {
    const body = bar
      .split(' ')
      .filter(Boolean)
      .map((tok) => {
        const [pitches, d] = tok.split(':');
        const dur = Number(d);
        if (pitches === 'R') return rest(dur);
        return pitches!.split('+').map((p, j) => note(p, dur, j > 0)).join('');
      })
      .join('');
    const attrs = i === 0 ? `<attributes><divisions>${divisions}</divisions><key><fifths>${fifths}</fifths></key><time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time></attributes>` : '';
    return `<measure number="${i + 1}">${attrs}${body}</measure>`;
  });
  return parseMusicXml(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${measures.join('')}</part></score-partwise>`);
}

const names = (s: ReturnType<typeof score>) => findChords(s).map((c) => `${c.measureIndex + 1}:${c.name}${c.carried ? '*' : ''}`);

describe('findChords', () => {
  it('names plain triads and broken chords', () => {
    const s = score('4/4', 0, ['C3+E3+G3:4', 'A3:1 C4:1 E4:1 C4:1', 'G3+B3+D4:4', 'F3:2 A3:2']);
    expect(names(s)).toEqual(['1:C', '2:Am', '3:G', '4:F']);
  });

  it('prefers the chords of the key when a melody alone could mean several', () => {
    // G and B could be G major or E minor; in G major the tonic chord wins.
    expect(names(score('4/4', 1, ['G4:2 B4:2']))).toEqual(['1:G']);
  });

  it('splits a 4/4 bar in two when the harmony clearly changes half way', () => {
    const s = score('4/4', 0, ['C3+E3+G3:2 G3+B3+D4:2', 'C4:1 E4:1 D4:1 C4:1']);
    expect(names(s)).toEqual(['1:C', '1:G', '2:C']);
  });

  it('keeps one chord per bar in 3/4', () => {
    expect(names(score('3/4', 0, ['C3+E3+G3:2 G3+B3+D4:1']))).toEqual(['1:C']);
  });

  it('carries the chord over a rest bar, and fills a silent opening', () => {
    expect(names(score('4/4', 0, ['R:4', 'F3+A3+C4:4', 'R:4']))).toEqual(['1:F*', '2:F', '3:F*']);
  });

  it('spells with flats in flat keys', () => {
    expect(chordName(10, 'major', -2)).toBe('Bb');
    expect(chordName(10, 'major', 2)).toBe('A#');
    expect(chordName(6, 'minor', 2)).toBe('F#m');
    expect(names(score('4/4', -1, ['A#2+D3+F3:4']))).toEqual(['1:Bb']);
  });

  it('gives the built-in pieces a chord for every bar, mostly I, IV and V', () => {
    for (const name of ['twinkle.musicxml', 'ode-to-joy.musicxml', 'lightly-row.musicxml']) {
      const s = piece(name);
      const chords = findChords(s);
      for (const m of s.measures) expect(chordAt(chords, m.start), `${name} bar ${m.number}`).toBeDefined();
      const primary = chords.filter((c) => ['C', 'F', 'G'].includes(c.name)).length;
      expect(primary / chords.length, name).toBeGreaterThan(0.75);
      expect(chords[0]!.name, name).toBe('C');
      expect(chords.at(-1)!.name, name).toBe('C');
    }
  });

  it('finds the chord at a beat', () => {
    const chords = findChords(score('4/4', 0, ['C3+E3+G3:4', 'G3+B3+D4:4']));
    expect(chordAt(chords, 0)?.name).toBe('C');
    expect(chordAt(chords, 3.99)?.name).toBe('C');
    expect(chordAt(chords, 4)?.name).toBe('G');
    expect(chordAt(chords, 8)).toBeUndefined();
  });
});

describe('makeGroove', () => {
  const at = (events: ReturnType<typeof makeGroove>, sound: string) => events.filter((e) => e.sound === sound).map((e) => e.beat);

  it('plays a 4/4 groove: bass on 1 and 3, kick 1 and 3, snare 2 and 4, eighth-note hi-hat', () => {
    const s = score('4/4', 0, ['C3+E3+G3:4']);
    const g = makeGroove(s, findChords(s));
    expect(at(g, 'bass')).toEqual([0, 2]);
    expect(g.filter((e) => e.sound === 'bass').map((e) => e.midi[0])).toEqual([36, 43]); // C then up to G
    expect(at(g, 'kick')).toEqual([0, 2]);
    expect(at(g, 'snare')).toEqual([1, 3]);
    expect(at(g, 'hat')).toHaveLength(8);
    const chord = g.find((e) => e.sound === 'chord')!;
    expect(chord).toMatchObject({ beat: 0, duration: 4, midi: [55, 60, 64] });
  });

  it('plays a waltz in 3/4 and two-in-a-bar in 6/8', () => {
    const waltz = score('3/4', 0, ['C3+E3+G3:3']);
    const w = makeGroove(waltz, findChords(waltz));
    expect(at(w, 'kick')).toEqual([0]);
    expect(at(w, 'hat')).toEqual([0, 1, 2]);
    expect(at(w, 'bass')).toEqual([0, 2]);

    const lilt = score('6/8', 0, ['C3+E3+G3:3']);
    const l = makeGroove(lilt, findChords(lilt));
    expect(at(l, 'bass')).toEqual([0, 1.5]);
    expect(at(l, 'snare')).toEqual([1.5]);
    expect(at(l, 'hat')).toHaveLength(6);
  });

  it('gives a new chord half way through a bar its own root in the bass', () => {
    const s = score('4/4', 0, ['C3+E3+G3:2 F3+A3+C4:2']);
    const g = makeGroove(s, findChords(s));
    expect(g.filter((e) => e.sound === 'bass').map((e) => e.midi[0])).toEqual([36, 41]);
    expect(g.filter((e) => e.sound === 'chord').map((e) => [e.beat, e.duration])).toEqual([[0, 2], [2, 2]]);
  });

  it('leaves a pickup bar empty so the band comes in on bar 1', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
      <measure number="0" implicit="yes"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
        <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration></note></measure>
      <measure number="1"><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note></measure>
    </part></score-partwise>`;
    const s = parseMusicXml(xml);
    const g = makeGroove(s, findChords(s));
    expect(Math.min(...g.map((e) => e.beat))).toBe(1);
  });
});

describe('Accompaniment', () => {
  const s = score('4/4', 0, ['C3+E3+G3:4', 'G3+B3+D4:4']);
  function setup(parts?: Parameters<Accompaniment['setParts']>[0]) {
    const played: ScheduledBacking[] = [];
    let stops = 0;
    const backing = new Accompaniment(s, { instrument: { play: (x) => played.push(x), stopAll: () => stops++ }, parts });
    // Half a second per beat, starting at 10 s.
    const window = (from: number, to: number, jumped = false, end = 8): TrackWindow => ({ from, to, end, jumped, speed: 1, timeOfBeat: (b) => 10 + (b - 0) * 0.5 });
    return { backing, played, window, stops: () => stops };
  }

  it('plays everything due in each window, at the right time', () => {
    const { backing, played, window } = setup();
    backing.schedule(window(0, 1, true));
    expect(played.map((p) => p.sound).sort()).toEqual(['bass', 'chord', 'hat', 'hat', 'kick']);
    expect(played.find((p) => p.sound === 'chord')).toMatchObject({ time: 10, duration: 2 });
    played.length = 0;
    backing.schedule(window(1, 2));
    expect(played.map((p) => [p.sound, p.time])).toEqual([['snare', 10.5], ['hat', 10.5], ['hat', 10.75]]);
  });

  it('plays only the parts that are on', () => {
    const { backing, played, window } = setup({ drums: false, chords: false });
    backing.schedule(window(0, 8, true));
    expect(new Set(played.map((p) => p.part))).toEqual(new Set(['bass']));
    played.length = 0;
    backing.setParts({ bass: false });
    expect(backing.silent).toBe(true);
    backing.schedule(window(0, 8, true));
    expect(played).toEqual([]);
  });

  it('picks up the held chord and bass after a jump into the middle of a bar', () => {
    const { backing, played, window } = setup({ drums: false });
    backing.schedule(window(1, 1.5, true));
    expect(played.map((p) => [p.sound, p.time, Math.round(p.duration * 1000) / 1000])).toEqual([
      ['chord', 10.5, 1.5],
      ['bass', 10.5, 0.4],
    ]);
  });

  it('does not repeat held notes when the music simply carries on', () => {
    const { backing, played, window } = setup({ drums: false });
    backing.schedule(window(1, 1.5, false));
    expect(played).toEqual([]);
  });

  it('cuts sounds at the loop end', () => {
    const { backing, played, window } = setup({ drums: false, bass: false });
    backing.schedule(window(0, 1, true, 3));
    expect(played[0]).toMatchObject({ sound: 'chord', duration: 1.5 });
  });

  it('passes stop on to the instrument', () => {
    const { backing, stops } = setup();
    backing.stopAll();
    expect(stops()).toBe(1);
  });
});
