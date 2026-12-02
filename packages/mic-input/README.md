# @pianomg/mic-input

Hears an acoustic piano through the microphone and reports each note played, with a confidence score. It copes with chords, repeated notes, both hands together and notes still ringing from before, and it can be told which notes to expect so the right ones are heard more readily.

Notes come out in the same shape as [`@pianomg/midi-input`](../midi-input) note-ons (`midi`, `time`, `velocity`, `confidence`, `source: "mic"`), so [`@pianomg/performance-matcher`](../performance-matcher) and anything else that takes those works with a microphone unchanged.

Part of [PianOMG](../../README.md). No dependencies. MIT licensed.

## Install

```sh
npm install @pianomg/mic-input
```

## Use

```ts
import { MicInput } from '@pianomg/mic-input';
import { WaitMode } from '@pianomg/performance-matcher';

const wait = new WaitMode(score);
const mic = await MicInput.request(); // call from a tap: the browser asks permission

mic.expect(wait.waitingFor);
mic.on('note', (note) => {
  wait.heard(note);
  mic.expect(wait.waitingFor); // the next step's notes
});
mic.on('level', (level) => meter.style.width = `${level * 100}%`);
```

`time` is in seconds on the page clock (`performance.now() / 1000`), timed to when the key was struck, with `latency` taken off. A note is reported about 90 ms after it is struck (the time needed to name it), but its time is when it was struck, so timing in play-along scoring stays accurate.

## How it listens

1. **Strikes.** Every 5 ms it compares the sound with a moment before (spectral flux). A sudden rise means a key was struck, including a key played again while it still rings.
2. **What is new.** It takes the spectrum just after the strike and subtracts what was ringing just before, so held notes and the pedal aren't heard again.
3. **Naming notes.** For each piano note it adds up the energy at that note's harmonics. It takes the strongest note, removes its share of those harmonics and looks again, up to four notes. Checks on the fundamental and the octave below stop a note's harmonics being mistaken for other notes.
4. **Expected notes.** Notes passed to `expect()` need less evidence and other notes need more. A wrong note is still reported, and a note that wasn't played isn't, even when it is a harmonic of one that was.

All of this is in `PitchListener`, which is pure and synchronous: feed it samples, get notes. It runs the same in a browser, Node or a test. `renderNotes()` makes synthetic piano audio for tests.

## API

| Member | What it does |
| --- | --- |
| `MicInput.request(options)`, `MicInput.supported()` | Ask for the microphone and start listening. Throws `MicAccessError` (`reason`: `unsupported`, `denied` or `no-device`) |
| `on('note' \| 'level', listener)` | A note heard, or the loudness for a meter (about 30 times a second). Returns an unsubscribe function |
| `expect(midis)` | The notes the learner should play next |
| `suppress(midis, seconds)` | Notes the app is playing out loud, such as the other hand in play-along, which are then never reported. Headphones avoid the problem |
| `latency` | Seconds to take off every note's time. Measure it with `estimateLatency` from `@pianomg/midi-input` |
| `pause()`, `resume()`, `stop()` | `stop()` releases the microphone |
| `new PitchListener({ sampleRate })` | The listener on its own: `push(samples, time)` returns the notes found |
| `detectNotes(spectrum, options)` | Name the notes in one spectrum |
| `renderNotes(notes, options)` | Synthetic piano audio for tests |

Options for `MicInput.request` and `PitchListener`:

| Option | Default | What it does |
| --- | --- | --- |
| `range` | `[36, 96]` | Lowest and highest MIDI notes, C2 to C7 |
| `maxNotes` | 4 | The most notes heard at once |
| `sensitivity` | 9 | How clearly a note must stand out. Lower hears softer notes but guesses more |
| `onsetThreshold` | 1 | Raise it in a noisy room |
| `windowSize` | 4096 | Samples used to name notes. 8192 separates low chords better but is slower |
| `deviceId`, `audioContext` | | Which microphone; share the app's audio context |

## Limits

- Close chords low in the bass (such as G2, B2 and D3 together) are hard to tell apart in 85 ms. `windowSize: 8192` helps.
- Played through a phone speaker, the app's own sound reaches the microphone. Use `suppress()`, or headphones.
- It hears note starts, not when keys are let go.
- So far it has been tuned and tested on synthetic piano audio only. Real pianos, rooms and phones vary, so use `confidence` and give feedback kindly.

## License

MIT.
