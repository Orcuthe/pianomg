# KeyQuest (drill lab)

A note-reading RPG for young pianists, and the place the PianOMG drill engine is tried on a real piano.

It runs as one offline web page, and as its own Android app, **KeyQuest**, through [Capacitor](https://capacitorjs.com/). Part of [PianOMG](../../README.md). MIT licensed. Not published to npm.

## What it does

- **Players.** Each child picks their name on opening; each has their own note record, gear and last choices.
- **The village.** The Forge, your gear, the practice room, and "Your piano": the screen or computer keys, a digital piano (USB or Bluetooth MIDI), or an acoustic piano through the microphone, with a room check and an exact-octave option.
- **The Forge.** Choose a metal (which notes), a blueprint (single notes, steps or skips) and the heat (cold, or hot against the clock once the notes are known). Each right note is a hammer strike on the anvil; a wrong key cracks the steel; in hot forging the metal glows and cools as the clock runs down. The finished item's quality, edge and power come from how it went (rules in [`@pianomg/keyquest-core`](../keyquest-core)), and it goes into your gear.
- **Defend the Village.** Ogres walk in along the stave from both sides, each carrying a boulder that is a note, towards the village wall in the middle. Play the note to stop them; tough ones stagger and lift their boulder to a new note, so a weak weapon means more reading. Waves on three roads, gold and blueprint scraps, and a debrief.
- **Your gear.** Everything forged, newest first, with the best weapon and armour marked.
- **Practice room.** The plain drills: any note set or your own notes, six drill styles, and a debrief.
- **Feedback.** A wrong key appears in red on the stave and keyboard beside the note asked; after a miss or timeout the answer shows in green. No letter names on the keyboard, only a dot on middle C.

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

CI builds a debug APK of KeyQuest, `KeyQuest-debug.apk`, for every pull request (in the `keyquest-android-debug` download on the run's Summary page). It installs alongside the PianOMG practice app.

In the app, a digital piano connects by USB cable (an OTG adapter on most tablets) through [`@pianomg/native-midi`](../native-midi), because Android's WebView has no Web MIDI. The microphone asks for permission the first time it is chosen.

To build it yourself (needs the Android SDK and Java 21):

```sh
pnpm build
cd packages/drill-lab && npx cap sync android
cd android && ./gradlew assembleDebug
```
