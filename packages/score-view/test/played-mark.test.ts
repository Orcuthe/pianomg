import { describe, expect, it } from 'vitest';
import { placeOnStaff } from '../src/played-mark.js';

const treble = { type: 0, line: 2 };
const bass = { type: 1, line: 4 };

describe('placeOnStaff', () => {
  it('puts treble notes on the right lines and spaces', () => {
    expect(placeOnStaff({ step: 'F', alter: 0, octave: 5 }, treble)).toEqual({ y: 0, ledgers: [] }); // top line
    expect(placeOnStaff({ step: 'E', alter: 0, octave: 4 }, treble)).toEqual({ y: 4, ledgers: [] }); // bottom line
    expect(placeOnStaff({ step: 'G', alter: 0, octave: 4 }, treble).y).toBe(3);
    expect(placeOnStaff({ step: 'D', alter: 0, octave: 4 }, treble)).toEqual({ y: 4.5, ledgers: [] }); // just below
  });

  it('adds ledger lines above and below', () => {
    expect(placeOnStaff({ step: 'C', alter: 0, octave: 4 }, treble)).toEqual({ y: 5, ledgers: [5] }); // middle C
    expect(placeOnStaff({ step: 'B', alter: 0, octave: 3 }, treble)).toEqual({ y: 5.5, ledgers: [5] });
    expect(placeOnStaff({ step: 'A', alter: 0, octave: 3 }, treble)).toEqual({ y: 6, ledgers: [5, 6] });
    expect(placeOnStaff({ step: 'A', alter: 0, octave: 5 }, treble)).toEqual({ y: -1, ledgers: [-1] });
    expect(placeOnStaff({ step: 'G', alter: 0, octave: 5 }, treble)).toEqual({ y: -0.5, ledgers: [] });
  });

  it('reads the bass clef, where middle C sits above the staff', () => {
    expect(placeOnStaff({ step: 'A', alter: 0, octave: 3 }, bass)).toEqual({ y: 0, ledgers: [] }); // top line
    expect(placeOnStaff({ step: 'G', alter: 0, octave: 2 }, bass)).toEqual({ y: 4, ledgers: [] }); // bottom line
    expect(placeOnStaff({ step: 'C', alter: 0, octave: 4 }, bass)).toEqual({ y: -1, ledgers: [-1] });
  });

  it('places a sharp or flat on the line or space of its letter', () => {
    expect(placeOnStaff({ step: 'F', alter: 1, octave: 4 }, treble).y).toBe(3.5);
    expect(placeOnStaff({ step: 'G', alter: -1, octave: 4 }, treble).y).toBe(3);
  });

  it('takes an octave clef into account', () => {
    expect(placeOnStaff({ step: 'G', alter: 0, octave: 3 }, { type: 0, line: 2, octaveOffset: -1 }).y).toBe(3);
  });
});
