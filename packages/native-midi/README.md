# @pianomg/native-midi

Digital pianos, by USB or Bluetooth, inside a [Capacitor](https://capacitorjs.com/) Android app. Android's WebView has no Web MIDI, so this package adds a small native plug-in (over `android.media.midi`, Android 6 and later) and presents it to the page as a Web MIDI `MIDIAccess`. [`@pianomg/midi-input`](https://github.com/Orcuthe/pianomg/tree/main/packages/midi-input) then treats a USB piano exactly as it does in Chrome.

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

## Bluetooth pianos

Android's own Bluetooth settings can't pair a Bluetooth (BLE MIDI) piano, so the plug-in does it: `NativeMidi.findPianos()` searches for 15 seconds (sending `found` events), and `useBluetoothPiano({ address, name })` connects one and remembers it. From then on, whenever `start()` is running, it looks for that piano and reconnects as soon as it is switched on, and again if it drops. `bluetooth` events report each step (`off`, `searching`, `waiting`, `connecting`, `connected`) and any problem in the way (`permission`, `bluetoothOff`, `locationOff`, `unsupported`, `scanFailed`, `connectFailed`), each of which has a one-tap fix: `enableBluetooth()`, `openSettings()`, `reconnect()`. `capabilities()` says what the device can do, and `report()` returns a log of recent steps. [`@pianomg/piano-connect`](../piano-connect) puts all this on screen.

A Bluetooth piano holds one connection and stops advertising while connected, so a second app on the tablet can't find it by searching. Android does share a connected piano with every app, though, so if the remembered piano is already connected (by PianOMG while KeyQuest starts, say), the plug-in takes a handle on that connection instead of searching, and a search lists it as already connected. Android keeps the link while any app holds a handle, so the piano stays connected when the first app closes.

Several tablets in one house, one piano: the piano talks to one tablet at a time, and a tablet keeps it as long as the app holds it. So the plug-in lets the piano go after a minute in the background, for another tablet to take, and reconnects when the app returns. Android doesn't always report a piano taken by another tablet, so a watchdog asks Android about the link every five seconds and treats two "disconnected" answers in a row as the piano lost.

A search first lists the pianos Android says are linked to this tablet right now (a connected piano doesn't announce itself), saying whether this app or another holds each, then listens for pianos announcing themselves; a listed piano that is heard announcing itself is offered again as free. The app only ever holds its chosen piano, never any other Bluetooth piano it notices, so `forgetBluetoothPiano()` can let go of every hold; after a moment it reports whether the link really closed (it can't if another app on the tablet still holds the piano).

Handing the piano from one tablet to another: `releasePiano()` lets go of it (every hold closed, still remembered) and stops this tablet reconnecting by itself, even if it hears the piano free again or the app is reopened, until `reconnect()` (Connect) or choosing a piano. Without that, an app left open would take the piano straight back the moment the other tablet let it go. It then reports, as forgetting does, whether the link really closed.

`checkPiano()` is the Bluetooth check: the tablet's own name, what the app believes, what Android says about the link, what has arrived from the piano since connecting, and, when this tablet isn't linked, whether the piano is advertising itself as free (it listens for up to five seconds). [`@pianomg/piano-connect`](../piano-connect) turns this into a verdict and adds a key-press test.

Permissions are declared by the plug-in: "Nearby devices" on Android 12 and later, location on older versions and Fire OS (which Android requires for Bluetooth searches there).

Only messages from the keyboard to the app are passed on (notes, pedal and so on); system exclusive and timing messages are dropped.
