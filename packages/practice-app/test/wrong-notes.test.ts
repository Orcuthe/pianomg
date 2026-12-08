import { describe, expect, it } from 'vitest';
import { pitchFromSpelling } from '@pianomg/score-model';
import { describeWrong, showsWrongNotes } from '../src/wrong-notes.js';

describe('wrong notes', () => {
  it('shows them in Wait for me by default, in Play along only when asked, and never in Listen', () => {
    expect(showsWrongNotes('wait', 'wait')).toBe(true);
    expect(showsWrongNotes('wait', 'along')).toBe(false);
    expect(showsWrongNotes('both', 'along')).toBe(true);
    expect(showsWrongNotes('both', 'copy')).toBe(true);
    expect(showsWrongNotes('wait', 'copy')).toBe(false);
    expect(showsWrongNotes('both', 'listen')).toBe(false);
    expect(showsWrongNotes('off', 'wait')).toBe(false);
  });

  it('names a wrong note beside the nearest note that was due', () => {
    const due = [pitchFromSpelling('C', 0, 4), pitchFromSpelling('G', 0, 4)];
    expect(describeWrong(65, due)).toMatchObject({ label: 'F', near: 67, pitch: { step: 'F', octave: 4 } });
    expect(describeWrong(61, due)).toMatchObject({ label: 'C♯', near: 60 });
    // A flat key signature, or a flat due note, makes a black key a flat.
    expect(describeWrong(70, [pitchFromSpelling('C', 0, 5)], -1).label).toBe('B♭');
    expect(describeWrong(63, [pitchFromSpelling('B', -1, 4)]).label).toBe('E♭');
    expect(describeWrong(63, []).label).toBe('D♯');
  });
});
