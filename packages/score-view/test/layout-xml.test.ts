import { describe, expect, it } from 'vitest';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { layoutMusicXml, loopLayout, type XmlTools } from '../src/layout-xml.js';

const tools: XmlTools = {
  parse: (t) => new DOMParser().parseFromString(t, 'text/xml') as unknown as Document,
  serialize: (d) => new XMLSerializer().serializeToString(d as never),
};

const note = (step: string, staff = 1, extra = '') =>
  `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><staff>${staff}</staff>${extra}</note>`;

const SCORE = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>${note('C')}</measure>
<measure number="2"><barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>${note('D', 1, '<tie type="start"/><notations><tied type="start"/></notations>')}</measure>
<measure number="3">${note('D', 1, '<tie type="stop"/><notations><tied type="stop"/></notations>')}<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline></measure>
<measure number="4"><attributes><key><fifths>1</fifths></key></attributes>${note('F')}</measure>
</part></score-partwise>`;

const measures = (xml: string) => [...xml.matchAll(/<measure number="([^"]+)"/g)].map((m) => m[1]);

describe('layoutMusicXml', () => {
  it('writes a loop out with an empty lead-in bar before each round', () => {
    const out = layoutMusicXml(SCORE, loopLayout(1, 2, 3, 1), tools);
    expect(measures(out)).toEqual(['X1', '2', '3', 'X2', '2', '3', 'X3', '2', '3']);
    // The first bar restates clefs, key and time; the empty bar rests on both staves.
    const first = out.slice(0, out.indexOf('<measure number="2"'));
    expect(first).toContain('<clef number="2">');
    expect((first.match(/<rest measure="yes"\/>/g) ?? []).length).toBe(2);
    expect(first).toContain('<duration>4</duration>');
  });

  it('takes out repeat signs', () => {
    const out = layoutMusicXml(SCORE, [0, 1, 2, 3], tools);
    expect(out).not.toContain('<repeat');
    expect(measures(out)).toEqual(['1', '2', '3', '4']);
  });

  it('keeps ties inside a run and drops those cut off by a jump', () => {
    const whole = layoutMusicXml(SCORE, [1, 2], tools);
    expect(whole.match(/<tie /g)?.length).toBe(2);
    const cut = layoutMusicXml(SCORE, [1, 3], tools);
    expect(cut).not.toContain('<tie ');
    expect(cut).not.toContain('<tied ');
  });

  it('restates what changed when the music jumps back', () => {
    const out = layoutMusicXml(SCORE, [3, 0], tools);
    const second = out.slice(out.indexOf('<measure number="1"'));
    // Bar 1 had G major in force after bar 4; going back restates C major ahead of bar 1's own attributes.
    expect(second.indexOf('<fifths>0</fifths>')).toBeGreaterThan(-1);
  });

  it('can lead into the first round only, the rest following straight on (Copy me)', () => {
    expect(loopLayout(3, 4, 3, 0, 1)).toEqual([null, 3, 4, 3, 4, 3, 4]);
    expect(loopLayout(3, 4, 3, [1, 0])).toEqual([null, 3, 4, 3, 4, null, 3, 4]);
  });
});

describe('repairMusicXml', () => {
  it('moves a bare tempo out of an empty direction (which would hide the bar’s notes), and leaves good music alone', async () => {
    const { repairMusicXml } = await import('../src/layout-xml.js');
    const bare = `<score-partwise><part id="P1"><measure number="1"><direction><sound tempo="120"/></direction>${note('C')}</measure></part></score-partwise>`;
    const out = repairMusicXml(bare, tools);
    expect(out).not.toContain('<direction>');
    expect(out).toContain('<sound tempo="120"/>');
    expect(out).toContain('<step>C</step>');
    const good = `<score-partwise><part id="P1"><measure number="1"><direction><direction-type><words>Joyfully</words></direction-type><sound tempo="120"/></direction>${note('C')}</measure></part></score-partwise>`;
    expect(repairMusicXml(good, tools)).toBe(good);
  });
});
