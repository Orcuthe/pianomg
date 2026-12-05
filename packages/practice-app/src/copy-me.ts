import type { Hand, Score } from '@pianomg/score-model';
import type { PracticePlayer } from '@pianomg/practice-player';
import { FlowScorer, flowReport, playerTimeline, type HeardNote, type NoteResult } from '@pianomg/performance-matcher';
import type { CopyMeCoach, CopyOutcome } from '@pianomg/practice-coach';
import { noteName } from './ui.js';

/** What a Copy me session needs from the practice screen. */
export interface CopyMeHost {
  player: PracticePlayer;
  score: Score;
  /** The hands the pupil plays. */
  learner: Hand[];
  coach: CopyMeCoach;
  say(text: string, tone: '' | 'good' | 'bad' | 'meh'): void;
  /** Keep the coach's state, so it carries on next time. */
  save(): void;
  /** Show where the pupil has got to, and whether to offer the section again faster. */
  show(): void;
}

type Phase = 'idle' | 'example' | 'try' | 'between';

/** Seconds between the end of a try and the next turn, to read how it went. */
const PAUSE_AFTER_TRY = 2.2;

const barsName = (score: Score, from: number, to: number) => {
  const n = (i: number) => score.measures[i]?.number ?? String(i + 1);
  return from === to ? `bar ${n(from)}` : `bars ${n(from)}–${n(to)}`;
};

/**
 * Copy me, one turn at a time: the app plays the chunk in the pupil's part, counts in a bar, and the
 * pupil plays it back while the app plays the other hand and the click. The try is marked like Play in
 * time, and the coach (package 18) decides what comes next. Turns follow on by themselves until Pause.
 */
export class CopyMeSession {
  private phase: Phase = 'idle';
  private scorer: FlowScorer | null = null;
  private timer = 0;
  private raf = 0;
  private unhook: Array<() => void> = [];
  /** The note the music waits on in this try, until it is played. */
  private waitNote: { id: string; midi: number; beat: number } | null = null;
  /**
   * The try's lead-in has begun. The player says the loop is coming round a moment before the example's
   * end is heard, so until then its position is still in the example and nothing may be marked missed.
   */
  private ledIn = false;

