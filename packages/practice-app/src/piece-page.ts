import { loadScore, type Hand, type Score, type Section } from '@pianomg/score-model';
import { CopyMeCoach, type CopyMeState } from '@pianomg/practice-coach';
import { sectionProgress, type HandChoice, type Library, type PieceRecord, type PiecePlan, type PracticeMode, type Session } from './library.js';
import { MODES, MODE_ORDER, modeLine } from './modes.js';
import { STYLE_NAMES, nextStep, playThrough, type LearningStyle, type Step } from './next-step.js';
import type { Started } from './show-me.js';
import { copyMeSections, pieceStructure, silentBars } from './structure.js';
import { cardFor, openCard } from './card-view.js';
import { trailStages, trailStep, type PhraseStage, type TrailInput } from './trail.js';
import { BAR_REASON_WORDS, mapPiece, type PieceMap } from '@pianomg/piece-diagnosis';
import { $, esc } from './ui.js';

/** What the piece page needs from the rest of the app. */
export interface PiecePageHost {
  library: Library;
  /** Open the practice screen on this step. */
  start(piece: PieceRecord, step: Step): void;
  /** The pupil's name, or null. */
  pupilName(): string | null;
  /** True when the app can hear the pupil (a piano, microphone or screen keys). */
  judging(): boolean;
}

const HANDS_TEXT: Record<HandChoice, string> = { right: 'right hand', left: 'left hand', both: 'both hands' };
const stars = (n: number, flawless = false) =>
  `<span class="stars" aria-label="${n} of 3 stars${flawless ? ', flawless' : ''}">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('')}${flawless ? '<b class="flawlessMark" aria-hidden="true">✦</b>' : ''}</span>`;
const sectionName = (s: Section) => (/^\d+$/.test(s.label) ? `Section ${s.label}` : s.label);

/** "bars 3–4", by the numbers printed in the music. */
export function barsWords(score: Score, bars: [number, number] | null): string {
  if (!bars) return 'the whole piece';
  const n = (i: number) => score.measures[i]?.number ?? String(i + 1);
  const words = bars[0] === bars[1] ? `bar ${n(bars[0])}` : `bars ${n(bars[0])}–${n(bars[1])}`;
  return words + timeWords(score, bars);
}

const ORDINALS = ['', '1st', '2nd', '3rd'];

/**
 * " (2nd time)" when bars of a repeated passage are played for the second time or more, so "bars 1–4" says which
 * time through; empty when it is the first time, or the bars are on different times.
 */
export function timeWords(score: Score, bars: [number, number]): string {
  const a = score.measures[bars[0]]?.pass ?? 1;
  const b = score.measures[bars[1]]?.pass ?? 1;
  if (a !== b || a < 2) return '';
  return ` (${ORDINALS[a] ?? `${a}th`} time)`;
}

/** What a step will do, in words: "Copy Me, bars 3–4, right hand, at 70%". */
/** A phrase's place on the trail, in a word or two. */
const STAGE_WORDS: Record<PhraseStage, string> = {
  copy: 'now: Rhythm and chunks',
  right: 'now: Right hand alone',
  left: 'now: Left hand alone',
  rhythm: 'now: Tap the rhythm',
  notes: 'now: Hands together',
  tricky: 'now: a tricky spot',
  inTime: 'now: Up to speed',
  join: 'now: the join',
  done: '✓',
};

/** Shape it's checklist, from the piece's own markings. */
export function shapeItems(score: Score): string[] {
  const items: string[] = [];
  const marks = [...new Set(score.dynamics.map((d) => d.mark))];
  if (marks.length) items.push(`Loud and soft as marked (${marks.join(', ')})`);
  const has = (a: string) => score.notes.some((n) => n.articulations.includes(a as never));
  if (has('accent') || has('strong-accent')) items.push('The accents (>) a little louder');
  if (has('staccato') || has('staccatissimo')) items.push('Staccato notes short and light');
  if (score.notes.some((n) => n.slurs.length)) items.push('Slurred notes smooth and joined');
  if (has('fermata')) items.push('The pause (fermata) held a little longer');
  items.push('A steady beat all the way through');
  return items;
}

const maps = new WeakMap<Score, PieceMap>();

