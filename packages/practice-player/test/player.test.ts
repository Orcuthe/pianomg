import { parseMusicXml } from '@pianomg/score-model';
import { beforeEach, describe, expect, it } from 'vitest';
import { PracticePlayer, type Instrument, type Metronome, type PlayerState, type ScheduledNote, type Ticker, type TrackWindow } from '../src/index.js';

// Two bars of 4/4 at 120 bpm, so one beat lasts 0.5 s.
// Right hand: C5 D5 E5 F5 | G5 (whole). Left hand: C3 (whole) | E3 (whole).
const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1">
  <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
  <direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff></note>
  <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff></note>
  <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff></note>
  <note><pitch><step>F</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff></note>
  <backup><duration>4</duration></backup>
  <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note>
</measure>
<measure number="2">
  <note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><staff>1</staff></note>
  <backup><duration>4</duration></backup>
  <note><pitch><step>E</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note>
</measure>
</part></score-partwise>`;
const score = parseMusicXml(xml);

class FakeClock {
  currentTime = 0;
}

class ManualTicker implements Ticker {
  callback: (() => void) | undefined;
  start(callback: () => void) {
    this.callback = callback;
  }
  stop() {
    this.callback = undefined;
  }
}

class RecordingInstrument implements Instrument {
  notes: ScheduledNote[] = [];
  stops = 0;
  playNote(note: ScheduledNote) {
    this.notes.push(note);
  }
  stopAll() {
    this.stops++;
  }
  /** Note names in order with their start times, rounded to milliseconds. */
  timeline() {
    const names: Record<number, string> = { 72: 'C5', 74: 'D5', 76: 'E5', 77: 'F5', 79: 'G5', 48: 'C3', 52: 'E3' };
    return this.notes.map((n) => [names[n.midi] ?? n.midi, Math.round(n.time * 1000) / 1000]);
  }
}

class RecordingMetronome implements Metronome {
  clicks: Array<[number, boolean]> = [];
  taps: number[] = [];
  click(time: number, accent: boolean) {
    this.clicks.push([Math.round(time * 1000) / 1000, accent]);
  }
  tap(time: number) {
    this.taps.push(Math.round(time * 1000) / 1000);
  }
}

let clock: FakeClock;
let ticker: ManualTicker;
let piano: RecordingInstrument;
let metronome: RecordingMetronome;
let player: PracticePlayer;

/** Move the clock forward to `time`, running the scheduler every 25 ms as a real timer would. */
function advanceTo(time: number) {
  while (clock.currentTime < time - 1e-9) {
    clock.currentTime = Math.min(time, clock.currentTime + 0.025);
    ticker.callback?.();
  }
}

beforeEach(() => {
  clock = new FakeClock();
  ticker = new ManualTicker();
  piano = new RecordingInstrument();
  metronome = new RecordingMetronome();
  player = new PracticePlayer(score, { clock, instrument: piano, metronome, ticker, lookahead: 0.15, startDelay: 0.05 });
});

describe('taps', () => {
  it('sounds an unpitched note as a tap, not a piano note', () => {
    const tapped = { ...score, notes: score.notes.map((n) => (n.pitch.name === 'D5' ? { ...n, tap: true } : n)) };
    const p = new PracticePlayer(tapped, { clock, instrument: piano, metronome, ticker, lookahead: 0.15, startDelay: 0.05 });
    p.play();
    advanceTo(1.2);
    expect(piano.timeline().map(([name]) => name)).not.toContain('D5');
    expect(metronome.taps).toEqual([0.55]);
  });
});

describe('playback timing', () => {
  it('plays every note at the written tempo', () => {
    player.play();
    expect(player.state).toBe('playing');
    advanceTo(4.5);
    expect(piano.timeline()).toEqual([
      ['C3', 0.05],
      ['C5', 0.05],
      ['D5', 0.55],
      ['E5', 1.05],
      ['F5', 1.55],
      ['E3', 2.05],
      ['G5', 2.05],
    ]);
    expect(piano.notes.find((n) => n.midi === 48)!.duration).toBeCloseTo(2);
  });

  it('only schedules a short way ahead, so changes take effect quickly', () => {
    player.play();
    expect(piano.timeline()).toEqual([
      ['C3', 0.05],
      ['C5', 0.05],
    ]);
    advanceTo(0.5);
    expect(piano.notes).toHaveLength(3); // D5 at 0.55 is now inside the lookahead
  });

  it('slows down by spacing notes out, without changing them', () => {
    player.setSpeed(0.5);
    player.play();
    advanceTo(9);
    expect(piano.timeline().map(([, t]) => t)).toEqual([0.05, 0.05, 1.05, 2.05, 3.05, 4.05, 4.05]);
    expect(piano.notes.find((n) => n.midi === 72)!.duration).toBeCloseTo(1);
  });

  it('changes speed mid-piece without jumping', () => {
    player.play();
    advanceTo(1.05); // beat 2
    expect(player.position).toBeCloseTo(2);
    player.setSpeed(0.5);
    expect(player.position).toBeCloseTo(2);
    advanceTo(3.05); // 2 s later at half speed = 2 more beats
    expect(player.position).toBeCloseTo(4);
  });

  it('reports the target and current tempo', () => {
    player.setTargetBpm(60);
    expect(player.speed).toBe(0.5);
    expect(player.tempo).toEqual({ targetBpm: 120, currentBpm: 60, percent: 50 });
  });

  it('clamps speed to a sensible range', () => {
    player.setSpeed(0);
    expect(player.speed).toBe(0.1);
    player.setSpeed(5);
    expect(player.speed).toBe(2);
  });
});

describe('hands', () => {
  it('mutes one hand', () => {
    player.setHandMuted('left', true);
    expect(player.isHandMuted('left')).toBe(true);
    player.play();
    advanceTo(4.5);
    expect(piano.notes.every((n) => n.hand === 'right')).toBe(true);
    expect(piano.notes).toHaveLength(5);
  });
});

describe('transport', () => {
  it('pauses and resumes from the same place', () => {
    player.play();
    advanceTo(1.05);
    player.pause();
    expect(player.state).toBe('paused');
    expect(player.position).toBeCloseTo(2);
    expect(piano.stops).toBe(1);
    const before = piano.notes.length;
    advanceTo(10); // time passes while paused
    expect(piano.notes).toHaveLength(before);
    player.play();
    expect(player.position).toBeCloseTo(2);
    advanceTo(10.1);
    expect(piano.notes.at(-1)).toMatchObject({ midi: 76, time: 10.05 }); // E5 on beat 2
  });

  it('seeks while playing', () => {
    player.play();
    advanceTo(0.3);
    player.seekToBar(1);
    expect(piano.stops).toBe(1);
    advanceTo(0.4);
    expect(piano.timeline().slice(-2)).toEqual([
      ['E3', 0.35],
      ['G5', 0.35],
    ]);
  });

  it('ends at the end and starts again from the top', () => {
    const states: PlayerState[] = [];
    player.on('statechange', (s) => states.push(s));
    player.play();
    advanceTo(4.2);
    expect(player.state).toBe('ended');
    expect(player.position).toBe(8);
    expect(states).toEqual(['playing', 'ended']);
    player.play();
    expect(player.position).toBe(0);
  });

  it('stop returns to the start', () => {
    player.play();
    advanceTo(1);
    player.stop();
    expect(player.state).toBe('stopped');
    expect(player.position).toBe(0);
  });
});

describe('A–B loop', () => {
  it('repeats the chosen bars', () => {
    const loops: unknown[] = [];
    player.on('loop', (l) => loops.push(l));
    player.setLoopBars(0, 0);
    expect(player.loop).toEqual({ start: 0, end: 4 });
    player.play();
    advanceTo(4.2);
    expect(loops).toHaveLength(2);
    expect(piano.timeline().filter(([n]) => n === 'C5').map(([, t]) => t)).toEqual([0.05, 2.05, 4.05]);
    expect(piano.notes.some((n) => n.midi === 79)).toBe(false); // bar 2 never plays
    expect(player.state).toBe('playing');
  });

  it('keeps reporting the end of the pass until the loop really comes round', () => {
    player.setLoopBars(0, 0);
    player.play();
    advanceTo(1.95); // the next pass is scheduled, but the last beat is still playing
    expect(player.position).toBeCloseTo(3.8, 5);
    advanceTo(2.1);
    expect(player.position).toBeCloseTo(0.1, 5);
  });

  it('counts in a bar before each time round, with a countdown', () => {
    player.setLoopBars(0, 0);
    player.setLoopCountIn(1);
    player.play();
    advanceTo(1.9); // end of the first pass (2.05), clicks from 2.05 to 4.05, then the second pass
    expect(player.position).toBeCloseTo(3.7, 5);
    advanceTo(2.6);
    expect(player.state).toBe('counting-in');
    expect(player.countIn?.left).toBe(3);
    expect(player.position).toBeCloseTo(-2.9, 5); // counting down towards the loop's start
    advanceTo(4.2);
    expect(player.state).toBe('playing');
    expect(player.position).toBeCloseTo(0.3, 5);
    expect(piano.timeline().filter(([n]) => n === 'C5').map(([, t]) => t)).toEqual([0.05, 4.05]);
    expect(metronome.clicks.map(([t]) => t)).toEqual([2.05, 2.55, 3.05, 3.55]);
  });

  it('can end at the loop end instead of going round, and Play starts the loop again', () => {
    player.setLoopBars(0, 0);
    player.setLoopCountIn(1);
    player.play();
    advanceTo(1.0);
    player.setStopAtLoopEnd(true);
    advanceTo(2.2);
    expect(player.state).toBe('ended');
    expect(metronome.clicks).toEqual([]);
    expect(piano.timeline().filter(([n]) => n === 'C5').map(([, t]) => t)).toEqual([0.05]);
    player.setStopAtLoopEnd(false);
    player.play();
    expect(player.position).toBeCloseTo(0, 5);
  });

  it('hands the first notes over before telling listeners it has started', () => {
    let notesWhenTold = -1;
    player.on('statechange', (state) => {
      if (state === 'playing') notesWhenTold = piano.notes.length;
    });
    player.play();
    expect(notesWhenTold).toBeGreaterThan(0);
  });

  it('moves into the loop when set outside the current position', () => {
    player.seek(1);
    player.setLoopBars(1, 1);
    expect(player.position).toBe(4);
  });

  it('cuts notes that would ring past the loop end', () => {
    player.setLoop(0, 1);
    player.play();
    advanceTo(0.2);
    expect(piano.notes.find((n) => n.midi === 48)!.duration).toBeCloseTo(0.5);
  });
});

describe('metronome and count-in', () => {
  it('clicks every beat with an accent on the first', () => {
    player.setMetronome(true);
    player.play();
    advanceTo(2.0);
    expect(metronome.clicks).toEqual([
      [0.05, true],
      [0.55, false],
      [1.05, false],
      [1.55, false],
      [2.05, true],
    ]);
  });

  it('counts in one bar before the music starts', () => {
    player.setCountIn(1);
    player.play();
    expect(player.state).toBe('counting-in');
    expect(metronome.clicks).toEqual([
      [0.05, true],
      [0.55, false],
      [1.05, false],
      [1.55, false],
    ]);
    expect(piano.notes).toHaveLength(0);
    advanceTo(2.1);
    expect(player.state).toBe('playing');
    expect(piano.timeline().slice(0, 2)).toEqual([
      ['C3', 2.05],
      ['C5', 2.05],
    ]);
  });

  it('says how far the count-in has got, for a countdown', () => {
    player.setCountIn(2);
    player.play();
    expect(player.countIn).toMatchObject({ left: 8, beat: 1, perBar: 4, bar: 1, bars: 2 });
    const first = player.countIn!.beatsLeft;
    expect(first).toBeGreaterThan(7.9);
    advanceTo(0.6);
    expect(player.countIn).toMatchObject({ left: 7, beat: 2, perBar: 4, bar: 1, bars: 2 });
    advanceTo(2.1);
    expect(player.countIn).toMatchObject({ left: 4, beat: 1, perBar: 4, bar: 2, bars: 2 });
    // Beats until the music starts count down smoothly: 2.1 s at 120 a minute is 4.2 beats.
    expect(player.countIn!.beatsLeft).toBeCloseTo(first - 4.2, 5);
    advanceTo(4.1);
    expect(player.countIn).toBeNull();
  });

  it('counts in at the practice speed', () => {
    player.setCountIn(1);
    player.setSpeed(0.5);
    player.play();
    expect(metronome.clicks.map(([t]) => t)).toEqual([0.05, 1.05, 2.05, 3.05]);
  });
});

describe('events', () => {
  it('announces each note as it is scheduled', () => {
    const ids: string[] = [];
    player.on('note', (n) => ids.push(n.id));
    player.play();
    advanceTo(4.5);
    expect(ids).toEqual(score.notes.map((n) => n.id));
  });

  it('announces setting changes once each, so separate controls stay in step', () => {
    const seen: unknown[] = [];
    player.on('change', (s) => seen.push(s));
    player.setSpeed(0.5);
    player.setSpeed(0.5); // no change, no event
    player.setHandMuted('left', true);
    player.setLoopBars(0, 0);
    player.setMetronome(true);
    player.setCountIn(1);
    player.clearLoop();
    expect(seen).toHaveLength(6);
    expect(seen.at(-1)).toEqual({ speed: 0.5, mutedHands: ['left'], loop: null, metronome: true, countInBars: 1 });
    expect(player.settings).toEqual(seen.at(-1));
  });

  it('stops calling listeners after unsubscribing', () => {
    const seen: string[] = [];
    const off = player.on('statechange', (s) => seen.push(s));
    player.play();
    off();
    player.pause();
    expect(seen).toEqual(['playing']);
  });
});

describe('tracks', () => {
  function recordingTrack() {
    const windows: Array<{ from: number; to: number; end: number; jumped: boolean; at: number }> = [];
    let stops = 0;
    return {
      windows,
      get stops() {
        return stops;
      },
      schedule(w: TrackWindow) {
        windows.push({ from: w.from, to: w.to, end: w.end, jumped: w.jumped, at: Math.round(w.timeOfBeat(w.from) * 1000) / 1000 });
      },
      stopAll() {
        stops++;
      },
    };
  }

  it('hands a track every stretch of the piece, joined end to end, in time with the music', () => {
    const track = recordingTrack();
    player.addTrack(track);
    player.play();
    advanceTo(5);
    const w = track.windows;
    expect(w[0]).toMatchObject({ from: 0, jumped: true, at: 0.05 });
    for (let i = 1; i < w.length; i++) {
      expect(w[i]!.from).toBeCloseTo(w[i - 1]!.to);
      expect(w[i]!.jumped).toBe(false);
    }
    expect(w.at(-1)!.to).toBeCloseTo(8);
  });

  it('says when playback jumped back for a loop, and silences the track on pause', () => {
    const track = recordingTrack();
    player.addTrack(track);
    player.setLoopBars(1, 1);
    player.play();
    advanceTo(4.2);
    const jumps = track.windows.filter((w) => w.jumped);
    expect(jumps.length).toBeGreaterThanOrEqual(2);
    expect(jumps.every((w) => w.from === 4 && w.end === 8)).toBe(true);
    player.pause();
    expect(track.stops).toBeGreaterThan(0);
  });

  it('stops scheduling a removed track', () => {
    const track = recordingTrack();
    const remove = player.addTrack(track);
    player.play();
    remove();
    const count = track.windows.length;
    advanceTo(2);
    expect(track.windows.length).toBe(count);
    expect(track.stops).toBe(1);
  });
});

describe('holding for the learner (Wait mode)', () => {
  it('plays up to the hold beat and waits there, still playing', () => {
    player.holdAt(1); // D5, beat 1
    player.play();
    advanceTo(3);
    // C3 and C5 sound; D5 (on the hold beat) waits.
    expect(piano.timeline()).toEqual([
      ['C3', 0.05],
      ['C5', 0.05],
    ]);
    expect(player.isPlaying).toBe(true);
    expect(player.waiting).toBe(true);
    expect(player.position).toBeCloseTo(1);
    expect(piano.stops).toBe(0); // the left hand's C3 keeps ringing
  });

  it('with a buffer, runs on past the hold, slowing, before it stops', () => {
    player.holdAt(1, 0.5);
    player.play();
    // Due at 0.55 s. Half a second later, at full speed it would be at beat 2: it has slowed, short of the stop.
    advanceTo(1.05);
    expect(player.position).toBeGreaterThan(1.1);
    expect(player.position).toBeLessThan(1.5);
    expect(player.waiting).toBe(false);
    advanceTo(4);
    expect(player.waiting).toBe(true);
    expect(player.position).toBeCloseTo(1.5);
  });

  it('with a buffer, keeps slowing when the same hold is set again and again (as Play Along does every frame)', () => {
    player.holdAt(1, 0.5);
    player.play();
    for (let t = 0.6; t <= 4; t += 0.02) {
      advanceTo(t);
      player.holdAt(1, 0.5);
    }
    expect(player.waiting).toBe(true);
    expect(player.position).toBeCloseTo(1.5);
  });

  it('with a buffer, a note played a little late keeps the music going, at full speed again', () => {
    player.holdAt(1, 0.5);
    player.play();
    advanceTo(0.75);
    const at = player.position;
    player.holdAt(3, 0.5);
    advanceTo(1.25);
    // A full beat a second at 120 a minute: half a second on is about a beat on.
    expect(player.position - at).toBeGreaterThan(0.9);
    expect(player.waiting).toBe(false);
  });

  it('carries on from the hold when it is moved on', () => {
    player.holdAt(1);
    player.play();
    advanceTo(3);
    player.holdAt(2);
    expect(player.waiting).toBe(false);
    advanceTo(6);
    expect(piano.timeline()).toEqual([
      ['C3', 0.05],
      ['C5', 0.05],
      ['D5', 3.05],
    ]);
    expect(player.position).toBeCloseTo(2);
    player.holdAt(null);
    advanceTo(9.5);
    expect(piano.timeline().slice(3)).toEqual([
      ['E5', 6.05],
      ['F5', 6.55],
      ['E3', 7.05],
      ['G5', 7.05],
    ]);
    expect(player.state).toBe('ended');
  });

  it('moving the hold on early just keeps the music going', () => {
    player.holdAt(1);
    player.play();
    advanceTo(0.2);
    player.holdAt(3);
    advanceTo(3);
    expect(piano.timeline().map(([n]) => n)).toEqual(['C3', 'C5', 'D5', 'E5']);
    expect(piano.timeline()[2]).toEqual(['D5', 0.55]);
    expect(player.waiting).toBe(true);
  });

  it('a hold set as the loop comes round waits at the loop start', () => {
    player.setLoopBars(0, 0);
    player.on('loop', () => player.holdAt(0));
    player.play();
    advanceTo(4);
    expect(player.waiting).toBe(true);
    expect(player.position).toBeCloseTo(0);
    expect(piano.timeline().map(([n]) => n)).toEqual(['C3', 'C5', 'D5', 'E5', 'F5']);
  });
});

describe('as heard (the sound delay)', () => {
  it('holds the place back by the sound delay while playing, not when stopped', () => {
    player.soundDelay = () => 0.2;
    player.seek(1);
    expect(player.heardPosition).toBe(1);
    player.play();
    advanceTo(1.05);
    // A beat every half second: 0.2 s is 0.4 of a beat.
    expect(player.position).toBeCloseTo(3);
    expect(player.heardPosition).toBeCloseTo(2.6);
  });

  it('counts the loop going round when the end of the round is heard, and only then', () => {
    player.soundDelay = () => 0.2;
    player.setLoop(0, 2);
    player.play();
    // Round one ends at 1.05 s on the clock, heard at 1.25 s.
    advanceTo(1.2);
    expect(player.heardRound).toBe(0);
    advanceTo(1.3);
    expect(player.heardRound).toBe(1);
    advanceTo(2.3);
    expect(player.heardRound).toBe(2);
  });

  it("doesn't count a round planned ahead but never played (moved before it came)", () => {
    player.soundDelay = () => 0.3;
    player.setLoop(0, 2);
    player.play();
    advanceTo(0.95); // going round at 1.05 s is already planned (the player looks ahead)
    player.seek(0.5);
    advanceTo(1.6);
    expect(player.heardRound).toBe(0);
  });
});

/** An instrument that can take back planned notes, as the app's do. */
class CancellingInstrument extends RecordingInstrument {
  cancelled: number[] = [];
  cancelFrom(time: number) {
    const keep = this.notes.filter((n) => n.time < time - 1e-4);
    for (const n of this.notes) if (!keep.includes(n)) this.cancelled.push(n.midi);
    this.notes = keep;
  }
}

describe('planning ahead', () => {
  let keys: CancellingInstrument;
  let p: PracticePlayer;
  beforeEach(() => {
    keys = new CancellingInstrument();
    p = new PracticePlayer(score, { clock, instrument: keys, ticker, lookahead: 0.6, startDelay: 0.05 });
  });

  it('re-plans notes already handed over when the speed changes while playing', () => {
    p.play();
    advanceTo(0.5); // D5 (due 0.55) and E5 (due 1.05) are handed over at full speed
    expect(keys.timeline().map(([n]) => n)).toContain('E5');
    p.setSpeed(0.5);
    advanceTo(3);
    // From 0.5 s (beat 0.9) at half speed, a beat a second: D5 (beat 1) at 0.6, E5 at 1.6, F5 at 2.6.
    expect(keys.timeline()).toEqual([
      ['C3', 0.05],
      ['C5', 0.05],
      ['D5', 0.6],
      ['E5', 1.6],
      ['F5', 2.6],
    ]);
  });

  it('re-plans when a hand is muted or unmuted while playing', () => {
    p.play();
    advanceTo(1.0);
    p.setHandMuted('right', true);
    advanceTo(2.2);
    expect(keys.cancelled).toEqual([76, 77]); // E5 and F5, planned for 1.05 and 1.55, taken back before they sounded
    expect(keys.timeline().map(([n]) => n)).toEqual(['C3', 'C5', 'D5', 'E3']);
    p.setHandMuted('right', false);
    advanceTo(3);
    expect(keys.timeline().map(([n]) => n)).not.toContain('G5'); // already begun (2.05) before it was unmuted
  });

  it('carries on as planned with an instrument that cannot take notes back', () => {
    const plain = new RecordingInstrument();
    const q = new PracticePlayer(score, { clock, instrument: plain, ticker, lookahead: 0.6, startDelay: 0.05 });
    q.play();
    advanceTo(0.5);
    q.setSpeed(0.5);
    advanceTo(3);
    // E5 was handed over at full speed and plays then, once.
    const names = plain.timeline().map(([n]) => n);
    expect(names.filter((n) => n === 'E5')).toHaveLength(1);
  });
});

describe('late notes', () => {
  it('counts notes handed over after their time, and the worst', () => {
    player.play();
    advanceTo(0.3);
    expect(player.takeLateness()).toEqual({ notes: 0, worst: 0 });
    // The device stalls: no scheduler ticks for 0.9 s, so D5 (0.55) and E5 (1.05) go out late.
    clock.currentTime = 1.2;
    ticker.callback?.();
    expect(player.takeLateness()).toEqual({ notes: 2, worst: 0.65 });
    expect(player.takeLateness()).toEqual({ notes: 0, worst: 0 });
  });
});

describe('pauses', () => {
  it('leaves the click silent while a note is held under a pause', () => {
    // Bar 2 held: beats 4 to 8 at two-thirds speed.
    const held = { ...score, holds: [{ start: 4, end: 8 }], tempos: [{ start: 0, bpm: 120 }, { start: 4, bpm: 80 }, { start: 8, bpm: 120 }] };
    const p = new PracticePlayer(held, { clock, instrument: piano, metronome, ticker, lookahead: 0.15, startDelay: 0.05 });
    p.setMetronome(true);
    p.play();
    advanceTo(6);
    // Bar 1's four clicks, then only the held bar's first beat (at 2.05 s), and nothing until the end.
    expect(metronome.clicks.map(([t]) => t)).toEqual([0.05, 0.55, 1.05, 1.55, 2.05]);
  });
});
