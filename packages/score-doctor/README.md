# @pianomg/score-doctor

Checks an imported piece before practice. It finds bars a scan probably got wrong, explains each one in plain words with what to do about it, and guides learners to a good scan.

Scanned sheet music (optical music recognition) often has small mistakes, such as a missed dot, a misread clef or a stray beam. Practising a wrong note for a week is worse than not practising it, so this screen shows them before the first play.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Depends on [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model). MIT licensed.

## Install

```sh
npm install @pianomg/score-doctor @pianomg/score-model
```

## Use

```ts
import { loadScore } from '@pianomg/score-model';
import { defineScoreDoctor, diagnose } from '@pianomg/score-doctor';

const score = loadScore(await file.arrayBuffer());

// Just the findings:
const d = diagnose(score);
d.verdict;   // 'ready' | 'check' | 'problems'
d.headline;  // "This piece looks mostly fine. One bar is worth checking against the printed music."
d.findings;  // [{ severity: 'check', title: 'Bar 3 is missing a beat', detail: '…', fix: '…', measureIndex: 2, … }]

// Or the whole import screen:
defineScoreDoctor();
const doctor = document.createElement('pianomg-score-doctor');
doctor.score = score;
doctor.addEventListener('bar', (e) => e.detail.action === 'listen' ? playBar(e.detail.measureIndex) : showBar(e.detail.measureIndex));
doctor.addEventListener('practise', () => startPractice(score));
document.body.append(doctor);
```

## What it checks

| Finding | Severity | Why |
| --- | --- | --- |
| A bar with too many beats | problem | A note value, dot or rest was misread, so everything after it is out of time |
| A bar missing a beat | check | A rest or dot was probably missed |
| No notes at all | problem | The wrong file, or a failed scan |
| Notes off the 88 keys | problem | Misread notes |
| A bar far above or below its neighbours in one hand | check | The usual sign of a misread clef or 8va sign |
| Notes unusually far out for early grades (outside C2 to C7) | check | An octave or clef misread |
| Notes shorter than a 32nd | check | An extra beam or flag |
| The same note twice at once in one hand | check | A note read twice, which may hide a misread one |
| A leap of more than two octaves within a beat | check | A note in the wrong octave |
| Only one hand, a MIDI file, no finger numbers, repeat signs | note | Good to know; nothing to fix |

Severities: **problem** means practice will be wrong there until it is fixed. **check** means it is probably a scan mistake, so compare it with the printed music. **note** is information only.

## The element

`<pianomg-score-doctor>` shows a summary card (the verdict, piece facts, a strip of bars coloured by what was found, and a Start practising button), a card per bar with **Listen** and **Show** buttons, and a "How to get a good scan" guide with tips and links to scanning apps. It follows the `--pianomg-*` colours of [`@pianomg/practice-controls`](https://github.com/Orcuthe/pianomg/tree/main/packages/practice-controls), and works in light and dark mode.

| Member | What it does |
| --- | --- |
| `score`, `diagnosis` | Set either one to show it |
| `bar` event | `detail: { measureIndex, action: 'listen' \| 'show' }` |
| `practise`, `choose-file` events | The two buttons on the summary card. Add the `no-choose-file` attribute to hide the second |

## Scanning advice

`SCANNING_TIPS` and `SCAN_TOOLS` hold the advice the element shows, to use in your own screens. The tools (PlayScore 2, MuseScore Studio, Audiveris, Soundslice) are separate programs the learner runs. They are linked to, never bundled, so their licences don't affect yours.

## License

MIT.