  constructor(private readonly host: CopyMeHost) {
    const { player } = host;
    this.unhook.push(
      player.on('loop', () => {
        if (this.phase === 'example') this.beginTry();
      }),
      player.on('statechange', (state) => {
        if (state === 'counting-in' && this.phase === 'try') this.ledIn = true;
        if (state === 'ended' && this.phase === 'try') this.endTry();
        // Paused by hand: the turn stops; Play starts it again from the example.
        if (state === 'paused' && (this.phase === 'example' || this.phase === 'try')) this.phase = 'idle';
      }),
    );
    const tick = () => {
      if (this.phase === 'try' && this.ledIn && this.scorer && player.state === 'playing') {
        this.scorer.update(player.position);
        if (this.waitNote && player.waiting) this.host.say(`Take your time: play ${noteName(this.waitNote.midi)}.`, '');
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** True while the pupil is playing their try. */
  get trying(): boolean {
    return this.phase === 'try';
  }

  get active(): boolean {
    return this.phase !== 'idle';
  }

  /** Start a turn: the example, then the pupil's try. */
  startTurn(): void {
    const { player, coach, score } = this.host;
    window.clearTimeout(this.timer);
    if (coach.finished) {
      this.host.say('You’ve learnt the whole piece! Pick a section in ★ to go over it again.', 'good');
      return;
    }
    const chunk = coach.chunk;
    player.pause();
    player.holdAt(null);
    player.setStopAtLoopEnd(false);
    player.setLoopBars(chunk.from, chunk.to);
    player.setSpeed(coach.speed);
    player.seekToBar(chunk.from);
    this.setHands('example');
    this.phase = 'example';
    this.host.show();
    this.host.say(`Listen: ${barsName(score, chunk.from, chunk.to)}.`, '');
    player.play();
  }

  /** Stop where it is: Pause, or leaving Copy me. */
  stop(): void {
    window.clearTimeout(this.timer);
    this.phase = 'idle';
    this.host.player.pause();
  }

  /** Skip this chunk and start the next. */
  skip(): void {
    this.stop();
    this.host.coach.next();
    this.host.save();
    this.startTurn();
  }

  /** After a section is passed below full speed: again, a step faster, or on to the next section. */
  choose(faster: boolean): void {
    if (faster) this.host.coach.faster();
    else this.host.coach.next();
    this.host.save();
    this.startTurn();
  }

  heard(note: HeardNote): void {
    if (this.phase !== 'try' || !this.ledIn || note.type !== 'on') return;
    this.scorer?.heard(note);
    if (this.waitNote && note.midi === this.waitNote.midi) {
      this.waitNote = null;
      this.host.player.holdAt(null);
      this.host.say('Yes! Carry on.', 'good');
    }
  }

  dispose(): void {
    window.clearTimeout(this.timer);
    cancelAnimationFrame(this.raf);
    for (const off of this.unhook) off();
    this.unhook = [];
    this.phase = 'idle';
  }

  /** The example plays the pupil's part on its own; the try plays everything else, with the click. */
  private setHands(phase: 'example' | 'try') {
    const { player, learner } = this.host;
    for (const hand of ['right', 'left'] as const) {
      const mine = learner.includes(hand);
      player.setHandMuted(hand, phase === 'example' ? !mine : mine);
    }
    player.setMetronome(phase === 'try');
  }

  private beginTry() {
    const { player, score, learner, coach } = this.host;
    this.phase = 'try';
    this.ledIn = false;
    this.setHands('try');
    // This pass is the last: the music ends at the end of the chunk.
    player.setStopAtLoopEnd(true);
    this.scorer = new FlowScorer(score, playerTimeline(player), { hands: learner });
    const wait = coach.waitOn
      .map((id) => score.notes.find((n) => n.id === id))
      .filter((n) => n !== undefined)
      .sort((a, b) => a.start - b.start)[0];
    this.waitNote = wait ? { id: wait.id, midi: wait.pitch.midi, beat: wait.start } : null;
    if (this.waitNote) player.holdAt(this.waitNote.beat);
    this.host.say(this.waitNote ? `Your turn. I’ll wait for you on the ${noteName(this.waitNote.midi)}.` : 'Your turn!', '');
  }

  private endTry() {
    const { player, score, coach } = this.host;
    const scorer = this.scorer;
    const chunk = coach.chunk;
    this.phase = 'between';
    player.holdAt(null);
    player.setStopAtLoopEnd(false);
    if (!scorer) return;
    scorer.finish();
    const mine = scorer.results.filter((r) => r.measureIndex >= chunk.from && r.measureIndex <= chunk.to);
    const report = flowReport(score, mine);
    const outcome = coach.record({ score: mine.length ? report.overall : 0, troubleNotes: this.troubles(mine) });
    this.scorer = null;
    this.host.save();
    this.host.show();
    this.tell(outcome);
    if (outcome.kind === 'finished' || (outcome.kind === 'section' && outcome.canGoFaster)) {
      this.phase = 'idle';
      return;
    }
    if (outcome.kind === 'section') coach.next();
    this.timer = window.setTimeout(() => {
      if (this.phase === 'between') this.startTurn();
    }, PAUSE_AFTER_TRY * 1000);
  }

  /** Notes that went wrong: missed ones, and the due note nearest each wrong one. */
  private troubles(results: NoteResult[]): string[] {
    const ids = new Set<string>();
    for (const r of results) if (r.grade === 'missed' && r.noteId) ids.add(r.noteId);
    const { score, learner, coach } = this.host;
    const chunk = coach.chunk;
    const due = score.notes.filter((n) => learner.includes(n.hand) && n.measureIndex >= chunk.from && n.measureIndex <= chunk.to);
    for (const r of results) {
      if (r.grade !== 'wrong' || !due.length) continue;
      const near = due.reduce((best, n) => (Math.abs(n.start - r.beat) < Math.abs(best.start - r.beat) ? n : best));
      ids.add(near.id);
    }
    return [...ids];
  }

  private tell(o: CopyOutcome) {
    const { score, coach } = this.host;
    const pct = (s: number) => `${Math.round(s * 100)}%`;
    switch (o.kind) {
      case 'again':
        return this.host.say(o.good > 0 ? `${o.tryScore}%. Good! One more like that.` : `${o.tryScore}%. Again!`, o.good > 0 ? 'good' : 'meh');
      case 'slower':
        return this.host.say(`${o.tryScore}%. Let’s slow down to ${pct(o.speed)} speed.`, 'meh');
      case 'wait':
        return this.host.say(`${o.tryScore}%. This time I’ll wait for you on the tricky note.`, 'meh');
      case 'passed':
        return this.host.say(`Got it! Next: ${barsName(score, o.next.from, o.next.to)}.`, 'good');
      case 'section':
        return this.host.say(o.canGoFaster ? `Section learnt at ${pct(coach.speed)} speed! Again a bit faster, or on to the next?` : 'Section learnt! On to the next.', 'good');
      case 'finished':
        return this.host.say('You’ve learnt the whole piece!', 'good');
    }
  }
}
