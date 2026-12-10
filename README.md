# PianOMG

Free, open-source building blocks for piano practice apps, and an Android app built from them for beginner pianists.

PianOMG turns a MusicXML or MIDI file into real sheet music, falling notes, clean slow-down playback without distortion, a backing band that follows the speed, and Wait-mode feedback from a digital piano or an acoustic piano heard through the microphone. Each part is a separate npm package, so other projects can use just the pieces they need.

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
| 8 | [`@pianomg/score-doctor`](packages/score-doctor) | Checks an imported piece for likely scan mistakes, explains them, and guides learners to a good scan | v0.1 |
| 9 | [`practice-app`](packages/practice-app) | The PianOMG app (web page and Android): piece library, practice, listening switch, progress | v0.1 |
| 10 | [`@pianomg/mic-input`](packages/mic-input) | Hears an acoustic piano through the microphone: notes, chords and repeated notes, with confidence, and a microphone check that learns the room and leaves out the app's own sounds | v0.1 |
| 11 | [`@pianomg/accompaniment`](packages/accompaniment) | Backing tracks: finds the chords and plays a gentle bass, chords and drums groove that follows the speed and loop | v0.1 |
| 12 | [`@pianomg/drill-engine`](packages/drill-engine) | Note-reading drills: picks notes or patterns, judges what is played (octaves, retries, time limits, anti-mashing), records accuracy, speed and mix-ups per note, and brings weak notes round more often | v0.1 |
| 13 | [`drill-lab`](packages/drill-lab) | KeyQuest (web page and Android app): a note-reading RPG. Players, the village, the Forge, Defend the Village, your gear, and a practice room of plain drills, on a digital piano, the microphone or the screen | v0.1 |
| 14 | [`@pianomg/native-midi`](packages/native-midi) | Digital pianos over USB inside Capacitor Android apps, whose WebView has no Web MIDI | v0.1 |
| 15 | [`@pianomg/keyquest-core`](packages/keyquest-core) | KeyQuest's game rules: the Forge's metals, blueprints, item grades and power, and players' saved progress | v0.1 |
| 16 | [`@pianomg/fingering`](packages/fingering) | Suggests finger numbers where a score has none, keeping any that are written, for beginner pieces | v0.1 |
| 17 | [`@pianomg/library-client`](packages/library-client) | A private, invite-only shared music library: accounts, invite codes, folders and subfolders, search and download, on a free Supabase project | v0.1 |
| 18 | [`@pianomg/practice-coach`](packages/practice-coach) | Practice rules for learning a piece two bars at a time (Copy me): moving on a bar at a time, section run-throughs, when a try passes, starting slowly and speeding up | v0.1 |

Packages 9, 13 and 15 are the apps themselves (PianOMG and KeyQuest) and are not published to npm. Every other package is.

## Install

Each package installs on its own from npm, for example:

```sh
npm install @pianomg/score-model @pianomg/score-view
```

Each package's README shows how to use it. They are ES modules with TypeScript types, for browsers, Capacitor apps and Node 22+.

## Try it

Build, then open [`packages/practice-app/dist/index.html`](packages/practice-app) in a browser: it is the whole app in one offline page. CI also builds an Android debug APK for every pull request. [`examples/demo`](examples/demo) is the simpler page used to try phases 1 to 3.

The drill lab, [`packages/drill-lab/dist/index.html`](packages/drill-lab), is KeyQuest: note-reading drills and games on a grand stave. PianOMG opens it from its KeyQuest button; there is no separate KeyQuest app any more.

See [ROADMAP.md](ROADMAP.md) for what's built, what's next and the ideas parked for later.

## Development

Requires Node 22.12+ and pnpm 10.

```sh
pnpm install
pnpm build       # build first: packages use each other's built output
pnpm typecheck
pnpm test        # unit tests for every package
```

## Scores and copyright

Only public-domain or CC0 scores go in this repository. Never commit exam pieces or other copyrighted music, even as test files. Users import their own legally owned scores on their own devices. The optional shared library ([package 17](packages/library-client)) is private and invite-only, run by whoever sets it up; they are responsible for what goes in it. See [PRIVACY.md](PRIVACY.md).

## Contributing

Issues and pull requests are welcome. Please run `pnpm build`, `pnpm typecheck` and `pnpm test` before opening a pull request, and keep to the scores rule above. [RELEASING.md](RELEASING.md) explains how packages are published.

## Credits

- Piano sound: [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm, CC BY 3.0, as hosted by the [Tone.js](https://github.com/Tonejs/Tone.js) project.
- Sheet music drawing: [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) (BSD-3-Clause) and [VexFlow](https://github.com/vexflow/vexflow) (MIT).
- Icon fonts: [Playfair Display](https://github.com/clauseggers/Playfair-Display) and [Bungee](https://github.com/djrrb/Bungee), SIL Open Font License, kept with their licences in [`design/icons/fonts`](design/icons/fonts).

## License

[MIT](LICENSE). Third-party libraries keep their own licenses; every dependency is MIT, BSD or Apache-2.0.
