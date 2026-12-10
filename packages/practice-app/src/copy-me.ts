import type { Hand, Score } from '@pianomg/score-model';
import type { PracticePlayer } from '@pianomg/practice-player';
import { scoreWord } from './score-words.js';
import { moreToGo, times } from './modes.js';
import { FlowScorer, flowReport, playerTimeline, type HeardNote, type NoteResult, type Timeline } from '@pianomg/performance-matcher';
import type { Chunk, CopyMeCoach, CopyOutcome } from '@pianomg/practice-coach';

/** What a Copy Me session needs from the practice screen. */
export interface CopyMeHost {
  player: PracticePlayer;
  score: Score;
  /** The hands the pupil plays. */
  learner: Hand[];
  coach: CopyMeCoach;
  /**
   * "Wait for Me" in the pupil's turn: the music eases to a stop a little after a note they haven't played, and
   * waits. A note it had to wait for counts as late, so passing still needs the notes in time.
   */
  waits?: () => boolean;
  /** The pupil's name, or null. */
  name(): string | null;
  say(text: string, tone: '' | 'good' | 'bad' | 'meh'): void;
  /** " (92%)" when percentages are shown (for grown-ups), else nothing. */
  percent?(score: number): string;
  /**
   * Bars passed that move Copy Me on. Return true when that finishes what the pupil came to do (such as
   * a section Carry on chose): Copy Me then stops there, and the app offers what's next.
   */
  passed?(chunk: Chunk, outcome: CopyOutcome): boolean;
  /** Show a try's result big over the music for a moment. */
  badge?(big: string, small: string, tone: 'good' | 'meh' | 'bad'): void;
  /** Keep the coach's state, so it carries on next time. */
  save(): void;
  /** Show where the pupil has got to. */
  show(): void;
  /** Resolves once the screen is ready for the music to start (the sheet music redrawn for the new bars). */
  ready?(): Promise<void>;
  /** Each of the pupil's notes as it is judged, to show on the music. */
  result?(r: NoteResult): void;
  /** A long note settled: held long enough, or let go too soon (`r.hold`). */
  held?(r: NoteResult): void;
  /** The pupil's turn is starting: clear the last one's marks. */
  newTry?(): void;
  /**
   * Nothing at all was heard in the pupil's turn (not marked: it may be the piano, not the pupil).
   * `stopped`: two turns in a row, so Copy Me has stopped.
   */
  silent?(stopped: boolean): void;
}

/** Silent turns in a row before Copy Me stops and says it can't hear. */
const SILENT_TURNS = 2;
/** Waiting for the pupil's first note of a turn this long (seconds) with nothing heard: stop and say so. */
const SILENT_WAIT = 4;

/**
 * - example: PianOMG's loop.
 * - try: the pupil's loop.
 * - judging: the pupil's loop has ended and a bar of clicks leads back round; marking, in time.
 * - between: stopped, to move on or slow down, until the next turn starts.
 */
type Phase = 'idle' | 'example' | 'try' | 'judging' | 'between';

/** Seconds to wait after the pupil's loop for a late last note, before marking it. */
const LATE_NOTES = 0.35;
/** Seconds before the end of the pupil's loop to decide whether it stops there (it must be before the player schedules going round). */
const DECIDE_SECONDS = 0.6;
/** Seconds before starting again after slowing down, or after moving on (to read the message). */
const PAUSE_SLOWER = 1;
const PAUSE_NEW = 2;
/** Beats counted down at the end of PianOMG's loop: 3, 2, 1, then the pupil comes in. */
const COUNT_BEATS = 3;

const barsName = (score: Score, from: number, to: number) => {
  const n = (i: number) => score.measures[i]?.number ?? String(i + 1);
  return from === to ? `bar ${n(from)}` : `bars ${n(from)}–${n(to)}`;
};