/** The piece at a glance: key, time, the probably-hardest bar and why (always a guess), other tricky spots, and a rough difficulty. */
export function mapWords(score: Score): string {
  let map = maps.get(score);
  if (!map) maps.set(score, (map = mapPiece(score)));
  const hardest = map.hardest
    ? `probably hardest: bar ${map.hardest.number} (${map.hardest.reasons.length ? map.hardest.reasons.map((r) => BAR_REASON_WORDS[r]).join(', ') : 'the busiest bar'})`
    : '';
  const others = map.tricky.filter((t) => t.peak !== map.hardest).sort((a, b) => a.from - b.from).map((t) => (t.from === t.to ? score.measures[t.from]?.number : `${score.measures[t.from]?.number}–${score.measures[t.to]?.number}`));
  const more = others.length ? `also tricky: bar${others.length > 1 || others[0]?.includes('–') ? 's' : ''} ${others.join(', ')}` : '';
  return [map.key.name, `${map.time.beats}/${map.time.beatType}`, hardest, more].filter(Boolean).join(' · ');
}

export function stepWords(step: Step, score: Score, hands: HandChoice): string {
  // A step for one hand (the trail's hands separately) says so, whatever the part being learnt.
  hands = step.hands ?? hands;
  if (step.activity === 'showme') return `Play Along with what you can: ${barsWords(score, step.bars)}, ${HANDS_TEXT[hands]}, at ${Math.round(step.speed * 100)}%`;
  if (step.activity === 'shape') return 'Shape it: a short checklist';
  if (step.activity === 'rhythm') return `Tap the rhythm, ${barsWords(score, step.bars)}, ${HANDS_TEXT[hands]}, at ${Math.round(step.speed * 100)}%`;
  const name = step.activity === 'through' ? 'Play Along' : step.activity === 'wait' ? 'Play Along at your own pace' : MODES[step.activity].name;
  const parts = [step.activity === 'listen' ? `Listen to ${barsWords(score, step.bars)}` : `${name}, ${barsWords(score, step.bars)}`];
  if (step.activity !== 'listen') parts.push(HANDS_TEXT[hands]);
  if (step.speed < 0.995) parts.push(`at ${Math.round(step.speed * 100)}%`);
  return parts.join(', ');
}

/**
 * What Carry on does next for a piece, the hands and the pupil practising now: worked out from their
 * runs, where Copy Me has got to, and what they've listened to. The piece page shows it; the practice
 * screen uses it to go straight on to the next step once one is done.
 */
export async function carryOn(library: Library, piece: PieceRecord, score: Score, hands: HandChoice) {
  const [sessions, copyState, plan, rightCopy, leftCopy] = await Promise.all([
    library.sessions(piece.id),
    library.copyState<CopyMeState>(piece.id, hands),
    library.plan(piece.id),
    library.copyState<CopyMeState>(piece.id, 'right'),
    library.copyState<CopyMeState>(piece.id, 'left'),
  ]);
  const own = library.sections(piece);
  const sections = own.length ? own : [{ index: 0, label: '1', from: 0, to: score.measures.length - 1, firstNumber: score.measures[0]?.number ?? '1', lastNumber: score.measures.at(-1)?.number ?? '1' }];
  // Copy Me learns each section once: a repeat of an earlier one is left out, as in the practice screen.
  const learnable = sections.filter((s) => s.repeatOf === undefined);
  const coachSections = learnable.length ? copyMeSections(score, sections) : sections.map((s) => ({ from: s.from, to: s.to }));
  // As the practice screen does: bars where the hands copied have nothing to play are left out.
  const coach = copyState ? new CopyMeCoach({ sections: coachSections, silent: silentBars(score, hands === 'both' ? ['right', 'left'] : [hands]) }, copyState) : null;
  const progressOf = (state: CopyMeState | undefined, hand: Hand) => {
    if (!state) return undefined;
    const c = new CopyMeCoach({ sections: coachSections, silent: silentBars(score, [hand]) }, state);
    return { from: c.chunk.from, to: c.chunk.to, speed: c.speed, finished: c.finished };
  };
  const copy = coach ? { from: coach.chunk.from, to: coach.chunk.to, speed: coach.speed, finished: coach.finished } : undefined;
  // Each hand's own Copy Me, for learning the hands separately (when the part is both hands).
  const handCopy = hands === 'both' ? { right: progressOf(rightCopy, 'right'), left: progressOf(leftCopy, 'left') } : undefined;
  const style = plan.style ?? 'traditional';
  const trail: TrailInput | null =
    style === 'traditional'
      ? { sections, ...pieceStructure(score, sections), sessions, hands, listened: plan.listened, copy, started: plan.started, showMe: plan.showMe, shaped: plan.shaped, rhythm: plan.rhythm, ...(handCopy ? { handCopy } : {}), barNumber: (i) => score.measures[i]?.number ?? String(i + 1) }
      : null;
  const step = trail ? trailStep(trail) : nextStep({ style, sections, sessions, hands, listened: plan.listened, copy, started: plan.started, showMe: plan.showMe });
  const stages = trail ? trailStages(trail) : null;
  return { step, stages, phrases: trail?.phrases ?? null, sessions, sections, coach, plan, fresh: !sessions.some((run) => run.hands === hands) && !copyState && !plan.listened.length };
}

