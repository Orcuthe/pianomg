import { parseMusicXml } from '@pianomg/score-model';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_COLORS, PianoRoll, fitRange, isBlackKey, keyboardLayout, notesInWindow, soundingKeys, type DrawingContext } from '../src/index.js';

// Bar 1: right hand C5 D5 E5 F5 (fingers 1 2 3 4), left hand C3 whole. Bar 2: right G5, left E3.
const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1">
  <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff><notations><technical><fingering>1</fingering></technical></notations></note>
  <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff><notations><technical><fingering>2</fingering></technical></notations></note>
  <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><staff>1</staff><notations><technical><fingering>3</fingering></technical></notations></note>
  <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>1</duration><staff>1</staff><notations><technical><fingering>4</fingering></technical></notations></note>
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

/** A fake canvas context that records filled rectangles and text with the colour they used. */
function recorder() {
  const rects: Array<{ x: number; y: number; w: number; h: number; fill: string; alpha: number }> = [];
  const texts: Array<{ text: string; x: number; y: number }> = [];
  const state = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic' };
  let path: { x: number; y: number }[] = [];
  const context = {
    ...state,
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    strokeRect() {},
    stroke() {},
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fill: String(context.fillStyle), alpha: context.globalAlpha });
    },
    beginPath() {
      path = [];
    },
    moveTo(x: number, y: number) {
      path.push({ x, y });
    },
    lineTo(x: number, y: number) {
      path.push({ x, y });
    },
    arcTo(x1: number, y1: number) {
      path.push({ x: x1, y: y1 });
    },
    closePath() {},
    fill() {
      const xs = path.map((p) => p.x);
      const ys = path.map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      rects.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, fill: String(context.fillStyle), alpha: context.globalAlpha });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y });
    },
  };
  return { context: context as unknown as DrawingContext, rects, texts };
}

describe('keyboard layout', () => {
  it('knows black keys', () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([false, true, false, true, false, false, true]);
  });

  it('shares the width between white keys and puts black keys between them', () => {
    const keys = keyboardLayout(60, 72, 800); // C4 to C5: 8 white keys
    const whites = keys.filter((k) => !k.black);
    expect(whites).toHaveLength(8);
    expect(whites[0]!.width).toBe(100);
    expect(whites[7]!.x).toBe(700);
    const cSharp = keys.find((k) => k.midi === 61)!;
    expect(cSharp.black).toBe(true);
    expect(cSharp.x + cSharp.width / 2).toBeGreaterThan(80);
    expect(cSharp.x + cSharp.width / 2).toBeLessThan(100);
  });

  it('fits the range to the piece, to white keys, at least two octaves', () => {
    const [low, high] = fitRange(score);
    expect(low).toBeLessThanOrEqual(48 - 2);
    expect(high).toBeGreaterThanOrEqual(79 + 2);
    expect(isBlackKey(low) || isBlackKey(high)).toBe(false);
    const tiny = parseMusicXml(xml.replace(/<measure number="2">[\s\S]*<\/measure>\n<\/part>/, '</part>'));
    const [l2, h2] = fitRange({ ...tiny, notes: tiny.notes.slice(0, 1) });
    expect(h2 - l2 + 1).toBeGreaterThanOrEqual(25);
  });
});

