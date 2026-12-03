# KeyQuest (drill lab)

A plain test screen for [`@pianomg/drill-engine`](../drill-engine): a grand stave, one prompt at a time, feedback, and a debrief at the end. It is for trying drills on a real piano before they get a game around them, so it is deliberately bare.

It runs as one offline web page, and as its own Android app, **KeyQuest**, through [Capacitor](https://capacitorjs.com/). Part of [PianOMG](../../README.md). MIT licensed. Not published to npm.

## What it does

- **Notes:** any of the engine's note sets, or your own list ("G2 A2 B2", "bass:C4").
- **Drills:** careful reading, against the clock, fix weak notes, steps and skips, switch staves, octave locks. The set-up screen says when the notes are ready for the clock.
- **Play on:** the screen keyboard or the computer's letter keys, a digital piano over USB or Bluetooth MIDI (Chrome or Edge), or an acoustic piano through the microphone.
- **Feedback:** a wrong key appears in red on the stave and the keyboard beside the note that was asked. After a miss or a timeout, the answer shows in green. The keyboard has no letter names, only a dot on middle C.
- **Landmark lines:** treble G and bass F lit in amber, which can be turned off.
- **Debrief:** first-try accuracy, typical and quickest answer, notes that need work or are slow, mix-ups, what the mistakes have in common, and a button to practise the weak notes.
- **Record:** every note's accuracy and speed is kept in the browser, and the next drills favour weak notes.

## Build and open

From the repository root:

```sh
pnpm install
pnpm build
```

Then open `packages/drill-lab/dist/index.html`. It is one self-contained file and works offline. The music font (Bravura, SIL Open Font License) is built in via [VexFlow](https://www.vexflow.com/) (MIT).

A digital piano needs Chrome or Edge (Web MIDI). The microphone needs the page to be opened from a web address or a file, not inside another app.

## Android app

The app's icon, a steel shield with a gold-inlaid quaver, is built from `design/icons` (see `design/icons/make-icons.py`).

CI builds a debug APK of KeyQuest for every pull request (the `keyquest-android-debug` download on the run's Summary page). It installs alongside the PianOMG practice app.

In the app, a digital piano connects by USB cable (an OTG adapter on most tablets) through [`@pianomg/native-midi`](../native-midi), because Android's WebView has no Web MIDI. The microphone asks for permission the first time it is chosen.

To build it yourself (needs the Android SDK and Java 21):

```sh
pnpm build
cd packages/drill-lab && npx cap sync android
cd android && ./gradlew assembleDebug
```
