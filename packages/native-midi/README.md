# @pianomg/native-midi

Digital pianos inside a [Capacitor](https://capacitorjs.com/) Android app. Android's WebView has no Web MIDI, so this package adds a small native plug-in (over `android.media.midi`, Android 6 and later) and presents it to the page as a Web MIDI `MIDIAccess`. [`@pianomg/midi-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/midi-input) then treats a USB piano exactly as it does in Chrome.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). MIT licensed.

## Install

```sh
npm install @pianomg/native-midi @pianomg/midi-input
```

## Use

Add the package to a Capacitor app and run `npx cap sync android`: the plug-in is found and built in automatically.

```ts
import { MidiInput } from '@pianomg/midi-input';
import { nativeMidiAccess, nativeMidiAvailable } from '@pianomg/native-midi';

const piano = nativeMidiAvailable() ? MidiInput.fromAccess(await nativeMidiAccess()) : await MidiInput.request();
piano.on('note', (note) => console.log(note.midi));
```

Only messages from the keyboard to the app are passed on (notes, pedal and so on); system exclusive and timing messages are dropped.
