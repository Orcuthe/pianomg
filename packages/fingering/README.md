# @pianomg/fingering

Suggested piano finger numbers for the notes a score leaves without them. Fingers already written in the score are kept, and the suggestions fit around them.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Aimed at beginner pieces (around ABRSM Grade 1). No dependencies beyond [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model). MIT licensed.

## Install

```sh
npm install @pianomg/fingering @pianomg/score-model
```

## Use

```ts
import { loadScore } from '@pianomg/score-model';
import { suggestFingering } from '@pianomg/fingering';

const score = loadScore(musicXmlText);
const { fingers, suggested, marked } = suggestFingering(score);

fingers.get(score.notes[0].id);   // 1 to 5, written or suggested
suggested.has(score.notes[0].id); // true when the score had no number there
```

| Result | What it holds |
| --- | --- |
| `fingers` | A finger for every note, by note id: the score's own where it has one, otherwise a suggestion |
| `suggested` | Only the suggestions, for notes the score left without a number |
| `marked` | The suggestions worth printing on sheet music, as an edition would: where a hand starts and wherever it moves to a new place. Between them the hand keeps one finger per key, so the other numbers follow |

Pass `{ keepWritten: false }` to finger every note from scratch, ignoring what is written.

With [`@pianomg/score-view`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-view) and [`@pianomg/piano-roll`](https://github.com/Orcuthe/pianomg/tree/main/packages/piano-roll), show the suggestions so they read as suggestions:

```ts
const view = await ScoreView.create(el, file, {
  suggestedFingering: new Map([...marked].map((id) => [id, suggested.get(id)!])),
});
const roll = new PianoRoll(canvas, score, { suggestedFingering: suggested });
```

## How it chooses

Each hand is fingered as a whole: every possible finger for every note is weighed, and the cheapest path through the piece wins (a Viterbi search). The costs follow what beginners are taught:

- One finger per key while the hand can stay in one place (a five-finger position).
- Comfortable stretches between fingers, after Parncutt and colleagues' ergonomic model of keyboard fingering (1997).
- Thumb-under and finger-over moves, as in a scale, rather than jumps; finger 3 over the thumb is easiest.
- The same finger on a repeated note.
- No thumb on a black key where it can be helped, and little use of the weaker fourth and fifth fingers.
- Chords take one finger per key too: C and G together are 1 and 5.
- A rest, or a long note, gives the hand time to move, so a new position there costs little.

On the three built-in pieces (Ode to Joy, Twinkle Twinkle, Lightly Row), fingering from scratch matches the printed fingering on 176 of 177 notes.

Moments where one hand plays more notes than it has fingers get no suggestion.

## License

MIT.
