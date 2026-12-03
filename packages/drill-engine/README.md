# @pianomg/drill-engine

A note-reading drill engine. It picks what to ask from a set of notes, judges what the learner plays, keeps a record of every note's accuracy, speed and confusions, and brings weak notes round more often.

It has no drawing, sound or game of its own. A flashcard screen, a falling-notes game or an RPG's forge can all run on it: they show its prompts, pass it keys, and turn its results into feedback and rewards.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Depends only on [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model). Notes from [`@pianomg/midi-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/midi-input) and [`@pianomg/mic-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/mic-input) work as they are. MIT licensed.

## Install

```sh
npm install @pianomg/drill-engine
```

## Use

```ts
import { DrillSession, DRILL_STYLES, NOTE_SETS, StatsBook } from '@pianomg/drill-engine';

const stats = StatsBook.fromJSON(JSON.parse(localStorage.getItem('stats') ?? '[]'));
const drill = new DrillSession({ ...DRILL_STYLES.accuracy, pool: NOTE_SETS.landmarks(), stats });
const now = () => performance.now() / 1000;

drill.on('prompt', ({ item, limit }) => showOnStave(item.notes, limit));
drill.on('wrong', (w) => show(`That was ${w.played}`));
drill.on('itemDone', (result) => {
  showFeedback(result);
  setTimeout(() => drill.next(now()), 800);
});
drill.on('finished', (summary) => {
  showDebrief(summary);
  localStorage.setItem('stats', JSON.stringify(stats));
});

piano.on('note', (note) => drill.heard(note)); // any @pianomg input
requestAnimationFrame(function frame() {
  drill.tick(now()); // runs time limits out
  requestAnimationFrame(frame);
});
drill.start(now());
```

## How a drill works

Each drill is the same series of stages. Its settings decide how each one behaves.

| Stage | Setting | Choices |
| --- | --- | --- |
| Which notes | `pool` | `NOTE_SETS` (landmarks, treble, bass, grand stave…), `naturalsBetween('G2', 'D3')`, or a lesson deck |
| What is asked | `shapes` | One note; a pattern of steps or skips that starts anywhere; the same letter in several octaves; a chord |
| In what order | `selection` | `shuffle` (every note in turn), `weakest` (the few that most need work), `adaptive` (shuffle, weak notes more often) |
| How long | `timing` | `untimed`; a fixed `limit`; or `adaptive`, which follows the learner (below) |
| How it is judged | `judge` | Octave rule, retries, minimum microphone confidence, anti-mashing cooldown, chord window |
| When it ends | `end` | After a number of items, a number of seconds, or a number of mistakes |

`DRILL_STYLES` has ready-made settings: `accuracy`, `speed`, `review`, `flow`, `switching` and `octaves`.

### Judging

- **Only the first try counts.** By default a wrong key shows what was played and lets the learner find the right one, but the note is scored as missed. `judge.retries` limits the tries before the answer is shown.
- **Octaves.** `strict` needs the exact key; `lenient` accepts the right letter in any octave and records the slip. For microphones, `micOctave` defaults to `lenient`: microphones often hear a piano note an octave out, and learners rarely play the wrong octave, so a strict rule would mostly mark right notes wrong. The `octaves` style sets it to `strict`.
- **Anti-mashing.** With `judge.fizzle`, two wrong keys within a second stop listening for a second. The cooldown doesn't count against a time limit.
- **Unsure notes** (a microphone's `confidence` under `judge.minConfidence`), note-offs, and keys pressed before the prompt are ignored, with an `ignored` event saying why.

### Time pressure

A clock before notes are known teaches guessing, so `stats.readiness(notes)` says when to start one: every note met a few times, at least 90% right first time, and a typical speed within reach (2.5 s or quicker).

The `adaptive` limit follows the learner. It is set where they would have beaten it about four times in five recently, so it stretches without swamping, and it tightens as they speed up, down to one second. Timeouts count as slower than the limit, so a bad patch eases the clock rather than tightening it.

### What is recorded

Every item gives an `ItemResult`: each note's reaction time, whether it was right first time, and each wrong key with **how far off it was** in lines and spaces (`steps`) and keys (`semitones`). Mostly one-step misses suggest line/space confusion; two-step misses suggest miscounting.

`StatsBook` keeps a record per note per learner, as plain JSON: times asked, right first time, timeouts, a smoothed speed, when last seen, and what was played instead. `weakness()` combines these (mistakes count most, then slowness, then time since last seen), and the `weakest` and `adaptive` selections use it.

The `finished` event's `DrillSummary` has the first-try rate, typical and fastest reaction, slow and missed notes, a `reviewQueue` for a follow-up drill, confusions, the spread of wrong-key distances, octave slips, timeouts, fizzles and the longest clean streak.

### Several notes at once

`TargetSession` runs games where several notes are live together and approach a deadline, such as raiders walking towards a wall. Targets appear one by one (up to `concurrent` at once, never two with the same note) and are played in any order; the key stops the live target with that note that is nearest its deadline. A target with `toughness` above one moves to a different note after each hit and is pushed back a little, so every hit is a fresh read. A wrong key counts against the live target nearest in pitch. A target that arrives is a breach; `lives` breaches end the run.

Travel time follows the learner, like the adaptive clock: about 1.5 times their usual reading time, allowing for how many targets are live, between 3 and 12 seconds. Reading time is counted from when the learner was free to read a note, not from when it appeared, so a target that waited while they dealt with another doesn't make them look slow. `simulateTargets` plays a whole run with a pretend learner.

### Notes, staves and decks

A `DrillNote` is a spelled pitch on a stave, keyed like `treble:G4` or `bass:F#3`. Middle C on the treble stave and on the bass stave are different notes to read, so they are recorded separately.

`spellPlayed(asked, midi, preferFlats?)` spells a played key the way the learner would read it next to the asked note (a played black key is a flat beside a flat, and a sharp beside a sharp or, unless `preferFlats`, a natural); `nameOfPlayed` gives its name. The PianOMG practice app uses these to name and draw wrong notes.

Lesson decks are small JSON files (or plain lists such as `G2 A2 B2`) that a teacher can send:

```json
{ "format": "pianomg-lesson-deck", "version": 1, "name": "This week", "notes": ["bass:G2", "bass:A2", "bass:B2"] }
```

### Testing without a piano

`simulate(drill, pupil, { random })` runs a whole drill with a pretend learner, with their accuracy, speed, and the kind of mistakes they make. Use it to check a drill's settings before trying them on a person.

## License

MIT