/**
 * Copy Me, as alternating loops of the same bars. "PianOMG plays": the app plays the pupil's part and
 * the other hand. Straight on, "Tom plays": the app plays only the other hand and a click, while the
 * pupil plays their part, marked like Play Along. The last beats of PianOMG's loop count the pupil
 * in: 3, 2, 1. After the pupil's loop a bar of clicks leads back round to PianOMG's, so another go
 * keeps the beat. Moving on or slowing down stops and starts afresh, after a bar of clicks.
 * Two good loops in a row (90% or more) move on; the coach (package 18) decides the rest.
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
  /** Sign changes waiting for the sound to reach the speaker. */
  private signs = new Set<number>();
  /** The last sign asked for, so a sign asked for every frame is only passed on when it changes. */
  private lastSign = '';
  /** Another go: say "PianOMG plays" once the clicks have led round to its loop. */
  private announce = false;
  /** Counts turns, so a turn stopped before its music started doesn't start late. */
  private turn = 0;
  /** Near the end of the pupil's loop: whether it has been decided to stop there (a try that moves on) rather than go round. */
  private decided = false;
  /** The music is set to stop at the end of the pupil's loop. */
  private stopping = false;
  /** Notes heard in the pupil's turn (and just after it), and silent turns in a row. */
  private heardInTry = 0;
  private silentTurns = 0;
  /** When the music began waiting with nothing heard this turn (page clock, seconds), or null. */
  private waitingSince: number | null = null;

  constructor(private readonly host: CopyMeHost) {
    const { player } = host;
    this.unhook.push(
      player.on('loop', () => {
        if (this.phase === 'judging') this.mark();
        if (this.phase === 'example') this.beginTry();
        else if (this.phase === 'try') this.endTry();
      }),
      player.on('statechange', (state) => {
        // The pupil's loop ended where it was set to stop (it looks like it moves on): mark it, then move on.
        if (state === 'ended' && this.stopping && this.phase === 'try') {
          this.stopping = false;
          player.setStopAtLoopEnd(false);
          this.finishTry(0);
          return;
        }
        // Paused by hand (or the piece ended): the turn stops; Play starts it again with PianOMG's loop.
        if ((state === 'paused' || state === 'ended' || state === 'stopped') && (this.phase === 'example' || this.phase === 'try' || this.phase === 'judging')) this.halt();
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

  /** Start a turn afresh, after a bar of clicks: PianOMG's loop, then the pupil's, round and round until they move on. */
  startTurn(): void {
    const { player, coach, score } = this.host;
    window.clearTimeout(this.timer);
    if (coach.finished) {
      this.banner(null, 'app', '', true);
      this.host.say('You’ve learnt the whole piece! Tap a bar to go over a section again.', 'good');
      return;
    }
    const chunk = coach.chunk;
    player.pause();
    player.holdAt(null);
    player.setStopAtLoopEnd(false);
    player.setLoopCountIn(0);
    // A bar of clicks first, so PianOMG's loop starts on the beat.
    player.setCountIn(1);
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
    // Start once the sheet music shows the new bars, so redrawing it doesn't hold up the clicks and notes.
    const turn = ++this.turn;
    const ready = this.host.ready?.();
    if (!ready) return player.play();
    void ready.then(() => {
      if (turn === this.turn && this.phase === 'example' && !player.isPlaying) player.play();
    });
  }

  /** Stop where it is: Pause, or leaving Copy Me. */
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
    if (note.type === 'on' && (this.phase === 'try' || this.phase === 'judging')) this.heardInTry++;
    // A key let go: how long a long note was held (on a digital piano), through the end of the turn too.
    if (note.type === 'off') {
      if (this.phase === 'try' || this.phase === 'judging') this.scorer?.release(note);
      return;
    }
    if (this.phase !== 'try') return;
    this.scorer?.heard(note);
  }

  /** The sustain pedal: a note let go while it's down is held until it comes up. */
  pedal(down: boolean, time: number): void {
    this.scorer?.pedal(down, time);
  }

  dispose(): void {
    this.halt();
    cancelAnimationFrame(this.raf);
    for (const off of this.unhook) off();
    this.unhook = [];
  }

  private halt() {
    this.turn++;
    this.host.player.holdAt(null);
    this.waitingSince = null;
    this.stopping = false;
    this.host.player.setStopAtLoopEnd(false);
    window.clearTimeout(this.timer);
    this.host.player.setLoopCountIn(0);
    this.phase = 'idle';
    this.scorer = null;
    this.announce = false;
    this.banner(null, 'app', '', true);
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
      if (this.announce && at >= loop.start - 1e-6 && at < loop.end) {
        this.announce = false;
        this.banner('PianOMG plays', 'app');
      }
      if (left <= beats + 1e-6) this.banner(`${this.who} in`, 'pupil', String(Math.max(1, Math.ceil(left - 1e-6))));
    } else if (this.phase === 'try') {
      if (!this.started && at < this.lastPos - 1e-6) {
        this.started = true;
        this.banner(this.who, 'pupil');
      }
      if (this.started && this.scorer && player.state === 'playing') this.scorer.update(player.heardPosition);
      this.waitForPupil(at);
      // Just before the loop ends (before the player schedules going round): if the try so far would move
      // the pupil on (or slow down), stop at the end of it instead of going round into PianOMG's loop.
      const left = (loop.end - at) * (60 / Math.max(1, player.tempo.currentBpm));
      if (this.started && !this.decided && this.scorer && left <= DECIDE_SECONDS) {
        this.decided = true;
        const chunk = this.host.coach.chunk;
        const sofar = this.scorer.results.filter((r) => r.measureIndex >= chunk.from && r.measureIndex <= chunk.to);
        if (sofar.length && this.host.coach.preview(flowReport(this.host.score, sofar).overall) !== 'again') {
          this.stopping = true;
          player.setStopAtLoopEnd(true);
        }
      }
    } else if (this.phase === 'judging') {
      // The pupil's loop has been heard to the end: the sign gives way to how it went, while the clicks lead round.
      if (at < this.lastPos - 1e-6) this.banner(null);
    }
    this.lastPos = at;
  }

  /**
   * Wait for Me, in the pupil's turn: hold the music at their next note in the chunk. Waiting with nothing heard
   * at all this turn for a few seconds: perhaps the piano isn't reaching the app, so stop and say so.
   */
  private waitForPupil(at: number) {
    const { player, coach, score } = this.host;
    const scorer = this.scorer;
    if (!scorer || !this.host.waits?.()) {
      if (player.holdBeat !== null) player.holdAt(null);
      return;
    }
    const chunk = coach.chunk;
    const due = scorer.due(score.measures[chunk.from]?.start ?? 0);
    const end = (score.measures[chunk.to]?.start ?? 0) + (score.measures[chunk.to]?.duration ?? 0);
    if (!due || due.beat >= end - 1e-6 || at < (score.measures[chunk.from]?.start ?? 0) - 1e-6) player.holdAt(null);
    else player.holdAt(due.beat, Math.min(scorer.waitBuffer(), due.next === null ? Infinity : (due.next - due.beat) * 0.6));
    if (player.waiting && this.heardInTry === 0) {
      const now = performance.now() / 1000;
      this.waitingSince ??= now;
      if (now - this.waitingSince >= SILENT_WAIT) {
        this.waitingSince = null;
        this.halt();
        player.pause();
        this.host.silent?.(true);
      }
    } else this.waitingSince = null;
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
    this.decided = false;
    this.endedAt = null;
    this.lastPos = player.position;
    this.setHands('try');
    // After the pupil's loop, straight back round to PianOMG's: the pupil was counted in once, at the start.
    player.setLoopCountIn(0);
    this.heardInTry = 0;
    this.host.newTry?.();
    const scorer = new FlowScorer(score, this.timeline(), { hands: learner, waiting: () => !!this.host.waits?.() && player.waiting });
    this.scorer = scorer;
    scorer.onHold((r) => this.host.held?.(r));
    this.waitingSince = null;
    if (this.host.result) {
      const show = this.host.result;
      const chunk = this.host.coach.chunk;
      scorer.onResult((r) => {
        if (r.measureIndex >= chunk.from && r.measureIndex <= chunk.to) show(r);
      });
    }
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
        if (this.endedAt !== null) return loop.end - (this.endedAt - time + player.soundDelay()) / base.secondsPerBeat();
        const beat = base.beatAt(time);
        return !this.started && beat > loop.start + (loop.end - loop.start) / 2 ? beat - (loop.end - loop.start) : beat;
      },
    };
  }

  /** The player says the pupil's loop is about to end: it ends a moment from now, then the clicks lead round. */
  private endTry() {
    const { player } = this.host;
    const loop = player.loop;
    const spb = 60 / Math.max(1, player.tempo.currentBpm);
    const left = loop ? Math.max(0, (loop.end - player.position) * spb) : 0;
    this.finishTry(left);
  }

  /** The pupil's loop ends `left` seconds from now: mark it once a late last note has had a moment. */
  private finishTry(left: number) {
    const { player } = this.host;
    player.holdAt(null);
    this.endedAt = performance.now() / 1000 + left;
    this.phase = 'judging';
    this.lastPos = player.position;
    // PianOMG's next loop plays everything, with no clicks.
    this.setHands('example');
    // A moment for a late last note, then mark the loop.
    this.timer = window.setTimeout(() => this.mark(), (left + LATE_NOTES) * 1000);
  }

  private mark() {
    const { score, coach, player } = this.host;
    const scorer = this.scorer;
    window.clearTimeout(this.timer);
    if (this.phase !== 'judging' || !scorer) return;
    const chunk = coach.chunk;
    scorer.finish();
    // Nothing at all heard: perhaps the piano isn't reaching the app. Don't mark it (it would slow down
    // for nothing); say so, and after a second silent turn, stop.
    if (this.heardInTry === 0) {
      this.scorer = null;
      this.silentTurns++;
      const stop = this.silentTurns >= SILENT_TURNS;
      this.host.silent?.(stop);
      if (stop) {
        this.silentTurns = 0;
        this.phase = 'idle';
        player.pause();
        this.banner(null, 'app', '', true);
        return;
      }
      if (!player.isPlaying) {
        this.phase = 'between';
        this.timer = window.setTimeout(() => {
          if (this.phase === 'between') this.startTurn();
        }, PAUSE_SLOWER * 1000);
        return;
      }
      this.phase = 'example';
      this.clickOn = false;
      this.started = false;
      this.announce = true;
      return;
    }
    this.silentTurns = 0;
    const mine = scorer.results.filter((r) => r.measureIndex >= chunk.from && r.measureIndex <= chunk.to);
    const report = flowReport(score, mine);
    /** Good tries in a row before this one, to tell "so close" from a first try. */
    const before = coach.tries.good;
    const outcome = coach.record({ score: mine.length ? report.overall : 0 });
    this.scorer = null;
    this.host.save();
    this.host.show();
    // Done with what the pupil came for (such as Carry on's section): stop here; the app says what's next.
    const done = (outcome.kind === 'passed' || outcome.kind === 'finished') && !!this.host.passed?.(chunk, outcome);
    if (done) this.host.say(`Mastered! You can copy ${barsName(score, chunk.from, chunk.to)}.`, 'good');
    else this.tell(outcome, before);
    if (done) this.host.badge?.('Mastered!', '', 'good');
    else this.host.badge?.(...this.badgeFor(outcome, report, before));
    if (done) {
      this.phase = 'idle';
      player.pause();
      this.banner(null, 'app', '', true);
      return;
    }
    if (outcome.kind === 'again' && !player.isPlaying) {
      // It stopped at the end of the try (it looked like moving on), but a late note spoilt it: go again from the top.
      this.phase = 'between';
      this.timer = window.setTimeout(() => {
        if (this.phase === 'between') this.startTurn();
      }, PAUSE_SLOWER * 1000);
      return;
    }
    if (outcome.kind === 'again') {
      // Another go at the same bars and speed: the music carries on, in time, into PianOMG's loop.
      this.phase = 'example';
      this.clickOn = false;
      this.started = false;
      this.announce = true;
      return;
    }
    // Moving on or slowing down: stop, and start afresh once the message has been read.
    this.phase = 'between';
    player.pause();
    this.banner(null, 'app', '', true);
    if (outcome.kind === 'finished') {
      this.phase = 'idle';
      return;
    }
    const pause = outcome.kind === 'slower' ? PAUSE_SLOWER : PAUSE_NEW;
    this.timer = window.setTimeout(() => {
      if (this.phase === 'between') this.startTurn();
    }, pause * 1000);
  }

  /** The big word over the music after a try, and a line under it. */
  private badgeFor(o: CopyOutcome, report: { overall: number; perfect: number; notes: number }, before = 0): [string, string, 'good' | 'meh' | 'bad'] {
    const { needed } = this.host.coach.tries;
    const extra = this.host.percent?.(o.tryScore).trim() ?? '';
    const line = (text: string) => [text, extra].filter(Boolean).join(' · ');
    const allPerfect = report.notes > 0 && report.perfect === report.notes;
    switch (o.kind) {
      case 'again':
        if (o.good > 0) return [scoreWord(o.tryScore, allPerfect), line(moreToGo(needed - o.good)), 'good'];
        // A good one before, but not this: the count starts again.
        if (before > 0) return [scoreWord(o.tryScore), line(`It has to be ${times(needed)} in a row: go again`), 'meh'];
        return [scoreWord(o.tryScore), line('Listen, then have another go'), o.tryScore >= 70 ? 'meh' : 'bad'];
      case 'slower':
        return [scoreWord(o.tryScore), line('A little slower'), 'meh'];
      case 'passed':
        return ['Mastered!', line(`On to ${barsName(this.host.score, o.next.from, o.next.to)}`), 'good'];
      case 'finished':
        return ['Mastered!', line('The whole piece!'), 'good'];
    }
  }

  private tell(o: CopyOutcome, before = 0) {
    const { score, coach } = this.host;
    const pct = (s: number) => `${Math.round(s * 100)}%`;
    const { needed } = coach.tries;
    const mark = 'tryScore' in o ? (this.host.percent?.(o.tryScore) ?? '') : '';
    switch (o.kind) {
      case 'again':
        if (o.good > 0) {
          const left = needed - o.good;
          return this.host.say(`Great!${mark} ${moreToGo(left)}${left === 1 ? ' Copy it right again and you’ve got it.' : ''}`, 'good');
        }
        if (before > 0) return this.host.say(`${scoreWord(o.tryScore)}${mark} So close! It has to be right ${times(needed)} in a row, so the count starts again.`, 'meh');
        return this.host.say(`${scoreWord(o.tryScore)}${mark} Listen again, then have another go.`, 'meh');
      case 'slower':
        return this.host.say(`${scoreWord(o.tryScore)}${mark} Let’s slow down to ${pct(o.speed)}.`, 'meh');
      case 'passed':
        return this.host.say(`Got it! Next: ${barsName(score, o.next.from, o.next.to)}${o.next.kind === 'section' ? ', the whole section' : ''}, at ${pct(o.speed)}.`, 'good');
      case 'finished':
        return this.host.say('You’ve learnt the whole piece!', 'good');
    }
  }

  /**
   * The big "PianOMG plays" / "Tom plays" sign above the music, with the count-in. Null hides it at
   * once. The rest follow the music as it is heard: the speaker can be a good fraction of a second
   * behind the audio clock on phones and tablets.
   */
  private banner(text: string | null, who: 'app' | 'pupil' = 'app', count = '', now = false) {
    const key = `${text}|${who}|${count}`;
    if (key === this.lastSign && !now) return;
    this.lastSign = key;
    const delay = now ? 0 : this.host.player.soundDelay();
    if (now) {
      for (const id of this.signs) window.clearTimeout(id);
      this.signs.clear();
    }
    if (delay < 0.01) return this.sign(text, who, count);
    const id = window.setTimeout(() => {
      this.signs.delete(id);
      this.sign(text, who, count);
    }, delay * 1000);
    this.signs.add(id);
  }

  private sign(text: string | null, who: 'app' | 'pupil', count: string) {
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
    if (words.textContent !== text) {
      // "PianOMG" in the logo's two colours.
      if (text.startsWith('PianOMG')) {
        words.replaceChildren('Pian', Object.assign(document.createElement('span'), { className: 'omg', textContent: 'OMG' }), text.slice('PianOMG'.length));
      } else words.textContent = text;
    }
    if (num.textContent !== count) num.textContent = count;
    num.hidden = !count;
  }
}