describe('timing helpers', () => {
  it('finds notes in a window of beats', () => {
    expect(notesInWindow(score.notes, 2, 4).map((n) => n.pitch.name)).toEqual(['C3', 'E5', 'F#5']);
  });

  it('finds the keys sounding at a beat', () => {
    expect([...soundingKeys(score.notes, 1.5).keys()].sort()).toEqual([48, 74]);
    expect([...soundingKeys(score.notes, 4).keys()].sort()).toEqual([52, 79]);
    // A tap (an unpitched note) lights no key: any key will do.
    const tapped = score.notes.map((n) => (n.pitch.midi === 74 ? { ...n, tap: true } : n));
    expect([...soundingKeys(tapped, 1.5).keys()]).toEqual([48]);
  });

  it('lets a key come up between two presses of the same note', () => {
    const repeated = parseMusicXml(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration></note>
    </measure></part></score-partwise>`);
    expect(soundingKeys(repeated.notes, 0.5).has(60)).toBe(true);
    expect(soundingKeys(repeated.notes, 0.9).has(60)).toBe(false); // let go before the repeat
    expect(soundingKeys(repeated.notes, 1).has(60)).toBe(true);
    expect(soundingKeys(repeated.notes, 1.9).has(60)).toBe(true); // next note is a D: held to the end
    expect(soundingKeys(repeated.notes, 3.9).has(62)).toBe(true);
  });
});

describe('drawing', () => {
  it('lights the keys being played in their hand colour', () => {
    const { context, rects } = recorder();
    const roll = new PianoRoll({ context, width: 880, height: 400 }, score, { range: [48, 84] });
    roll.render(1.5); // C3 (left) and D5 (right) sounding
    const keys = roll.keys();
    const kbTop = 400 - 80; // a fifth of the height
    const lit = (midi: number, colour: string) => {
      const k = keys.find((key) => key.midi === midi)!;
      return rects.some((r) => r.fill === colour && r.y >= kbTop && Math.abs(r.x - (k.x + 1)) < 0.01);
    };
    expect(lit(74, DEFAULT_COLORS.rightHand)).toBe(true);
    expect(lit(48, DEFAULT_COLORS.leftHand)).toBe(true);
    expect(lit(76, DEFAULT_COLORS.rightHand)).toBe(false);
  });

  it('blinks a key off when it jumps straight to the next note on the same key, as in Wait mode', () => {
    const repeated = parseMusicXml(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>
    </measure></part></score-partwise>`);
    const { context, rects } = recorder();
    const roll = new PianoRoll({ context, width: 880, height: 400 }, repeated, { range: [48, 72], mode: 'keyboard' });
    const k = roll.keys().find((key) => key.midi === 60)!;
    const lit = () => rects.some((r) => r.fill === DEFAULT_COLORS.rightHand && Math.abs(r.x - (k.x + 1)) < 0.01);
    roll.render(0);
    expect(lit()).toBe(true);
    rects.length = 0;
    roll.render(1); // the next step, with no frame in between
    expect(lit()).toBe(false);
  });

  it('draws upcoming notes above the keyboard, nearer notes lower', () => {
    const { context, rects } = recorder();
    new PianoRoll({ context, width: 880, height: 400 }, score, { range: [48, 84], beatsVisible: 8 }).render(0);
    const notes = rects.filter((r) => r.fill === DEFAULT_COLORS.rightHand && r.y < 320);
    expect(notes.length).toBe(5);
    // 320 px for 8 beats = 40 px a beat. C5 sits just above the keyboard; G5 (beat 4) 160 px higher.
    const sorted = [...notes].sort((a, b) => b.y - a.y);
    expect(sorted[0]!.y + sorted[0]!.h).toBeCloseTo(320, 0);
    expect(sorted[4]!.y + sorted[4]!.h).toBeCloseTo(160, 0);
  });

  it('writes finger numbers on notes and labels the Cs', () => {
    const { context, texts } = recorder();
    new PianoRoll({ context, width: 1200, height: 600 }, score, { range: [48, 84] }).render(0);
    const words = texts.map((t) => t.text);
    expect(words).toEqual(expect.arrayContaining(['1', '2', '3', '4', 'C3', 'C4', 'C5', 'C6']));
  });

  it('fades a muted hand', () => {
    const { context, rects } = recorder();
    new PianoRoll({ context, width: 880, height: 400 }, score).render({ beat: 0, mutedHands: ['left'] });
    const left = rects.filter((r) => r.fill === DEFAULT_COLORS.leftHand);
    expect(left.length).toBeGreaterThan(0);
    expect(left.every((r) => r.alpha < 1)).toBe(true);
    expect(rects.filter((r) => r.fill === DEFAULT_COLORS.rightHand).every((r) => r.alpha === 1)).toBe(true);
  });

  it('shades the loop and marks pressed keys', () => {
    const { context, rects } = recorder();
    new PianoRoll({ context, width: 880, height: 400 }, score).render({ beat: 0, loop: { start: 0, end: 4 }, pressed: [60] });
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.loop && r.h > 100)).toBe(true);
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.pressed)).toBe(true);
  });

  it('swells the notes of the sounding hands for a moment as they start, and only those', () => {
    const now = vi.spyOn(performance, 'now');
    const { context, rects } = recorder();
    const roll = new PianoRoll({ context, width: 880, height: 400 }, score, { range: [48, 84] });
    const widthOf = (fill: string) => Math.max(...rects.filter((r) => r.fill === fill && r.y < 300).map((r) => r.w));
    now.mockReturnValue(1000);
    roll.render({ beat: 0, sounding: ['left'] });
    rects.length = 0;
    roll.render({ beat: 0, sounding: [] });
    const left = widthOf(DEFAULT_COLORS.leftHand);
    const right = widthOf(DEFAULT_COLORS.rightHand);
    rects.length = 0;
    // The left hand's C3 started sounding at 1000 ms; 150 ms later it is at its widest.
    roll.render({ beat: 0, sounding: ['left'] });
    now.mockReturnValue(1150);
    rects.length = 0;
    roll.render({ beat: 0.05, sounding: ['left'] });
    expect(widthOf(DEFAULT_COLORS.leftHand)).toBeGreaterThan(left * 1.1);
    expect(widthOf(DEFAULT_COLORS.rightHand)).toBeCloseTo(right, 5);
    // Then back to its size.
    now.mockReturnValue(1400);
    rects.length = 0;
    roll.render({ beat: 0.1, sounding: ['left'] });
    expect(widthOf(DEFAULT_COLORS.leftHand)).toBeCloseTo(left, 5);
    now.mockRestore();
  });

  it('shows a wrong key in red with its name, instead of as pressed', () => {
    const { context, rects, texts } = recorder();
    new PianoRoll({ context, width: 880, height: 400 }, score).render({ beat: 0, pressed: [61], wrong: [{ midi: 61, label: 'C♯' }] });
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.wrong)).toBe(true);
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.pressed)).toBe(false);
    expect(texts.some((t) => t.text === 'C♯')).toBe(true);
  });

  it('marks the learner’s notes as on the sheet: gold for perfect, green for right, red for missed', () => {
    const { context, rects } = recorder();
    const [c5, d5, e5] = score.notes.filter((n) => n.hand === 'right');
    const marks = new Map([[c5!.id, 'perfect' as const], [d5!.id, 'close' as const], [e5!.id, 'missed' as const]]);
    new PianoRoll({ context, width: 880, height: 400 }, score, { range: [48, 84] }).render({ beat: 0, marks });
    const notes = (fill: string) => rects.filter((r) => r.fill === fill && r.y < 320).length;
    expect(notes(DEFAULT_COLORS.perfect)).toBe(1);
    expect(notes(DEFAULT_COLORS.hit)).toBe(1);
    expect(notes(DEFAULT_COLORS.missed)).toBe(1);
    // F♯5 and G5 aren't marked: still in the hand's colour.
    expect(notes(DEFAULT_COLORS.rightHand)).toBe(2);
  });

  it('in a repeating loop, marks only the copy being played now, not those of later times round', () => {
    const { context, rects } = recorder();
    const c5 = score.notes.find((n) => n.hand === 'right')!;
    new PianoRoll({ context, width: 880, height: 400 }, score, { range: [48, 84], beatsVisible: 12, repeatLoop: true }).render({
      beat: 0,
      loop: { start: 0, end: 4 },
      marks: new Map([[c5.id, 'hit' as const]]),
    });
    // C5 is drawn twice or more (each time round), but marked once.
    expect(rects.filter((r) => r.fill === DEFAULT_COLORS.hit && r.y < 320).length).toBe(1);
    expect(rects.filter((r) => r.fill === DEFAULT_COLORS.rightHand && r.y < 320).length).toBeGreaterThan(3);
  });

  it('keeps a long note in its colour while held; cut off very early, the rest goes grey', () => {
    const g5 = score.notes.find((n) => n.pitch.midi === 79)!; // a semibreve, beats 4 to 8
    const draw = (hold: { from: number; to: number | null; verdict?: 'full' | 'cut' }, beat: number) => {
      const { context, rects } = recorder();
      new PianoRoll({ context, width: 880, height: 400 }, score, { range: [48, 84], beatsVisible: 8 }).render({
        beat,
        marks: new Map([[g5.id, 'hit' as const]]),
        holds: new Map([[g5.id, hold]]),
      });
      // What shows above the keys (the part already held has sunk under them).
      return (fill: string) => rects.filter((r) => r.fill === fill && r.y < 320 && r.h > 1).length;
    };
    // Held, at beat 6: what's left of it is green.
    const held = draw({ from: 4, to: null }, 6);
    expect(held(DEFAULT_COLORS.hit)).toBe(1);
    expect(held(DEFAULT_COLORS.rightHand)).toBe(0);
    // Cut off very early: the rest is grey, not red (gentle).
    const cut = draw({ from: 4, to: 4.5, verdict: 'cut' }, 6.5);
    expect(cut(DEFAULT_COLORS.short)).toBe(1);
    expect(cut(DEFAULT_COLORS.hit)).toBe(0);
    expect(cut(DEFAULT_COLORS.missed)).toBe(0);
    // Held in full: green to the end.
    expect(draw({ from: 4, to: 8, verdict: 'full' }, 6.5)(DEFAULT_COLORS.hit)).toBeGreaterThan(0);
    expect(draw({ from: 4, to: 8, verdict: 'full' }, 6.5)(DEFAULT_COLORS.short)).toBe(0);
  });

  it('lights a key played right, gold or green, instead of as pressed', () => {
    const { context, rects } = recorder();
    new PianoRoll({ context, width: 880, height: 400 }, score).render({ beat: 0, pressed: [72, 74], hits: [{ midi: 72, mark: 'perfect' }, { midi: 74, mark: 'hit' }] });
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.perfect && r.y >= 320)).toBe(true);
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.hit && r.y >= 320)).toBe(true);
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.pressed)).toBe(false);
  });

  it('finds the key under a tap, black keys first', () => {
    const { context } = recorder();
    const roll = new PianoRoll({ context, width: 800, height: 400 }, score, { range: [60, 72] }); // 8 white keys of 100 px
    expect(roll.keyAt(50, 390)).toBe(60); // bottom of C
    expect(roll.keyAt(95, 330)).toBe(61); // top half, on C sharp
    expect(roll.keyAt(95, 390)).toBe(60); // below the black key
    expect(roll.keyAt(750, 390)).toBe(72);
    expect(roll.keyAt(50, 100)).toBeNull(); // in the falling area
  });

  it('draws only the keyboard in keyboard mode', () => {
    const { context, rects } = recorder();
    new PianoRoll({ context, width: 880, height: 80 }, score, { mode: 'keyboard' }).render(0);
    expect(rects.filter((r) => r.fill === DEFAULT_COLORS.rightHand).every((r) => r.y >= 0 && r.h <= 80)).toBe(true);
    expect(rects.filter((r) => r.fill === DEFAULT_COLORS.rightHand)).toHaveLength(1); // only the lit C5 key
  });

  it('draws only the falling notes in notes mode, down to the bottom edge', () => {
    const { context, rects } = recorder();
    const roll = new PianoRoll({ context, width: 880, height: 400 }, score, { mode: 'notes' });
    roll.render(0);
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.blackKey)).toBe(false);
    expect(rects.some((r) => r.fill === DEFAULT_COLORS.rightHand && r.y + r.h > 390)).toBe(true); // the first notes reach the bottom
    expect(roll.keyAt(50, 390)).toBeNull();
  });
});

describe('a hidden canvas', () => {
  it('is left alone, so it never grows on a high-density screen', () => {
    const calls: string[] = [];
    const context = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => (typeof key === 'string' && key !== 'then' ? (...args: unknown[]) => calls.push(`${key}(${args.length})`) : undefined),
      set: () => true,
    });
    const canvas = { getContext: () => context, clientWidth: 0, clientHeight: 0, width: 300, height: 150 };
    const before = globalThis.devicePixelRatio;
    (globalThis as { devicePixelRatio?: number }).devicePixelRatio = 2.6;
    try {
      const roll = new PianoRoll(canvas as unknown as HTMLCanvasElement, parseMusicXml(xml));
      for (let i = 0; i < 5; i++) roll.render(i);
      expect([canvas.width, canvas.height]).toEqual([300, 150]);
      expect(calls).toEqual([]);
      // Shown again: sized to the page, at the screen's density.
      canvas.clientWidth = 200;
      canvas.clientHeight = 100;
      roll.render(0);
      expect([canvas.width, canvas.height]).toEqual([520, 260]);
    } finally {
      (globalThis as { devicePixelRatio?: number }).devicePixelRatio = before;
    }
  });
});
