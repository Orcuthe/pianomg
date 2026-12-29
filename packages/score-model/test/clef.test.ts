import { describe, expect, it } from 'vitest';
import { parseMusicXml } from '../src/index.js';

describe('clefs', () => {
  it('keeps the clef each note is written in, through a change of clef', () => {
    const note = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff></note>`;
    const score = parseMusicXml(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>${note('C', 5)}</measure>
<measure number="2"><attributes><clef number="1"><sign>F</sign><line>4</line></clef></attributes>${note('C', 3)}</measure>
</part></score-partwise>`);
    expect(score.notes.map((n) => n.clef)).toEqual(['treble', 'bass']);
  });
});
