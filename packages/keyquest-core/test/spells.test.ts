import { describe, expect, it } from 'vitest';
import { seededRandom } from '@pianomg/drill-engine';
import { parseMusicXml } from '@pianomg/score-model';
import {
  CLASSICS,
  FLOORS,
  addPlayer,
  barBeats,
  beginSpell,
  charge,
  classicSpell,
  emptySave,
  findSpellPassage,
  handPlan,
  madeUpSpell,
  magicLevel,
  nameSpell,
  newProgress,
  nextTowerSpell,
  parseSave,
  phrase,
  recordRound,
  roundGold,
  roundPlan,
  scoreRound,
  shapeOf,
  spellBeats,
  spellFromPiece,
  type Spell,
  type SpellProgress,
} from '../src/index.js';

const oneHand: Spell = {
  id: 'test:one',
  name: 'Test Ward',
  source: 'tower',
  time: [4, 4],
  bars: 1,
  tempo: 80,
  notes: phrase('C4/q D4/q E4/q F4/q', 'right'),
  hands: { kind: 'one' },
};
const apart: Spell = { ...oneHand, id: 'test:apart', notes: phrase('C4/h L:C3/h E4/h L:G3/h', 'right'), hands: { kind: 'apart' } };

describe('rounds', () => {
  it('starts slow, waiting, and speeds up round by round to full speed', () => {
    let p = newProgress(oneHand, 0);
    const speeds: number[] = [];
    const waits: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const plan = roundPlan(oneHand, p);
      speeds.push(plan.speed);
      waits.push(plan.waits);
      p = recordRound(oneHand, p, true, 0).progress;
    }
    expect(speeds).toEqual([0.5, 0.65, 0.8, 0.9, 1]);
    expect(waits).toEqual([true, false, false, false, false]);
    expect(p.learnt).toBe(false); // full speed once: not yet
    expect(charge(p)).toBe(5);
    const r = recordRound(oneHand, p, true, 0);
    expect(r.event).toBe('learnt');
    expect(r.progress.learnt).toBe(true);
  });

  it('needs full speed twice in a row', () => {
    let p: SpellProgress = { ...newProgress(oneHand, 0), round: 5, fullPasses: 1 };
    p = recordRound(oneHand, p, false, 0).progress;
    expect(p.fullPasses).toBe(0);
    p = recordRound(oneHand, p, true, 0).progress;
    expect(p.learnt).toBe(false);
  });

  it('tries a failed round again, and drops back a speed after two in a row', () => {
    let p: SpellProgress = { ...newProgress(oneHand, 0), round: 3 };
    let r = recordRound(oneHand, p, false, 0);
    expect(r.event).toBe('failed');
    expect(r.progress.round).toBe(3);
    r = recordRound(oneHand, r.progress, false, 0);
    expect(r.event).toBe('droppedBack');
    expect(r.progress.round).toBe(2);
    p = recordRound(oneHand, { ...newProgress(oneHand, 0) }, false, 0).progress;
    expect(recordRound(oneHand, p, false, 0).progress.round).toBe(1); // nowhere slower to go
  });

  it('learns each hand alone in the slow round when both are new', () => {
    let p = newProgress(apart, 0);
    expect(roundPlan(apart, p)).toMatchObject({ pupil: ['right'], app: ['left'], waits: true });
    let r = recordRound(apart, p, true, 0);
    expect(r.event).toBe('nextHand');
    p = r.progress;
    expect(roundPlan(apart, p)).toMatchObject({ pupil: ['left'], app: ['right'], round: 1 });
    r = recordRound(apart, p, true, 0);
    expect(r.event).toBe('passed');
    expect(roundPlan(apart, r.progress)).toMatchObject({ pupil: ['right', 'left'], app: [], round: 2 });
  });

  it('plays a familiar hand for the pupil in the slow round only', () => {
    const familiar: Spell = { ...apart, hands: { kind: 'familiar', hand: 'left' } };
    const p = newProgress(familiar, 0);
    expect(roundPlan(familiar, p)).toMatchObject({ pupil: ['right'], app: ['left'] });
    expect(roundPlan(familiar, { ...p, round: 2 })).toMatchObject({ pupil: ['right', 'left'], app: [] });
  });

  it('passes the slow round and full speed at "Great!", the rounds between by staying ahead of the ember', () => {
    const p = newProgress(oneHand, 0);
    expect(roundPlan(oneHand, p).passBy).toBe('great');
    expect(roundPlan(oneHand, { ...p, round: 3 }).passBy).toBe('uncaught');
    expect(roundPlan(oneHand, { ...p, round: 5 }).passBy).toBe('great');
    const shaky: Parameters<typeof scoreRound>[0] = ['sure', 'stumble', 'stumble', 'wobble'];
    expect(scoreRound(shaky, 4, 'uncaught').passed).toBe(true);
    expect(scoreRound(shaky, 4, 'great').passed).toBe(false);
    expect(scoreRound(['sure', 'sure'], 4, 'uncaught').passed).toBe(false); // caught part-way
  });

  it('marks a round: "Great!" passes; a missed note fizzles it', () => {
    expect(scoreRound(['sure', 'sure', 'sure', 'wobble'], 4)).toMatchObject({ passed: true, fizzled: false });
    expect(scoreRound(['sure', 'stumble', 'sure', 'sure'], 4)).toMatchObject({ passed: false, fizzled: false });
    expect(scoreRound(['sure', 'missed'], 4)).toMatchObject({ passed: false, fizzled: true });
    expect(scoreRound(['sure', 'sure'], 4).fizzled).toBe(true); // stopped short
  });

  it('pays for practice as well as a pass, most for learning', () => {
    const played = scoreRound(['sure', 'stumble', 'sure', 'sure'], 4);
    expect(roundGold(played, 'failed')).toBeGreaterThan(0);
    expect(roundGold(scoreRound(['sure', 'sure', 'sure', 'sure'], 4), 'passed')).toBeGreaterThan(roundGold(played, 'failed'));
    expect(roundGold(scoreRound(['sure', 'missed'], 4), 'failed')).toBe(0);
  });
});

