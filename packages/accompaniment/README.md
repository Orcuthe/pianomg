# @pianomg/accompaniment

Backing tracks for piano practice. It finds a simple chord for each bar of a score, turns the chords into a gentle bass, chords and drums groove that suits the time signature, and plays it in time with [`@pianomg/practice-player`](https://github.com/Orcuthe/pianomg/tree/main/packages/practice-player). Slow the piece down, loop two bars or jump around, and the band follows.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Works in browsers and Android WebViews (Capacitor). The sound is synthesised, so there is nothing to download. MIT licensed.

## Install

```sh
npm install @pianomg/accompaniment @pianomg/practice-player @pianomg/score-model
```

## Use

```ts
import { loadScore } from '@pianomg/score-model';
import { createWebPlayer } from '@pianomg/practice-player';
import { Accompaniment, BackingSynth } from '@pianomg/accompaniment';

const score = loadScore(musicXmlText);
const { player, context } = await createWebPlayer(score); // from a tap or click

const band = new BackingSynth(context, { volume: 0.6 });
const backing = new Accompaniment(score, { instrument: band });
player.addTrack(backing);

backing.setParts({ chords: false }); // bass and drums only
player.setSpeed(0.6);
player.play();

backing.chordAt(player.position)?.name; // "C", "Am", "G" ... to show along the way
```

## What it plays

| Time signature | Groove |
| --- | --- |
| 4/4, 2/2 | Bass on 1 and 3 (root, then fifth), kick on 1 and 3, snare on 2 and 4, eighth-note hi-hat |
| 3/4 | Waltz: bass on 1 and 3, kick on 1, hi-hat on every beat |
| 2/4 | March: bass on 1 and 2, kick on 1, snare on 2 |
| 6/8, 12/8 | Two (or four) lilting beats a bar, hi-hat on every eighth |
| Anything else | Bass and kick on beat 1, hi-hat on every beat |

The chords part holds a soft pad for each chord, between G3 and F#4. The bass sits between A1 and G#2, below a beginner's left hand. A pickup bar is left empty, so the band comes in on bar 1. When a new chord starts half way through a bar, the bass plays its root there.

## How chords are found

`findChords(score)` looks at each bar, or each half of a bar of 4/4 or 6/8 when the harmony clearly changes half way. Every note sounding is weighed by how long it sounds, with extra weight for the lowest note and for notes on the downbeat. It then picks the major, minor or diminished triad that explains the most. The key signature breaks ties in favour of the chords of the key (I, IV and V first), which is what a teacher would usually play for a beginner piece. A bar with no notes keeps the chord before it.

It is deliberately simple: good for Grade 1 style pieces, not a full harmonic analysis. Pass your own `chords` to `Accompaniment` to override it.

## API

| Export | What it does |
| --- | --- |
| `findChords(score, { splitBars? })` | One `ChordSpan` per bar or half bar: `start`, `duration`, `measureIndex`, `root`, `quality`, `name`, `tones`, `carried` |
| `chordAt(chords, beat)`, `chordName(root, quality, keyFifths)` | Look up and name chords |
| `makeGroove(score, chords)` | The whole backing track as `BackingEvent`s in beats: `part` (`bass`, `chords`, `drums`), `sound`, `midi`, `velocity` |
| `patternFor(beats, beatType)` | The groove for a time signature |
| `Accompaniment` | Plays the groove through a `BackingInstrument` as a `practice-player` track. `setParts`, `parts`, `chordAt`, `chords`, `events` |
| `BackingSynth` | The built-in Web Audio band. `volume` from 0 to 1 |

### Bring your own sound

`Accompaniment` hands each sound to `instrument.play({ sound, part, midi, velocity, time, duration })`, with `time` on the audio clock and `duration` in seconds at the practice speed, and calls `instrument.stopAll()` on pause, stop and seek. Swap in samples or a native sound engine by implementing those two methods.

### With a microphone

The band is loud enough for a microphone to hear. If your app listens to an acoustic piano, tell the listener which notes the band is playing (every `play` call carries its `midi` notes) so it ignores them, and consider leaving out the chords part, whose notes sit where a beginner's right hand plays.
