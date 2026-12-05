import type { Hand, Score } from '@pianomg/score-model';
import type { PracticePlayer } from '@pianomg/practice-player';
import { FlowScorer, flowReport, playerTimeline, type HeardNote, type Timeline } from '@pianomg/performance-matcher';
import type { CopyMeCoach, CopyOutcome } from '@pianomg/practice-coach';

/** What a Copy me session needs from the practice screen. */
export interface CopyMeHost {
  player: PracticePlayer;
  score: Score;
  /** The hands the pupil plays. */
  learner: Hand[];
  coach: CopyMeCoach;
  /** The pupil's name, or null. */
  name(): string | null;
  say(text: string, tone: '' | 'good' | 'bad' | 'meh'): void;
  /** Keep the coach's state, so it carries on next time. */
  save(): void;
  /** Show where the pupil has got to. */
  show(): void;
}

type Phase = 'idle' | 'example' | 'try' | 'between';

/** Seconds to wait after the pupil's loop for a late last note, before marking it. */
const LATE_NOTES = 0.35;
/** Seconds between turns: a breath after another go, longer after moving on, to read the message. */
const PAUSE_AGAIN = 0.5;
const PAUSE_NEW = 2;
/** Beats counted down at the end of PianOMG's loop: 3, 2, 1, then the pupil comes in. */
const COUNT_BEATS = 3;

const barsName = (score: Score, from: number, to: number) => {
  const n = (i: number) => score.measures[i]?.number ?? String(i + 1);
  return from === to ? `bar ${n(from)}` : `bars ${n(from)}–${n(to)}`;
};

/**
 * Copy me, as alternating loops of the same bars. "PianOMG plays": the app plays the pupil's part and
 * the other hand. Straight on, "Tom plays": the app plays only the other hand and a click, while the
 * pupil plays their part, marked like Play in time. The last beats of PianOMG's loop count the pupil
 * in: 3, 2, 1. Two good loops in a row (90% or more) move on; the coach (package 18) decides the rest.
 */
export class CopyMeSession {
  private phase: Phase = 'idle';
  private scorer: FlowScorer | null = null;
  private timer = 0;
  private raf = 0;
  private unhook: Array<() => void> = [];
  /** The pupil's loop has begun (the music has gone round, not just been told it will). */
  private started = false;
  private lastPos = 0;
  /** When the pupil's loop ended (page clock, seconds), so a late last note is still placed at the loop's end. */
  private endedAt: number | null = null;
  private clickOn = false;

