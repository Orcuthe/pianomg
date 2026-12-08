import type { Score, Section } from '@pianomg/score-model';
import { pieceCard, type PieceCard } from '@pianomg/piece-diagnosis';
import type { LearningStyle } from './next-step.js';
import { $, esc } from './ui.js';

/**
 * The piece's info card, for the pupil: the facts, how it's built (what repeats, what's alike), what to watch out
 * for in order, its feel, the hands, the markings, and how they'll learn it. Shown after
 * the Preview's listen, and any time from the piece page.
 */
const cards = new WeakMap<Score, PieceCard>();

export function cardFor(score: Score, sections: readonly Section[]): PieceCard {
  let card = cards.get(score);
  if (!card) cards.set(score, (card = pieceCard(score, sections)));
  return card;
}

/** How the Traditional trail goes, in a few lines. */
const TRAIL_WORDS = [
  'Phrase by phrase, about eight bars at a time:',
  '<b>Each hand on its own</b>, where it has a part to learn: copy it, two bars at a time, then every note right at your own pace. Bits that repeat are learnt once; bits like an earlier one, just the new notes.',
  '<b>Hands together</b>: <b>tap the rhythm</b> where it’s tricky, every note right at your own pace, then each tricky spot on its own.',
  '<b>Up to speed</b>: in time, getting faster each time it goes well, then joining each phrase onto the one before.',
  'Then the whole piece: <b>Shape it</b> (loud and soft, accents), then up to full speed with the band.',
];

export function cardHtml(card: PieceCard, style: LearningStyle | undefined): string {
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  const parts = [
    `<h2 id="cardTitle">${esc(card.title)}</h2>`,
    `<p class="cardFacts">${esc(card.facts)}</p>`,
    card.about ? `<h3>About this piece</h3><p>${esc(card.about)}</p>` : '',
    `<h3>How it’s built</h3>`,
    `<ol class="cardForm" aria-label="The parts of the piece">${card.form.map((f) => `<li data-from="${f.phrase.from}" data-to="${f.phrase.to}"><b>${esc(f.letter)}</b><span>${/^\d+$/.test(f.bars) ? 'bar' : 'bars'} ${esc(f.bars)}</span></li>`).join('')}</ol>`,
    card.built.length ? list(card.built) : '',
  ];
  if (card.watch.length) parts.push('<h3>Watch out for</h3>', `<ul>${card.watch.map((w) => `<li><b>${esc(w.bars)}</b>: ${esc(w.why)}</li>`).join('')}</ul>`);
  if (card.feel.length) parts.push('<h3>The feel</h3>', list(card.feel));
  if (card.hands.length) parts.push('<h3>Your hands</h3>', list(card.hands));
  if (card.markings.length) parts.push('<h3>Markings</h3>', `<p>${esc(card.markings.join(' · '))}</p>`);
  if (style !== 'casual') parts.push('<h3>How you’ll learn it</h3>', `<ul class="cardTrail">${TRAIL_WORDS.map((w) => `<li>${w}</li>`).join('')}</ul>`);
  return parts.join('');
}

let wired = false;

/** Open the card. `onClose` runs once it's closed (Got it). */
export function openCard(card: PieceCard, style: LearningStyle | undefined, onClose?: () => void): void {
  $('cardBody').innerHTML = cardHtml(card, style);
  const sheet = $<HTMLDialogElement>('cardSheet');
  if (!wired) {
    wired = true;
    sheet.addEventListener('click', (e) => {
      if ((e.target as Element).closest('[data-close]')) sheet.close();
    });
  }
  const done = () => {
    sheet.removeEventListener('close', done);
    onClose?.();
  };
  sheet.addEventListener('close', done);
  if (!sheet.open) sheet.showModal();
}

/** The strip of the piece's parts shown while it's heard, lighting the part being played. */
export function showFormStrip(card: PieceCard | null): void {
  const strip = $('formStrip');
  strip.hidden = !card;
  strip.innerHTML = card ? card.form.map((f) => `<li data-from="${f.phrase.from}" data-to="${f.phrase.to}"><b>${esc(f.letter)}</b> <span>${esc(f.bars)}</span></li>`).join('') : '';
}

export function lightFormStrip(bar: number): void {
  for (const li of document.querySelectorAll<HTMLElement>('#formStrip li')) {
    li.classList.toggle('now', bar >= Number(li.dataset.from) && bar <= Number(li.dataset.to));
  }
}