describe('the spellbook and magic level', () => {
  it('keeps spells with their progress, through a save', () => {
    const save = emptySave();
    const player = addPlayer(save, 'Ada');
    const record = beginSpell(player, classicSpell(CLASSICS[0]!), 5);
    record.progress = { ...record.progress, round: 3 };
    const back = parseSave(JSON.parse(JSON.stringify(save)));
    const spells = back.players[0]!.spells!;
    expect(spells).toHaveLength(1);
    expect(spells[0]!.spell.name).toBe('Joyful Chorus');
    expect(spells[0]!.spell.notes[0]!.note.pitch.name).toBe('E4');
    expect(spells[0]!.progress.round).toBe(3);
  });

  it('gives titles as spells are learnt: a piece\'s spell counts one, a tower spell half', () => {
    const learnt = (n: number, source: Spell['source']) =>
      Array.from({ length: n }, (_, i) => ({ spell: { ...oneHand, id: `${source}${i}`, source }, progress: { ...newProgress(oneHand, 0), learnt: true } }));
    expect(magicLevel({}).title).toBe('Novice');
    expect(magicLevel({ spells: learnt(1, 'piece') })).toMatchObject({ title: 'Apprentice', next: { title: 'Initiate', more: 2 } });
    expect(magicLevel({ spells: learnt(1, 'tower') })).toMatchObject({ title: 'Novice', points: 0.5, next: { title: 'Apprentice', more: 0.5 } });
    expect(magicLevel({ spells: [...learnt(4, 'piece'), ...learnt(4, 'classic')] })).toMatchObject({ title: 'Acolyte', learnt: 8, points: 6 });
    expect(magicLevel({ spells: learnt(40, 'piece') }).title).toBe('Mage');
    expect(magicLevel({ spells: learnt(60, 'piece') })).toMatchObject({ title: 'Archmage', next: null });
  });
});

