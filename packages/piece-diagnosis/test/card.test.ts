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
      'Bar 19: lots of quick notes, off-beat rhythm',
    ]);
  });

  it('describes the feel, the hands and the markings', () => {
    expect(hip.feel[0]).toMatch(/just before the beat/);
    expect(hip.hands[1]).toBe('Left hand: from F2 to G3, and moves position twice.');
    expect(hip.markings).toEqual(['Loud and soft: f, p, mf, mp', 'Accents']);
  });

  it('names the bars that change in a like section', () => {
    expect(card('berrys-smoothie.musicxml').built).toEqual(['Bars 5–8 are like bars 1–4, with changes in bars 5, 6 and 8.']);
    expect(card('twinkle.musicxml').built).toEqual(['Bars 9–12 are the opening (bars 1–4) again: you learn them once.']);
  });
});
