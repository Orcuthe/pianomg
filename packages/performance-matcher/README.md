# @pianomg/performance-matcher

Checks what a learner plays against the score:

- **Wait mode.** The music waits on each note or chord until it is played. Wrong notes are counted but never block.
- **Play along (Flow mode).** Notes are graded perfect, good, early, late, missed or wrong, inside timing windows that are forgiving for beginners.
- **A bar-by-bar report.** It gives an overall score, the weakest bars, and a suggested loop and speed in plain words: "Good work. Next, try looping bars 2 and 3 at 60% speed." On-time notes (Perfect or Good) score in full; Perfect notes are also counted, to celebrate.

It doesn't care where notes come from. Anything that gives a `HeardNote` (`midi`, `time`, and optionally `confidence` and `source`) works, whether a digital piano or the computer keyboard via [`@pianomg/midi-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/midi-input), taps on the screen, or a microphone. Unsure notes are ignored (`minConfidence`). A microphone gets extra timing allowance (`slack`), since listening takes time.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Depends only on [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model). MIT licensed.

## Install

```sh
npm install @pianomg/performance-matcher @pianomg/score-model
```

## Wait mode

```ts
import { WaitMode, waitReport } from '@pianomg/performance-matcher';

const wait = new WaitMode(score, { hands: ['right'], loopBars: [4, 7] });
input.on('note', (note) => wait.heard(note));

wait.waitingFor;            // keys still needed, such as [64]
wait.on('wrong', (e) => show(`Try ${e.step.keys}`));
wait.on('finished', (e) => show(waitReport(score, e.bars).summary));

// Views follow it like a player:
roll.follow(wait);
sheet.follow(wait);
```

Also: `skip()`, `back()`, `restart()`, `reset()`, `seekToBar(i)`, `setLoopBars(range)`, `setHands(hands)`, `results`, and the events `correct`, `step` and `loop`. A note from the step just finished that is heard again within `graceTime` (0.25 s) is not counted as wrong. That stops a microphone's echo or a rolled chord from counting as a mistake.

## Play along

```ts
import { FlowScorer, playerTimeline, flowReport } from '@pianomg/performance-matcher';

const scorer = new FlowScorer(score, playerTimeline(player), { hands: ['right'] });
input.on('note', (note) => scorer.heard(note));
scorer.onResult((r) => flash(r.grade));
player.on('loop', (l) => scorer.newPass(l.start, l.end));
requestAnimationFrame(function tick() { scorer.update(player.position); requestAnimationFrame(tick); });
// at the end:
scorer.finish();
const report = flowReport(score, scorer.results);
```

Timing windows default to `BEGINNER_WINDOWS` (perfect ±0.08 s, good ±0.16 s, anything up to ±0.3 s counts as early or late). Change them with `windows`. They are in seconds, except that at slow speeds the early/late limit grows to a third of a beat (`okBeats`). In the report an early or late note earns three quarters of a point. A wrong note that was the right key just outside the limit carries `rightKey: 'early' | 'late'` and costs nothing extra, since its note already counts as missed.

## Reports

`flowReport(score, results)` and `waitReport(score, bars)` both return `{ overall, bars, weakest, suggestedLoop, suggestedSpeed, summary }`. Bars under 90 need work. The suggested loop is the worst bar, plus a weak neighbour when there is one. The speed is 60%, 75% or 90%, depending on how the worst bar went.

## Section stars

`scoreSections(report.bars, findSections(score), { played, maxStars })` scores each section of a run out of three stars, from the average of its bars: one at 60, two at 80, three at 95 (`STAR_THRESHOLDS`, or pass your own `thresholds`). Only sections played all the way through count, so pass the loop as `played`. `maxStars` caps a run, for example at 2 for a slowed-down one. `starsFor(score)` gives the stars for any 0 to 100 score.

## License

MIT.