describe('the tower', () => {
  it("writes each classic's bars out in full", () => {
    for (const c of CLASSICS) {
      const s = classicSpell(c);
      const end = Math.max(...phrase(c.notes, c.hand).map((n) => n.beat + n.length));
      // Ends within the last bar (a rest may finish it).
      expect(end, c.id).toBeGreaterThan(spellBeats(s) - barBeats(s.time));
      expect(end, c.id).toBeLessThanOrEqual(spellBeats(s) + 1e-9);
    }
  });

  it('makes up spells that fill their two bars, in the floor\'s notes, ending at home', () => {
    const random = seededRandom(7);
    for (const floor of FLOORS) {
      for (const hand of ['right', 'left'] as const) {
        for (let i = 0; i < 20; i++) {
          const s = madeUpSpell(floor, hand, random);
          const end = Math.max(...s.notes.map((n) => n.beat + n.length));
          expect(end).toBeCloseTo(spellBeats(s));
          if (floor.floor < 4) {
            expect(s.notes.every((n) => n.hand === hand)).toBe(true);
            expect(['C', 'A']).toContain(s.notes.at(-1)!.note.pitch.step);
          } else expect(new Set(s.notes.map((n) => n.hand)).size).toBe(2);
          expect(s.name).toMatch(/^\S+ \S+/);
        }
      }
    }
  });

  it('offers a classic every third new spell, and takes the hands in turn', () => {
    const player: { spells: Array<{ spell: Spell; progress: SpellProgress }> } = { spells: [] };
    const random = seededRandom(3);
    const offered: Spell[] = [];
    for (let i = 0; i < 6; i++) {
      const s = nextTowerSpell(player, random);
      offered.push(s);
      player.spells.push({ spell: s, progress: newProgress(s, i) });
    }
    expect(offered.map((s) => s.source)).toEqual(['tower', 'tower', 'classic', 'tower', 'tower', 'classic']);
    expect(offered.filter((s) => s.source === 'tower').map((s) => s.notes[0]!.hand)).toEqual(['right', 'left', 'right', 'left']);
    // Only classics on open floors: a novice gets the first floor's.
    expect(offered.filter((s) => s.source === 'classic').every((s) => s.floor === 1)).toBe(true);
  });
});

describe('names', () => {
  const asc = phrase('C4/8 D4/8 E4/8 F4/8 G4/8 A4/8 B4/8 C5/8', 'right');
  it('reads the shape of the music', () => {
    expect(shapeOf(asc)).toBe('rising');
    expect(shapeOf([...asc].reverse().map((n, i) => ({ ...n, beat: i / 2 })))).toBe('falling');
    expect(shapeOf(phrase('G4/q G4/q G4/q E4/q', 'right'))).toBe('repeated');
  });
  it('takes what the spell is made of from the title, when it suggests something', () => {
    const name = nameSpell({ notes: asc, tempo: 100, title: 'The Wind' }, 1);
    expect(name).toMatch(/^(Gale|Wind|Breeze) /);
    expect(nameSpell({ notes: asc, tempo: 100, title: 'Lightly Row', minor: true }, 1)).toMatch(/^(Frost|Shadow|Mist|Moon) /);
  });
  it('is the same for the same spell, and avoids names already taken', () => {
    const a = nameSpell({ notes: asc, tempo: 100 }, 42);
    expect(nameSpell({ notes: asc, tempo: 100 }, 42)).toBe(a);
    expect(nameSpell({ notes: asc, tempo: 100 }, 42, new Set([a]))).not.toBe(a);
  });
});

