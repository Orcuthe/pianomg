import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSections, loadScore } from '@pianomg/score-model';
import { pieceCard } from '../src/index.js';

const card = (name: string) => {
  const s = loadScore(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
  return pieceCard(s, findSections(s));
};

describe('the info card', () => {
  const hip = card('hip-hop.musicxml');

  it('gives the facts', () => {
    expect(hip.title).toBe('Hip-hop');
    expect(hip.facts).toBe('C major · 4/4 · lively, 132 beats a minute · 30 bars, about a minute');
  });

  it('shows how it’s built: the form, what repeats, what’s alike', () => {
    expect(hip.form.map((f) => `${f.letter} ${f.bars}`)).toEqual(['A 1–8', 'B 9–16', 'C 17–22', 'A again 23–30']);
    expect(hip.built).toEqual([
      'Bars 13–16 start like bars 9–12: the left hand is the same, the right hand goes somewhere new.',
      'Bars 23–26 are the opening (bars 1–4) again: you learn them once.',
      'Bars 27–30 are like bars 5–8 until bar 29, then something new.',
    ]);
  });

  it('lists what to watch out for in order through the piece', () => {
    expect(hip.watch.map((w) => `${w.bars}: ${w.why}`)).toEqual([
      'Bar 4: wide chords, off-beat rhythm',
      'Bar 17: the hand moves to a new position, big leaps',
      'Bar 19: both hands busy at once, off-beat rhythm',
    ]);
  });

  it('describes the feel, the hands and the markings', () => {
    expect(hip.feel[0]).toMatch(/just before the beat/);
    expect(hip.hands[1]).toBe('Left hand: from F2 to G3, and moves position twice.');
    expect(hip.markings).toEqual(['Loud and soft: f, p, mf, mp', 'Getting louder and softer (hairpins)', 'Words: “Lively, with fun”, “finger clicks”', 'Accents']);
  });

  it('names the bars that change in a like section', () => {
    expect(card('berrys-smoothie.musicxml').built).toEqual(['Bars 5–8 are like bars 1–4, with changes in bars 5, 6 and 8.']);
    expect(card('twinkle.musicxml').built).toEqual(['Bars 9–12 are the opening (bars 1–4) again: you learn them once.']);
  });
});

describe('the info card: repeat signs and a 2nd-time ending (a made-up minuet)', () => {
  const minuet = loadScore(readFileSync(new URL('./fixtures/minuet-endings.musicxml', import.meta.url), 'utf8'));
  const card = pieceCard(minuet, findSections(minuet));

  it('counts the printed bars, and the bars with the repeats', () => {
    expect(card.facts).toMatch(/· 9 bars \(16 with the repeats\),/);
  });

  it('describes the repeats as whole stretches, and the 2nd-time ending', () => {
    expect(card.form.map((f) => `${f.letter} ${f.bars}`)).toEqual(['A 1–4', 'A again 1–4', 'B 5–8', 'B again 5–7 and 9']);
    expect(card.built).toEqual(['Bars 1–4 and bars 5–8 are each played twice (repeat signs): you learn each once.', 'The second time through bars 5–8, play bar 9 instead of bar 8.']);
  });

  it('gives the feel of a piece in three and its contrast, and the markings with their meaning', () => {
    expect(card.feel).toEqual(['In three: a strong first beat in every bar, like a dance.', 'Loud and soft parts take turns: make the difference clear.']);
    expect(card.markings).toEqual(['Loud and soft: f, p', 'Getting louder (a hairpin)', 'Words: “Joyfully”, “rit. (2nd time only)” (slow down)']);
    expect(card.about).toBe('A made-up minuet for tests: a loud opening, then a quieter answer.');
  });
});
