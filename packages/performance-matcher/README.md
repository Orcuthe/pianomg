# @pianomg/performance-matcher

Checks what a learner plays against the score:

- **Play Along (Flow mode).** Notes are graded perfect, good, early, late, missed or wrong, inside timing windows that are forgiving for beginners. With `waiting`, the player can hold for a note not yet played (At My Own Pace, Wait for Me); a note the music waited for counts as late.
- **A bar-by-bar report.** It gives an overall score, the weakest bars, and a suggested loop and speed in plain words: "Good work. Next, try looping bars 2 and 3 at 60% speed." On-time notes (Perfect or Good) score in full; Perfect notes are also counted, to celebrate.

It doesn't care where notes come from. Anything that gives a `HeardNote` (`midi`, `time`, and optionally `confidence` and `source`) works, whether a digital piano or the computer keyboard via [`@pianomg/midi-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/midi-input), taps on the screen, or a microphone. Unsure notes are ignored (`minConfidence`). A microphone gets extra timing allowance (`slack`), since listening takes time.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Depends only on [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model). MIT licensed.

## Install

```sh
npm install @pianomg/performance-matcher @pianomg/score-model
```

## Play Along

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

`flowReport(score, results)` returns `{ overall, bars, weakest, suggestedLoop, suggestedSpeed, summary }`. Bars under 90 need work. The suggested loop is the worst bar, plus a weak neighbour when there is one. The speed is 60%, 75% or 90%, depending on how the worst bar went.

## Section stars

`scoreSections(report.bars, findSections(score), { played, maxStars })` scores each section of a run out of three stars, from the average of its bars: one at 60, two at 80, three at 95 (`STAR_THRESHOLDS`, or pass your own `thresholds`). Only sections played all the way through count, so pass the loop as `played`. `maxStars` caps a run, for example at 2 for a slowed-down one. `starsFor(score)` gives the stars for any 0 to 100 score.

## License

MIT.
