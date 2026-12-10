# @pianomg/mic-input

Hears an acoustic piano through the microphone and reports each note played, with a confidence score. It copes with chords, repeated notes, both hands together and notes still ringing from before, and it can be told which notes to expect so the right ones are heard more readily.

Notes come out in the same shape as [`@pianomg/midi-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/midi-input) note-ons (`midi`, `time`, `velocity`, `confidence`, `source: "mic"`), so [`@pianomg/performance-matcher`](https://github.com/Orcuthe/pianomg/tree/main/packages/performance-matcher) and anything else that takes those works with a microphone unchanged.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). No dependencies. MIT licensed.

## Install

```sh
npm install @pianomg/mic-input
```

## Use

```ts
import { MicInput } from '@pianomg/mic-input';
import { FlowScorer, playerTimeline } from '@pianomg/performance-matcher';

const scorer = new FlowScorer(score, playerTimeline(player));
const mic = await MicInput.request(); // call from a tap: the browser asks permission

mic.expect(notesComingUp()); // the notes due next, so they're heard more readily
mic.on('note', (note) => scorer.heard(note));
mic.on('level', (level) => meter.style.width = `${level * 100}%`);
```

`time` is in seconds on the page clock (`performance.now() / 1000`), timed to when the key was struck, with `latency` taken off. A note is reported about 90 ms after it is struck (the time needed to name it), but its time is when it was struck, so timing in play-along scoring stays accurate.

## How it listens

1. **Strikes.** Every 5 ms it compares the sound with a moment before (spectral flux). A sudden rise means a key was struck, including a key played again while it still rings.
2. **What is new.** It takes the spectrum just after the strike and subtracts what was ringing just before, so held notes and the pedal aren't heard again.
3. **Naming notes.** For each piano note it adds up the energy at that note's harmonics. It takes the strongest note, removes its share of those harmonics and looks again, up to four notes. Checks on the fundamental and the octave below stop a note's harmonics being mistaken for other notes.
4. **Expected notes.** Notes passed to `expect()` need less evidence and other notes need more. A wrong note is still reported, and a note that wasn't played isn't, even when it is a harmonic of one that was.

5. **The app's own sound.** Played through a speaker, the app's band, clicks and piano reach the microphone too. Given what the app plays (`reference`) and a calibration from the microphone check, it ignores rises in sound that the app made and takes the app's share out of each strike, so drums and clicks aren't taken for notes.

All of this is in `PitchListener`, which is pure and synchronous: feed it samples, get notes. It runs the same in a browser, Node or a test. `renderNotes()` makes synthetic piano audio for tests.

## The microphone check

A short calibration, run once per room or phone, fits the listener to where it is used:

```ts
import { MicInput, fitRoom, fitEcho } from '@pianomg/mic-input';

// Route everything the app plays through one node, and give it to the microphone.
const master = ctx.createGain();
master.connect(ctx.destination);
const mic = await MicInput.request({ audioContext: ctx, reference: master });

const quiet = await mic.record(3);                       // 1. the room, with nobody playing
const room = fitRoom(quiet.mic, quiet.sampleRate);
const heard = mic.record(7);                              // 2. the app plays a test of its own sounds
playTestPattern(master);
const { mic: m, reference, sampleRate } = await heard;
const app = fitEcho(m, reference, sampleRate, room);
mic.calibrate({ ...room, ...app });                       // save it as JSON and pass it again next time
```

`fitRoom` finds how sudden a sound must be for this room's noise not to count. `fitEcho` finds whether the microphone hears the app at all (not with headphones: `hearsApp: false`), how late (`echo.delay`) and how loud at each pitch, then tries the listener on the recording with stricter and stricter settings until it hears none of the app. If even the strictest hears some, `appTooLoud` is true: turn the volume down or use headphones.

## API

| Member | What it does |
| --- | --- |
| `MicInput.request(options)`, `MicInput.supported()` | Ask for the microphone and start listening. Throws `MicAccessError` (`reason`: `unsupported`, `denied` or `no-device`) |
| `on('note' \| 'level', listener)` | A note heard, or the loudness for a meter (about 30 times a second). Returns an unsubscribe function |
| `expect(midis)` | The notes the learner should play next |
| `suppress(midis, seconds)` | Notes the app is playing out loud, such as the other hand in play-along, which are then never reported. Headphones avoid the problem |
| `calibrate(calibration)` | Use the microphone check's findings (`onsetThreshold`, `echo`), or `null` for the defaults |
| `record(seconds)` | The microphone and what the app played over the same moments, for the check |
| `startRecording()`, `stopRecording()` | Record for as long as needed (for diagnostics), while notes are still reported. `startedAt` lines the audio up with the notes |
| `canHearApp`, `removingAppSound` | Whether the app's sound is available to compare (needs `reference`), and whether it is being taken out |
| `fitRoom(quiet, sampleRate)`, `fitEcho(mic, reference, sampleRate)`, `measureEcho(...)` | The microphone check's sums, pure functions that run anywhere |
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
| `confirm` | off | `true` (or seconds; `true` is 0.1): look at each note again a moment later and report it only if it is still ringing at a steady pitch, as a piano string does. Knocks, claps and thuds die away too fast, and speech and singing waver in pitch, so they aren't taken for notes. Notes keep the time they were struck; they are reported 0.1 s later. Good for one-note-at-a-time drills |
| `windowSize` | 4096 | Samples used to name notes. 8192 separates low chords better but is slower |
| `deviceId`, `audioContext` | | Which microphone; share the app's audio context |
| `reference` | | A node carrying everything the app plays, in the shared audio context, so its sound can be taken out |
| `echo` | | (`PitchListener`) a profile from `fitEcho`; then pass the app's sound to `push(samples, time, reference)` |

## Limits

- Close chords low in the bass (such as G2, B2 and D3 together) are hard to tell apart in 85 ms. `windowSize: 8192` helps.
- Played through a phone speaker, the app's own sound reaches the microphone. The microphone check and `reference` take most of it out, and `suppress()` covers the app's own notes, but a speaker much louder than the piano can't be heard past. Headphones avoid the problem.
- It hears note starts, not when keys are let go.
- Background sounds can be heard as notes. `confirm` removes almost all of them; a steady hum or a held, unwavering sung note can still get through.
- So far it has been tuned and tested on synthetic piano audio only. Real pianos, rooms and phones vary, so use `confidence` and give feedback kindly.

## License

MIT.
