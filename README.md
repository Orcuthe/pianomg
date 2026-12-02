# PianOMG

Free, open-source building blocks for piano practice apps, and an Android app built from them for beginner pianists.

PianOMG turns a MusicXML or MIDI file into real sheet music, falling notes, clean slow-down playback without distortion, and Wait-mode feedback from a digital piano. Each part is a separate npm package, so other projects can use just the pieces they need.

## Packages

| # | Package | What it does | Status |
| --- | --- | --- | --- |
| 1 | [`@pianomg/score-model`](packages/score-model) | Reads .musicxml, .mxl and .mid into one timeline of notes, hands, fingerings, bars and tempo, and flags bars that don't add up | v0.1 |
| 2 | [`@pianomg/practice-player`](packages/practice-player) | Sampled piano playback at any tempo without distortion: mute a hand, A–B loop, metronome, count-in | v0.1 |
| 3 | [`@pianomg/score-view`](packages/score-view) | Sheet music with a cursor that follows playback, colour by hand, fingers, note names and loop shading | v0.1 |
| 4 | [`@pianomg/piano-roll`](packages/piano-roll) | Falling notes onto a keyboard, or a lit keyboard strip | v0.1 |
| 5 | [`@pianomg/practice-controls`](packages/practice-controls) | Child-friendly Web Components for play, speed, hands, loop, metronome and view | v0.1 |
| 6 | [`@pianomg/midi-input`](packages/midi-input) | Notes from a digital piano (USB or Bluetooth), the computer keyboard or the screen, with chord grouping and latency calibration | v0.1 |
| 7 | [`@pianomg/performance-matcher`](packages/performance-matcher) | Wait mode, play-along scoring and a bar-by-bar report, from any input including a microphone | v0.1 |
| 8 | `score-doctor` | Import checks and scanning guidance | Planned (phase 4) |
| 9 | `practice-app` | The PianOMG Android app | Planned (phase 4) |
| 10 | `mic-input` | Listening to an acoustic piano through the microphone | Planned (phase 4) |
| 11 | `accompaniment` | Backing grooves that follow the tempo | Later |
| 12 | `fingering` | Suggested finger numbers | Later |

## Try it

Open [`examples/demo/index.html`](examples/demo) in a browser to try every package so far.

## Development

Requires Node 22.12+ and pnpm 10.

```sh
pnpm install
pnpm build       # build first: packages use each other's built output
pnpm typecheck
pnpm test        # unit tests for every package
```

## Scores and copyright

Only public-domain or CC0 scores go in this repository. Never commit exam pieces or other copyrighted music, even as test files. Users import their own legally owned scores on their own devices.

## License

[MIT](LICENSE). Third-party libraries keep their own licenses; every dependency is MIT, BSD or Apache-2.0.
