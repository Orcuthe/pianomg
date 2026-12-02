# PianOMG demo

A single web page that tries out every package built so far:

| # | Package | What you see |
| --- | --- | --- |
| 1 | [`score-model`](../../packages/score-model) | "What PianOMG read" and the score check |
| 2 | [`practice-player`](../../packages/practice-player) | The sound: any speed, one hand, loops, metronome, count-in |
| 3 | [`score-view`](../../packages/score-view) | Sheet music with a moving cursor, colour by hand, fingers, note names, loop shading; tap a bar to jump |
| 4 | [`piano-roll`](../../packages/piano-roll) | Falling notes onto a keyboard, or a keyboard strip under the sheet music |
| 5 | [`practice-controls`](../../packages/practice-controls) | The Play, Speed, Hands, Loop and Click panels, and the view switches |
| 6 | [`midi-input`](../../packages/midi-input) | Playing on a digital piano, the letter keys or the drawn keyboard |
| 7 | [`performance-matcher`](../../packages/performance-matcher) | Wait for me, Play along, and the "How it went" report |

Open `index.html` in a browser. It is self-contained and works offline.

The sound is a small synthesised piano so the page needs no downloads; `PianoSampler` in practice-player uses recorded grand piano samples instead.

## Rebuild

`index.html` is generated from `shell.html` and `app.js`. After changing either, or the packages:

```sh
pnpm build
node examples/demo/build.mjs
```

## Pieces

- `ode-to-joy.musicxml`: Beethoven, public domain. This simple two-hand arrangement with fingering is released under CC0.
- `test-piece.musicxml`: the score-model test fixture, with a deliberately short bar 3 to show the score check.