/**
 * The page a piece opens on: one big button that says exactly what happens next (Carry on), Play it
 * through, and the four activities to dip into, whatever the learning style.
 */
export class PiecePage {
  private piece: PieceRecord | null = null;
  private score: Score | null = null;
  private sections: Section[] = [];
  private plan: PiecePlan = { listened: [] };
  private hands: HandChoice = 'right';
  private next: Step | null = null;
  private sessions: Session[] = [];
  private loadId = 0;

  constructor(private readonly host: PiecePageHost) {
    $('ppCarry').addEventListener('click', () => this.go(this.next));
    $('ppThrough').addEventListener('click', () => this.go(playThrough()));
    $('ppOffer').addEventListener('click', () => this.go(this.next?.offer ?? null));
    // A section (or a phrase on the trail): tap to practise it in Play Along, as in Yousician.
    $('ppProgress').addEventListener('click', (e) => {
      const part = (e.target as Element).closest<HTMLButtonElement>('button.ppPart');
      if (part) this.go(this.partStep(Number(part.dataset.from), Number(part.dataset.to), part.dataset.section ? Number(part.dataset.section) : undefined));
    });
    $('ppCards').addEventListener('click', (e) => {
      const card = (e.target as Element).closest<HTMLButtonElement>('button[data-mode]');
      if (card) this.go(this.activityStep(card.dataset.mode as PracticeMode));
    });
    $('ppStyleAsk').addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-style]');
      if (button) void this.chooseStyle(button.dataset.style as LearningStyle);
    });
    $('ppStartedAsk').addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-started]');
      if (button) void this.answerStarted(button.dataset.started as Started);
    });
    $('ppOptionsButton').addEventListener('click', () => this.openOptions());
    $('ppCardButton').addEventListener('click', () => {
      if (this.score) openCard(cardFor(this.score, this.sections), this.style);
    });
    $('shapeList').addEventListener('change', () => {
      $<HTMLButtonElement>('shapeDone').disabled = [...document.querySelectorAll<HTMLInputElement>('#shapeList input')].some((c) => !c.checked);
    });
    $('shapeDone').addEventListener('click', async () => {
      $<HTMLDialogElement>('shapeSheet').close();
      if (!this.piece) return;
      this.plan = await this.library.savePlan(this.piece.id, { shaped: true });
      await this.render();
    });
    $('shapeSheet').addEventListener('click', (e) => {
      if ((e.target as Element).closest('[data-close]')) $<HTMLDialogElement>('shapeSheet').close();
    });
    $('ppOptions').addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-style], button[data-hands]');
      if (button?.dataset.style) void this.chooseStyle(button.dataset.style as LearningStyle);
      if (button?.dataset.hands) void this.chooseHands(button.dataset.hands as HandChoice);
      if ((e.target as Element).closest('[data-close]')) $<HTMLDialogElement>('ppOptions').close();
    });
  }

  async open(piece: PieceRecord): Promise<void> {
    const id = ++this.loadId;
    this.piece = piece;
    $('ppTitle').textContent = piece.title;
    $('ppCarryNext').textContent = '';
    try {
      this.score = loadScore(piece.data);
    } catch {
      this.score = null;
    }
    this.sections = this.library.sections(piece);
    const [settings, plan] = await Promise.all([this.library.settings(piece.id), this.library.plan(piece.id)]);
    if (id !== this.loadId) return;
    this.hands = settings.part ?? 'both';
    this.plan = plan;
    await this.render();
  }

  private get library() {
    return this.host.library;
  }

  private get style(): LearningStyle {
    return this.plan.style ?? 'traditional';
  }

  private async render() {
    const piece = this.piece;
    const score = this.score;
    if (!piece || !score) return;
    const id = this.loadId;
    const { step, stages, phrases, sessions, sections, coach, fresh } = await carryOn(this.library, piece, score, this.hands);
    if (id !== this.loadId) return;
    this.next = step;
    this.sessions = sessions;

    $('ppSub').textContent = [piece.composer, `Learning: ${STYLE_NAMES[this.style].name}`, HANDS_TEXT[this.hands]].filter(Boolean).join(' · ');
    $('ppMap').textContent = mapWords(score);
    $('ppStyleAsk').hidden = !!this.plan.style;
    // Traditional, nothing done yet: ask whether they've started learning it before the trail begins.
    const ask = this.style === 'traditional' && !!this.plan.style && !this.plan.started && fresh;
    $('ppStartedAsk').hidden = !ask;
    $('ppCarry').hidden = !this.plan.style || ask;
    // Casual is one way through, as in Yousician: Carry on is the whole piece already, so no separate Play Along.
    $('ppThrough').hidden = this.style === 'casual';
    // Nothing done on the piece yet: the big button starts learning it.
    $('ppCarryName').textContent = fresh ? '▶ Start learning' : '▶ Carry on';
    $('ppCarryNext').textContent = `${fresh ? 'First' : 'Next'}: ${stepWords(this.next, score, this.hands)}`;
    $('ppWhy').textContent = this.next.why;
    // Casual: Copy Me on a tricky section, for the pupil to choose. (A tricky section to play is marked in the stars.)
    const offer = this.next.offer?.activity === 'copy' ? this.next.offer : undefined;
    $('ppOffer').hidden = !offer || $('ppCarry').hidden;
    $('ppOfferWhy').textContent = offer?.why ?? '';
    $('ppOfferWhat').textContent = offer ? stepWords(offer, score, this.hands) : '';
    const marked = this.next.activity !== 'listen';
    $('ppNotMarked').hidden = !marked || this.host.judging();

    // Progress: best stars in each section, and bars learnt in Copy Me.
    const progress = sectionProgress(sessions, sections, this.hands);
    const learnt = coach ? coach.progress : null;
    // Traditional: where each phrase is on the trail. Casual: stars for each section.
    const trail =
      stages && phrases && !fresh
        ? `<ul class="ppTrail">${phrases
            .map((p, i) => {
              // The phrase being worked on says where it's at; later ones aren't started yet.
              const first = stages.findIndex((x) => x !== 'done');
              const stage = stages[i]!;
              const words = stage === 'done' ? '✓' : i === first ? STAGE_WORDS[stage] : '·';
              return `<li${i === first ? ' class="now"' : ''}><button type="button" class="ppPart" data-from="${p.from}" data-to="${p.to}" data-section="${p.sections[0] ?? ''}" aria-label="Practise bars ${esc(score.measures[p.from]?.number ?? '')} to ${esc(score.measures[p.to]?.number ?? '')} in Play Along"><b>Bars ${esc(score.measures[p.from]?.number ?? '')}–${esc(score.measures[p.to]?.number ?? '')}</b><span>${words}</span></button></li>`;
            })
            .join('')}<li class="muted">then Shape it${this.plan.shaped ? ' ✓' : ''} · Up to speed with the band</li></ul>`
        : '';
    // Casual: the section the last run found hardest is marked tricky (a tap practises it), in place of a button.
    const tricky = this.next.offer?.activity === 'along' ? this.next.offer.section : undefined;
    $('ppProgress').innerHTML =
      (trail ||
        `<ul>${progress
          .map(
            (p) =>
              `<li><button type="button" class="ppPart${p.section.index === tricky ? ' tricky' : ''}" data-from="${p.section.from}" data-to="${p.section.to}" data-section="${p.section.index}" aria-label="Practise ${esc(sectionName(p.section))} in Play Along"><b>${esc(sectionName(p.section))}</b>${p.section.index === tricky ? '<em>tricky</em>' : ''}${stars(p.best, !!p.flawless)}</button></li>`,
          )
          .join('')}</ul>`) +
      (learnt ? `<span class="muted">${learnt.learnt} of ${learnt.total} bars copied</span>` : '');

    const name = this.host.pupilName();
    $('ppCards').innerHTML = MODE_ORDER.map((mode) => {
      const info = MODES[mode];
      return `<li><button type="button" class="ppCard" data-mode="${mode}"><span class="modeIcon" aria-hidden="true">${info.icon}</span><span><b>${esc(info.name)}</b><span class="muted">${esc(modeLine(mode, name))}</span></span></button></li>`;
    }).join('');
  }

  /**
   * A section or phrase the pupil tapped: Play Along on just those bars, at the speed it was last played in time
   * (on its own or in a whole run), else Casual's 75% or the trail's 60%.
   */
  private partStep(from: number, to: number, section?: number): Step {
    const covers = (run: Session) =>
      run.hands === this.hands && run.mode === 'along' && !run.perform && (run.loopBars === null || (run.loopBars[0] <= from && run.loopBars[1] >= to));
    const last = this.sessions.filter(covers).at(-1);
    const speed = last ? last.speed : this.style === 'casual' ? 0.75 : 0.6;
    const one = this.score?.measures[from]?.number;
    const two = this.score?.measures[to]?.number;
    return { activity: 'along', bars: [from, to], speed, section, why: from === to ? `Bar ${one} on its own` : `Bars ${one}–${two} on their own` };
  }

  /** One of the four activities, on the bars Carry on is working on (or from the start). */
  private activityStep(mode: PracticeMode): Step {
    const section = this.next?.section !== undefined ? this.sections[this.next.section] : this.sections[0];
    // Listen plays the whole piece from the start, with no loop; the others work on Carry on's section.
    const bars: [number, number] | null = section && mode !== 'listen' ? [section.from, section.to] : null;
    const speed = mode === 'along' && this.next?.activity === 'along' ? this.next.speed : mode === 'copy' ? 0.6 : 1;
    return { activity: mode, bars, speed, section: section?.index, why: '' };
  }

  private go(step: Step | null) {
    if (!step || !this.piece) return;
    if (step.activity === 'shape') return this.openShape();
    this.host.start(this.piece, step);
  }

  /** Shape it: a checklist from the piece's own markings, ticked by the pupil (or a grown-up). */
  private openShape() {
    const score = this.score;
    if (!score) return;
    $('shapeList').innerHTML = shapeItems(score)
      .map((item) => `<li><label><input type="checkbox">${esc(item)}</label></li>`)
      .join('');
    $<HTMLButtonElement>('shapeDone').disabled = true;
    $<HTMLDialogElement>('shapeSheet').showModal();
  }

  private async chooseStyle(style: LearningStyle) {
    if (!this.piece) return;
    this.plan = await this.library.savePlan(this.piece.id, { style });
    this.showOptions();
    await this.render();
  }

  /** "Have you started learning this?" Started already: Show me is played with both hands. */
  private async answerStarted(started: Started) {
    if (!this.piece) return;
    this.plan = await this.library.savePlan(this.piece.id, { started });
    if (started !== 'no' && this.hands !== 'both') {
      this.hands = 'both';
      await this.library.saveSettings(this.piece.id, { part: 'both', youPlay: 'both' });
    }
    await this.render();
  }

  private async chooseHands(hands: HandChoice) {
    if (!this.piece) return;
    this.hands = hands;
    await this.library.saveSettings(this.piece.id, { part: hands, youPlay: hands });
    this.showOptions();
    await this.render();
  }

  private openOptions() {
    this.showOptions();
    const dialog = $<HTMLDialogElement>('ppOptions');
    if (!dialog.open) dialog.showModal();
  }

  private showOptions() {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#ppOptions button[data-style]')) b.setAttribute('aria-pressed', String(b.dataset.style === this.style));
    for (const b of document.querySelectorAll<HTMLButtonElement>('#ppOptions button[data-hands]')) b.setAttribute('aria-pressed', String(b.dataset.hands === this.hands));
  }
}