// A made-up piece: 4/4 at 100, two staves. Bars 1-2 plain; bar 3 repeats bar 1's left hand under a busy new
// right hand (the tricky bit); bar 4 plain to end.
const n = (step: string, oct: number, staff: number, dur = 1, type = 'quarter', alter = '') =>
  `<note><pitch><step>${step}</step>${alter}<octave>${oct}</octave></pitch><duration>${dur}</duration><voice>${staff}</voice><type>${type}</type><staff>${staff}</staff></note>`;
const lhPattern = `${n('C', 3, 2)}${n('G', 3, 2)}${n('E', 3, 2)}${n('G', 3, 2)}`;
const xml = (title: string) => `<score-partwise><work><work-title>${title}</work-title></work><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>100</per-minute></metronome></direction-type></direction>
${n('C', 4, 1, 8, 'whole')}<backup><duration>8</duration></backup>${lhPattern.replaceAll('<duration>1</duration>', '<duration>2</duration>')}</measure>
<measure number="2">${n('D', 4, 1, 8, 'whole')}<backup><duration>8</duration></backup>${n('G', 2, 2, 8, 'whole')}</measure>
<measure number="3">${['E', 'G', 'C', 'B', 'A', 'F', 'D', 'G'].map((s, i) => n(s, i === 2 ? 5 : 4, 1, 1, 'eighth', s === 'F' ? '<alter>1</alter>' : '')).join('')}<backup><duration>8</duration></backup>${lhPattern.replaceAll('<duration>1</duration>', '<duration>2</duration>')}</measure>
<measure number="4">${n('C', 4, 1, 8, 'whole')}<backup><duration>8</duration></backup>${n('C', 3, 2, 8, 'whole')}</measure>
</part></score-partwise>`;

describe('spells from a piece', () => {
  const score = parseMusicXml(xml('Wind in the Willows'));

  it('finds the tricky bar, and plays the familiar left hand for the pupil at first', () => {
    const passage = findSpellPassage(score);
    expect(passage).not.toBeNull();
    expect(passage!.from).toBe(2);
    expect(handPlan(score, 2, 2)).toEqual({ kind: 'familiar', hand: 'left' });
  });

  it('names the spell from the title, says where it comes from, and keeps the notes on their staves', () => {
    const spell = spellFromPiece(score, { id: 'p1', title: 'Wind in the Willows' })!;
    expect(spell.id).toMatch(/^piece:p1:2-/);
    expect(spell.name).toMatch(/^(Gale|Wind|Breeze) /);
    expect(spell.credit).toMatch(/^Wind in the Willows, bars? 3/);
    expect(spell.tempo).toBe(100);
    expect(spell.notes.filter((x) => x.hand === 'left').every((x) => x.note.clef === 'bass')).toBe(true);
    expect(spell.notes[0]).toMatchObject({ beat: 0, hand: expect.any(String) });
  });

  it('plays hands that share one line together from the start, and new hands apart', () => {
    // Hands taking turns: left on beats 1 and 3, right on 2 and 4.
    const turns = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<note><rest/><duration>1</duration><voice>1</voice><staff>1</staff></note>${n('E', 4, 1)}<note><rest/><duration>1</duration><voice>1</voice><staff>1</staff></note>${n('G', 4, 1)}<backup><duration>4</duration></backup>${n('C', 3, 2)}<note><rest/><duration>1</duration><voice>2</voice><staff>2</staff></note>${n('G', 3, 2)}<note><rest/><duration>1</duration><voice>2</voice><staff>2</staff></note>
</measure></part></score-partwise>`;
    expect(handPlan(parseMusicXml(turns), 0, 0)).toEqual({ kind: 'together' });
    expect(handPlan(score, 1, 1)).toEqual({ kind: 'apart' }); // both hands new, together
    expect(handPlan(score, 3, 3)).toEqual({ kind: 'familiar', hand: 'right' }); // the right hand's bar 1 again
  });
});
