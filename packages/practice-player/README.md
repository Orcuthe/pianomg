# @pianomg/practice-player

Practice playback for piano scores. Slow a piece down as far as you like with no distortion, mute a hand, loop the tricky bars, and turn on a metronome and count-in, all on a sampled grand piano.

It plays from the notes (via [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model)), not from a recording. Slowing down just triggers the same clean piano samples further apart, so 116 bpm at 60% sounds as crisp as full speed.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Works in browsers and Android WebViews (Capacitor). MIT licensed.

## Install

```sh
npm install @pianomg/practice-player @pianomg/score-model
```

## Use

```ts
import { loadScore } from '@pianomg/score-model';
import { createWebPlayer } from '@pianomg/practice-player';

const score = loadScore(new Uint8Array(await file.arrayBuffer()));

// Call from a click or tap: browsers only allow sound after one.
const { player } = await createWebPlayer(score);

player.setSpeed(0.6);              // 60% of the written tempo
player.setHandMuted('left', true); // hear only the right hand
player.setLoopBars(4, 7);          // repeat bars 5 to 8 (0-based indexes)
player.setMetronome(true);
player.setCountIn(1);              // one bar of clicks first
player.play();

player.tempo;    // { targetBpm: 116, currentBpm: 69.6, percent: 60 }
player.position; // current beat; read it every animation frame to move a cursor
```

## API

### `PracticePlayer`

| Member | What it does |
| --- | --- |
| `play()`, `pause()`, `toggle()`, `stop()` | Transport. `stop()` returns to the loop start or the beginning |
| `seek(beat)`, `seekToBar(index)` | Jump, while playing or paused |
| `setSpeed(0.1–2)`, `setTargetBpm(bpm)` | Practice tempo, as a fraction or as quarter notes per minute |
| `setHandMuted(hand, muted)`, `isHandMuted(hand)` | Hear one hand only |
| `setLoop(startBeat, endBeat)`, `setLoopBars(from, to)`, `clearLoop()` | A–B loop |
| `setMetronome(on)`, `setCountIn(bars)` | Click on every beat (accent on beat 1) and count-in bars |
| `countIn` | While counting in: `{ left, beat, perBar, bar, bars }`, for an on-screen countdown; otherwise null |
| `position`, `measureIndex`, `state`, `speed`, `tempo`, `loop`, `settings` | Read the current state |
| `addTrack(track)` | Add something that plays in time with the music, such as a backing track from [`@pianomg/accompaniment`](https://github.com/Orcuthe/pianomg/tree/main/packages/accompaniment). Returns a remove function |
| `on('statechange' \| 'loop' \| 'note' \| 'change', listener)` | Events. Returns an unsubscribe function |
| `dispose()` | Stop and release the timer |

States: `stopped`, `counting-in`, `playing`, `paused`, `ended`.

The `note` event fires as each note is handed to the audio engine, about 0.15 s early, with its exact audio-clock `time`. Use it to light up keys at the right moment.

The `change` event fires when speed, hands, loop, metronome or count-in change, with the new `settings`, so several controls can share one player.

### Bring your own sound

`PracticePlayer` only needs a clock and an instrument, so you can swap in any sound engine, such as a native Android one:

```ts
new PracticePlayer(score, {
  clock: audioContext,                          // anything with currentTime in seconds
  instrument: { playNote(note) { /* ... */ }, stopAll() { /* ... */ } },
  metronome: { click(time, accent) { /* ... */ } },
});
```

`PianoSampler` and `MetronomeClick` are the built-in Web Audio versions.

### Tracks

A track (`BeatTrack`) is extra sound that follows the player. Each time the player schedules notes it also calls `track.schedule({ from, to, end, jumped, speed, timeOfBeat })` for the same stretch of beats, and `track.stopAll()` on pause, stop and seek. `jumped` is true after a start, jump or loop, so a track can pick up a chord that should already be ringing. `timeOfBeat` converts beats to audio-clock time at the current speed.

## Piano samples

By default `PianoSampler` loads the **Salamander Grand Piano** samples by Alexander Holm (CC BY 3.0) from the Tone.js project's hosting. That is fine for trying things out. For an app:

- Copy the samples into your app or onto your own server and pass `baseUrl`, or pass `fetchSample` to read bundled files.
- Credit them: "Salamander Grand Piano by Alexander Holm, licensed CC BY 3.0".

Any set of samples works. Pass `samples` as `{ fileName: midiNumber }`.

## How timing works

A timer runs every 25 ms and hands the audio engine every note due in the next 0.15 s, each stamped with its exact audio-clock time. The audio engine then plays them sample-accurately, so timing stays steady even if the page is busy. Changes to speed, hands or loop take effect within that 0.15 s.

## License

MIT. No runtime dependencies besides `@pianomg/score-model`.
