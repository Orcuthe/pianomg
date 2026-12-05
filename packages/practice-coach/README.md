# @pianomg/practice-coach

Practice rules for learning a piece a little at a time, the way a teacher does at the piano: "listen to me, now you."

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Rules only: no sound, no screen, no dependencies. MIT licensed.

## Copy me

The app plays two bars, the pupil copies them, and the coach decides what comes next.

- **Two bars at a time, moving on one bar:** 1–2, 2–3, 3–4, then the whole section (such as bars 1–4) played through, then 4–5, 5–6 …
- **Moving on:** two tries in a row at 90% or more.
- **Speed:** starts at 60% and goes up 10% with each step passed, to the piece's own speed. Two poor tries in a row (below 70%) slow it down 10%, never below 50%.

```sh
npm install @pianomg/practice-coach
```

```ts
import { CopyMeCoach } from '@pianomg/practice-coach';

const coach = new CopyMeCoach({ sections: [{ from: 0, to: 3 }, { from: 4, to: 7 }] });

coach.chunk;    // { from: 0, to: 1, kind: 'window', section: 0 }: play bars 1–2, then let the pupil copy them
coach.speed;    // 0.6

const outcome = coach.record({ score: 94 });
// { kind: 'again' | 'slower' | 'passed' | 'finished', ... }

coach.progress; // { learnt: 2, total: 8 } bars
saveSomewhere(coach.state); // plain data: pass it back as the second argument to carry on
```

Scores are 0 to 100 for the chunk's bars, such as `flowReport(...).overall` from [`@pianomg/performance-matcher`](https://github.com/Orcuthe/pianomg/tree/main/packages/performance-matcher).

| Option | Default | |
| --- | --- | --- |
| `sections` | | Bars (0-based, inclusive) that make phrases, in order |
| `windowBars` | 2 | Bars played together |
| `passScore` | 90 | A try at or above this counts |
| `passesNeeded` | 2 | Tries in a row to move on |
| `poorScore` | 70 | A try below this is poor |
| `poorInRow` | 2 | Poor tries in a row before slowing down |
| `startSpeed` | 0.6 | Speed to start at |
| `speedStep` | 0.1 | Each step faster or slower |
| `minSpeed` | 0.5 | Never slower than this |
| `targetSpeed` | 1 | The speed to work up to |
