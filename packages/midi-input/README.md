# @pianomg/midi-input

Notes from a digital piano, the computer keyboard or taps on a drawn keyboard, as one simple stream of note events. It tracks held keys, groups chords, reads the sustain pedal, notices pianos being plugged in and out, and includes a tap-along latency test.

Every source gives the same `NoteEvent` (`midi`, `time`, `velocity`, `confidence`, `source`), so code that listens, such as [`@pianomg/performance-matcher`](https://github.com/Orcuthe/pianomg/tree/main/packages/performance-matcher), works the same whatever the learner plays on. A future microphone input gives the same events.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). No dependencies. MIT licensed.

## Install

```sh
npm install @pianomg/midi-input
```

## Use

```ts
import { MidiInput, ComputerKeyboard, ScreenKeyboard } from '@pianomg/midi-input';

// A digital piano over USB or Bluetooth (call from a click: the browser may ask permission).
const piano = await MidiInput.request();
piano.on('note', (note) => console.log(note.type, note.midi, note.time));
piano.on('devicechange', (devices) => showDevices(devices));

// No piano? Letters A S D F G H J K play C to C, W E T Y U the black keys, Z and X change octave.
const keys = new ComputerKeyboard(window);

// Taps on a drawn keyboard, such as @pianomg/piano-roll's:
const screen = new ScreenKeyboard(canvas, (x, y) => roll.keyAt(x, y));
```

`time` is in seconds on the page clock (`performance.now() / 1000`), with the source's `latency` already taken off.

## API

| Member | What it does |
| --- | --- |
| `MidiInput.request()`, `MidiInput.supported` | Web MIDI access to every connected keyboard. Throws `MidiAccessError` (`reason`: `unsupported` or `denied`) |
| `ComputerKeyboard(target, { octaveStart })` | Letter keys as piano keys. Quiet while typing in a text box |
| `ScreenKeyboard(element, keyAt)` | Pointer and touch input; sliding a finger plays each key it crosses |
| `on('note' \| 'chord' \| 'pedal' \| 'devicechange', listener)` | Events. Returns an unsubscribe function |
| `held` | Keys down right now |
| `latency` | Seconds to take off every event's time |
| `chordWindow` | Notes closer than this (default 0.04 s) form one `chord` event |
| `press(midi, velocity, time)`, `release(midi, time)` | Feed notes yourself, for example from a native Android plug-in |
| `estimateLatency(clickTimes, tapTimes)` | The typical delay from a tap-along test, or null with too few taps |
| `parseMidiMessage(bytes)` | Read one raw MIDI message |

## Android

Web MIDI works in Chrome on Android, but not inside an Android WebView, which is what Capacitor apps use. There, a small native plug-in (android.media.midi) can either pass its messages to `press()` and `release()` on a `NoteSource`, or be dressed as a `MIDIAccess` and handed to `MidiInput.fromAccess()`, as the PianOMG practice app does; everything else stays the same. Safari has no Web MIDI.

## License

MIT.
