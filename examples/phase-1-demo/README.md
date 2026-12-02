# Phase 1 demo

A single web page that tries out [`@pianomg/score-model`](../../packages/score-model) and [`@pianomg/practice-player`](../../packages/practice-player): load a score, then play it at any speed, one hand at a time, looped, with a metronome and count-in.

Open `index.html` in a browser. It is self-contained and works offline.

The sound is a small synthesised piano so the page needs no downloads; `PianoSampler` in practice-player uses recorded grand piano samples instead.

## Rebuild

`index.html` is generated from `shell.html` and `app.js`. After changing either, or the packages:

```sh
pnpm build
node examples/phase-1-demo/build.mjs
```

## Pieces

- `ode-to-joy.musicxml`: Beethoven, public domain. This simple two-hand arrangement with fingering is released under CC0.
- `test-piece.musicxml`: the score-model test fixture, with a deliberately short bar 3 to show the score check.
