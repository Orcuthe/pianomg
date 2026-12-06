# @pianomg/score-view

Real sheet music for practice: a cursor that follows playback, notes coloured by hand, finger numbers, letter names under the notes for early readers, and shading over looped bars. Tap a bar to jump there.

It draws with [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) (BSD-3-Clause) and reads the same file with [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model), so its positions are the same quarter-note beats that [`@pianomg/practice-player`](https://github.com/Orcuthe/pianomg/tree/main/packages/practice-player) uses.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Works in browsers and Android WebViews (Capacitor). MIT licensed.

## Install

```sh
npm install @pianomg/score-view @pianomg/score-model
```

## Use

```ts
import { ScoreView } from '@pianomg/score-view';

const view = await ScoreView.create(document.querySelector('#sheet')!, fileBytes, {
  colorByHand: true,
  fingering: true,
  noteNames: false,
});

view.score;                 // the timeline, ready for a PracticePlayer
const stop = view.follow(player);           // cursor and loop shading follow the player
view.onBarClick((bar) => player.seekToBar(bar));
```

Give the container (or `scrollContainer`) a fixed height with `overflow: auto` and the view scrolls to keep the cursor in sight.

Accepts `.musicxml`, `.xml` and `.mxl` files as bytes or text. MIDI files have no notation, so `create` throws a `ScoreViewError`; show them with [`@pianomg/piano-roll`](https://github.com/Orcuthe/pianomg/tree/main/packages/piano-roll) instead.

## API

| Member | What it does |
| --- | --- |
| `ScoreView.create(container, input, options)` | Read and draw a score |
| `moveTo(beat)` | Put the cursor on the note sounding at `beat`. Cheap enough to call every frame |
| `follow(player)` | Call `moveTo` and `setLoop` every frame from a player. Returns a stop function |
| `setLoopBars([from, to] \| null)`, `setLoop({start, end} \| null)` | Shade looped bars |
| `showLoop([from, to] \| null, { leadIn, copies })` | Write a loop out as the music the learner plays: the bars drawn round after round (4 rounds on a page), each after `leadIn` empty bars for the clicks before it (a number, or a list taken round by round, such as `[1, 0]`). The cursor moves on a round each time the music goes back. Returns a promise for the redrawn sheet |
| `restartLoop()` | Start a written-out loop again from its first round, such as when playback starts afresh |
| `showOnlyBars([from, to] \| null)` | Draw only some bars, as written once |
| `markPlayed({ pitch, near } \| null)` | Show a note the learner played, in the `wrong` colour (pink), just after the note under the cursor and on its staff (with ledger lines and a sharp or flat), so they can see where it is written. `pitch` is spelled (`{ step: 'F', alter: 1, octave: 4 }`); `near` is the MIDI number of the note that was due, to pick the staff. Clears when the cursor moves on |
| `onBarClick(listener)` | Taps on a bar, as a 0-based bar index |
| `setOptions(options)` | Change how the music looks; redraws (changing `layout` reloads: the promise says when it's drawn) |
| `measureIndex` | The bar the cursor is in |
| `osmd` | The OpenSheetMusicDisplay instance, for anything else |
| `dispose()` | Remove the music and listeners |

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `colorByHand` | `true` | Right and left hand in different colours |
| `fingering` | `true` | Finger numbers from the score |
| `suggestedFingering` | `null` | Extra finger numbers by note id for notes the score left without one, such as the `marked` suggestions from [`@pianomg/fingering`](https://github.com/Orcuthe/pianomg/tree/main/packages/fingering). Drawn slanted in the `suggested` colour, where the score's own numbers go |
| `noteNames` | `false` | Letter names under the notes |
| `title` | `false` | Title and composer above the music |
| `zoom` | `1` | Size of the music |
| `layout` | `'page'` | `'page'`: lines down the screen with a cursor that moves note to note. `'line'`: the whole piece on one line that slides from right to left past a fixed play line, each note reaching it as it is due. Bars are drawn the same width, so the music moves at a steady speed; repeat signs are read straight through |
| `playLine` | `0.25` | Where the `line` layout's play line sits, as a fraction of the width from the left |
| `lineLeadIn` | `1` | Empty bars before the music in the `line` layout. With a player's count-in (`countIn.beatsLeft`), the music slides in during the count |
| `followCursor` | `true` | Scroll to keep the cursor in view |
| `scrollContainer` | the container | The element that scrolls |
| `colors` | light theme | `rightHand`, `leftHand`, `ink`, `cursor`, `loop`, `noteName`, `wrong`, `suggested`, `playLine` |

## Notes

- `placeOnStaff(pitch, clef)` is exported too: where a note sits on a five-line staff, and its ledger lines.
- `layoutMusicXml(xml, bars)` and `loopLayout(from, to, copies, leadIn)` are exported too: they rewrite a MusicXML score as a new run of bars (repeated bars, empty bars, repeat signs taken out), restating clefs, key and time where the music jumps and dropping ties and slurs cut off by a jump.

- Repeats: the score plays repeats (see score-model). On the page the music is drawn as printed and the cursor goes back to the repeat; on the line, and in written-out loops, the repeat is written out as the next music to play, with repeat signs, segno, coda and D.C./D.S. words taken out. Taps give the bar as played.
- OpenSheetMusicDisplay adds about 1.3 MB (minified) to an app. Load this package only on screens that show sheet music.

## License

MIT. OpenSheetMusicDisplay is BSD-3-Clause.
