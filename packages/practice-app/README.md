# PianOMG practice app

The PianOMG app: everything in packages 1 to 8 and 10 put together for a beginner pianist. It runs as one offline web page, and as an Android app through [Capacitor](https://capacitorjs.com/).

Part of [PianOMG](../../README.md). MIT licensed. This is an app, not a library, so it isn't published to npm.

## What it does

- **Your pieces.** A library kept on the device. It comes with three public-domain pieces (Ode to Joy, Twinkle Twinkle Little Star and Lightly Row), and you add your own as MusicXML (.musicxml, .mxl) or MIDI (.mid).
- **Import check.** Every new piece goes through [`@pianomg/score-doctor`](../score-doctor), which points out bars a scan probably got wrong, with **Listen** and **Show** buttons for each.
- **Practice.** Sheet music and falling notes that follow the music. The practice screen keeps Play, the hands, speed and loop; everything usually set once a session (listening, how to practise, what you see, sounds, click and band) sits behind an **Options** button in groups that fold. New pieces start at 100% speed, and each piece remembers its speed, loop, hands and view.
- **Keyboard sound.** Tapping the keyboard on screen (or the letter keys) makes a sound with Screen keys and stays quiet with a digital piano, the microphone or listening off. Options > Sounds can set it always on or off.
- **Backing band.** Off, drums, bass and drums, or a full band with chords, from [`@pianomg/accompaniment`](../accompaniment). It follows the speed and loop and shows the chord as it goes. With the microphone on it leaves out its chords, which sit where a beginner's right hand plays, and its bass notes are passed to the microphone to ignore.
- **Hear my part.** Listen plays every note (like the ABRSM app). Play along leaves out the learner's part (like Yousician), or with Hear my part plays it softly as a guide. Hear my part is off while the microphone listens, because the microphone would have to ignore the very notes it is listening for.
- **The listening switch.** It has four settings:
  - **Off.** The app is a plain practice partner: it plays and the learner plays along on their own piano, with nothing judged.
  - **Screen keys.** The letter keys and taps on the drawn keyboard.
  - **Digital piano.** In a browser, Web MIDI by USB or Bluetooth. In the Android app, a built-in native plug-in, by USB cable.
  - **Microphone.** An acoustic piano, heard through [`@pianomg/mic-input`](../mic-input).
- **Wait for Me and Play along.** These need listening on. The music waits for each note, or keeps time and grades each one. A report at the end suggests bars to loop and a speed.
- **Which wrong note.** In Wait for Me a wrong note turns its key pink, with its name, and appears in pink on the music beside the note that was due (spelled from the drill engine, with ledger lines and sharps or flats). Settings > Look > Show wrong notes: in Wait for Me (default), in Wait for Me and Play along (the key just flashes), or off.
- **Section stars.** Each piece is split into sections (at rehearsal marks, double bar lines and repeats where the score has them, otherwise four-bar phrases), and every run in Wait for Me or Play along scores each section it played all the way through out of three stars: one at 60%, two at 80%, three at 95%. The third star needs Play along at 100% speed, so Wait for Me and slower runs earn up to two. The report after a run shows each section's stars, with "New best" when one goes up.
- **Progress.** Every run is kept. The piece shows the best stars in each section for the hands being practised, with the section to work on next; tap a section to loop it. Below are the last runs and, folded away, each bar's average score with an arrow for which way it is going. The piece list shows stars earned out of stars possible.
- **Settings.** The listening setting with a live "Heard:" line and a microphone meter, plus a timing check that measures the piano's or microphone's delay. Also theme, look, and removing all data.

The app's own sound is kept from the microphone: every note it plays is passed to `MicInput.suppress()`. Headphones avoid the problem entirely.

## Build and run

From the repository root:

```sh
pnpm install
pnpm build                       # builds every package, then this app
open packages/practice-app/dist/index.html
```

`dist/index.html` is a single self-contained page: no server, no downloads, works offline. The build also copies it to `www/` for Android.

## Android

```sh
cd packages/practice-app
npx cap sync android             # copy www/ into the Android project
cd android && ./gradlew assembleDebug
# app/build/outputs/apk/debug/app-debug.apk
```

Building needs Java 21 and the Android SDK, as installed by Android Studio. CI builds the debug APK on every pull request and attaches it to the run as `pianomg-android-debug`. To try it, download that and install it on a phone with installs from unknown sources allowed.

The app asks for the microphone only when Microphone is chosen. Android's WebView has no Web MIDI, so the app carries a small native plug-in (`android/app/src/main/java/app/pianomg/practice/NativeMidiPlugin.java`, over android.media.midi) for pianos plugged in by USB. `src/native-midi.ts` presents it to `@pianomg/midi-input` as a Web MIDI `MIDIAccess`, so everything after that is shared with the browser. Bluetooth pianos inside the app need a pairing step that isn't built yet; they work in Chrome on Android.

## Code

| File | What it does |
| --- | --- |
| `src/main.ts` | Starts the app, the screens and the routes (`#/`, `#/check/<id>`, `#/piece/<id>`, `#/settings`) |
| `src/practice.ts` | The practice screen, Wait mode, Play along, the report and history |
| `src/listening.ts` | The listening switch: keys, digital piano or microphone |
| `src/native-midi.ts` | Digital pianos inside the Android app, through the native plug-in |
| `src/library.ts` | Pieces, per-piece settings, runs and preferences |
| `src/store.ts` | IndexedDB storage, with an in-memory fallback |
| `src/audio.ts` | The audio context and a synthesised piano |
| `src/pieces/` | The built-in public-domain pieces (CC0 arrangements) |

## License

MIT.
