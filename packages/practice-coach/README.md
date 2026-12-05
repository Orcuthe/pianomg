# @pianomg/practice-coach

Practice rules for learning a piece a little at a time, the way a teacher does at the piano: "listen to me, now you."

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Rules only: no sound, no screen, no dependencies. MIT licensed.

## Copy me

The app plays a chunk (to start, one bar), the pupil copies it, and the coach decides what comes next.

- **Chaining:** bar 1, bar 2, then bars 1–2, bar 3, then bars 2–3, and so on, then the whole section.
- **Passing:** two good tries in a row (90% or more) pass a chunk.
- **Struggling:** two poor tries in a row (below 70%) and the next try is 10% slower, never below 50%. A note that goes wrong twice makes the next try wait for it; that helped try counts neither way.
- **Speeding up:** a section passed below the piece's speed can be offered again 10% faster.

```sh
npm install @pianomg/practice-coach
```

```ts
import { CopyMeCoach } from '@pianomg/practice-coach';

const coach = new CopyMeCoach({ sections: [{ from: 0, to: 3 }, { from: 4, to: 7 }] }, { speed: 0.8 });

coach.chunk;    // { from: 0, to: 0, kind: 'bar', section: 0 }: play bar 1, then let the pupil copy it
coach.speed;    // 0.8
coach.waitOn;   // note ids the next try should wait on, if any

const outcome = coach.record({ score: 94, troubleNotes: [] });
// { kind: 'again' | 'slower' | 'wait' | 'passed' | 'section' | 'finished', ... }

if (outcome.kind === 'section') outcome.canGoFaster ? coach.faster() : coach.next();

coach.progress; // { learnt: 1, total: 8 } bars
saveSomewhere(coach.state); // plain data: pass it back as the second argument to carry on
```

Scores are 0 to 100 for the chunk's bars, such as `flowReport(...).overall` from [`@pianomg/performance-matcher`](https://github.com/Orcuthe/pianomg/tree/main/packages/performance-matcher). Note ids are [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model) note ids.

| Option | Default | |
| --- | --- | --- |
| `sections` | | Bars (0-based, inclusive) learnt as one piece, in order |
| `passScore` | 90 | A try at or above this is good |
| `passesNeeded` | 2 | Good tries in a row to pass |
| `poorScore` | 70 | A try below this is poor |
| `poorInRow` | 2 | Poor tries in a row before slowing down |
| `speedStep` | 0.1 | Each step slower or faster |
| `minSpeed` | 0.5 | Never slower than this |
| `targetSpeed` | 1 | The speed to work up to |
| `troubleLimit` | 2 | Times a note goes wrong before a try waits on it |