  constructor(private readonly host: CopyMeHost) {
    const { player } = host;
    this.unhook.push(
      player.on('loop', () => {
        if (this.phase === 'example') this.beginTry();
      }),
      player.on('statechange', (state) => {
        if (state === 'ended' && this.phase === 'try') this.endTry();
        // Paused by hand: the turn stops; Play starts it again with PianOMG's loop.
        if (state === 'paused' && (this.phase === 'example' || this.phase === 'try')) this.halt();
      }),
    );
    const tick = () => {
      this.frame();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** True while the pupil is playing their loop. */
  get trying(): boolean {
    return this.phase === 'try';
  }

  get active(): boolean {
    return this.phase !== 'idle';
  }

  private get who(): string {
    const name = this.host.name()?.trim();
    return name ? `${name} plays` : 'You play';
  }

  /** Start a turn: PianOMG's loop, then the pupil's. */
  startTurn(): void {
    const { player, coach, score } = this.host;
    window.clearTimeout(this.timer);
    if (coach.finished) {
      this.banner(null);
      this.host.say('You’ve learnt the whole piece! Tap a bar to go over a section again.', 'good');
      return;
    }
    const chunk = coach.chunk;
    player.pause();
    player.holdAt(null);
    player.setStopAtLoopEnd(false);
    player.setLoopCountIn(0);
    player.setCountIn(0);
    player.setLoopBars(chunk.from, chunk.to);
    player.setSpeed(coach.speed);
    player.seekToBar(chunk.from);
    this.setHands('example');
    this.phase = 'example';
    this.started = false;
    this.endedAt = null;
    this.host.show();
    this.banner('PianOMG plays', 'app');
    this.host.say(`Listen to ${barsName(score, chunk.from, chunk.to)}${chunk.kind === 'section' ? ', the whole section' : ''}. Then it’s your turn.`, '');
    player.play();
  }

  /** Stop where it is: Pause, or leaving Copy me. */
  stop(): void {
    this.halt();
    this.host.player.pause();
  }

  /** Skip these bars and start the next. */
  skip(): void {
    this.stop();
    this.host.coach.next();
    this.host.save();
    this.startTurn();
  }

  heard(note: HeardNote): void {
    if (this.phase !== 'try' || note.type !== 'on') return;
    this.scorer?.heard(note);
  }

  dispose(): void {
    this.halt();
    cancelAnimationFrame(this.raf);
    for (const off of this.unhook) off();
    this.unhook = [];
  }

  private halt() {
    window.clearTimeout(this.timer);
    this.phase = 'idle';
    this.scorer = null;
    this.banner(null);
  }

  /** Each frame: the count-in at the end of PianOMG's loop, and the misses in the pupil's. */
  private frame() {
    const { player } = this.host;
    const loop = player.loop;
    if (!loop || !player.isPlaying) return;
    const at = player.position;
    if (this.phase === 'example') {
      const m = this.host.score.measures.find((x) => x.start <= loop.end - 1e-6 && x.start + x.duration >= loop.end - 1e-6);
      const step = 4 / (m?.timeSignature.beatType ?? 4);
      const beats = Math.min(COUNT_BEATS, (m?.timeSignature.beats ?? 4) - 1 || 1);
      const left = (loop.end - at) / step;
      // The click starts a moment before the count, so the scheduler has it in time.
      if (!this.clickOn && left <= beats + 0.6) {
        this.clickOn = true;
        player.setMetronome(true);
      }
      if (left <= beats + 1e-6) this.banner(`${this.who} in`, 'pupil', String(Math.max(1, Math.ceil(left - 1e-6))));
    } else if (this.phase === 'try') {
      if (!this.started && at < this.lastPos - 1e-6) {
        this.started = true;
        this.banner(this.who, 'pupil');
      }
      if (this.started && this.scorer && player.state === 'playing') this.scorer.update(at);
    }
    this.lastPos = at;
  }

  /** PianOMG's loop plays everything; the pupil's loop leaves their part out, with a click. */
  private setHands(phase: 'example' | 'try') {
    const { player, learner } = this.host;
    for (const hand of ['right', 'left'] as const) player.setHandMuted(hand, phase === 'try' && learner.includes(hand));
    this.clickOn = phase === 'try';
    player.setMetronome(phase === 'try');
  }

  private beginTry() {
    const { player, score, learner } = this.host;
    this.phase = 'try';
    this.started = false;
    this.lastPos = player.position;
    this.setHands('try');
    // The pupil's loop is the last of the turn: the music ends at its end, to mark it.
    player.setStopAtLoopEnd(true);
    this.scorer = new FlowScorer(score, this.timeline(), { hands: learner });
  }

  /**
   * Where a note heard at a time falls. The player says the loop is going round a moment before it is
   * heard, so a note played just before the pupil's first beat belongs at the loop's start; once the loop
   * has ended, a late last note belongs just after its end.
   */
  private timeline(): Timeline {
    const { player } = this.host;
    const base = playerTimeline(player);
    return {
      secondsPerBeat: () => base.secondsPerBeat(),
      beatAt: (time) => {
        const loop = player.loop;
        if (!loop) return base.beatAt(time);
        if (this.endedAt !== null) return loop.end - (this.endedAt - time) / base.secondsPerBeat();
        const beat = base.beatAt(time);
        return !this.started && beat > loop.start + (loop.end - loop.start) / 2 ? beat - (loop.end - loop.start) : beat;
      },
    };
  }

  private endTry() {
    const { player } = this.host;
    this.endedAt = performance.now() / 1000;
    player.setStopAtLoopEnd(false);
    player.setMetronome(false);
    this.banner(null);
    // A moment for a late last note, then mark the loop.
    this.timer = window.setTimeout(() => this.mark(), LATE_NOTES * 1000);
  }

  private mark() {
    const { score, coach } = this.host;
    const scorer = this.scorer;
    if (this.phase !== 'try' || !scorer) return;
    const chunk = coach.chunk;
    scorer.finish();
    const mine = scorer.results.filter((r) => r.measureIndex >= chunk.from && r.measureIndex <= chunk.to);
    const report = flowReport(score, mine);
    const outcome = coach.record({ score: mine.length ? report.overall : 0 });
    this.scorer = null;
    this.phase = 'between';
    this.host.save();
    this.host.show();
    this.tell(outcome);
    if (outcome.kind === 'finished') {
      this.phase = 'idle';
      return;
    }
    const pause = outcome.kind === 'again' ? PAUSE_AGAIN : PAUSE_NEW;
    this.timer = window.setTimeout(() => {
      if (this.phase === 'between') this.startTurn();
    }, pause * 1000);
  }

  private tell(o: CopyOutcome) {
    const { score, coach } = this.host;
    const pct = (s: number) => `${Math.round(s * 100)}%`;
    const { needed } = coach.tries;
    switch (o.kind) {
      case 'again':
        return this.host.say(o.good > 0 ? `${o.tryScore}%. Great! ${needed - o.good} more like that.` : `${o.tryScore}%. Listen again, then have another go.`, o.good > 0 ? 'good' : 'meh');
      case 'slower':
        return this.host.say(`${o.tryScore}%. Let’s slow down to ${pct(o.speed)}.`, 'meh');
      case 'passed':
        return this.host.say(`Got it! Next: ${barsName(score, o.next.from, o.next.to)}${o.next.kind === 'section' ? ', the whole section' : ''}, at ${pct(o.speed)}.`, 'good');
      case 'finished':
        return this.host.say('You’ve learnt the whole piece!', 'good');
    }
  }

  /** The big "PianOMG plays" / "Tom plays" sign above the music, with the count-in. Null hides it. */
  private banner(text: string | null, who: 'app' | 'pupil' = 'app', count = '') {
    const box = document.getElementById('turnBanner');
    if (!box) return;
    box.hidden = text === null;
    // The sign takes the message line's place while it shows.
    const line = document.getElementById('feedback');
    if (line) line.hidden = text !== null;
    if (text === null) return;
    box.dataset.who = who;
    const words = document.getElementById('turnWho')!;
    const num = document.getElementById('turnCount')!;
    if (words.textContent !== text) words.textContent = text;
    if (num.textContent !== count) num.textContent = count;
    num.hidden = !count;
  }
}
