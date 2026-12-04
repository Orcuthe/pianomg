# @pianomg/piano-roll

Falling notes onto a piano keyboard, drawn on a canvas from a MusicXML or MIDI score. Notes are coloured by hand, carry their finger numbers, and light up their keys as they sound. It can also draw just the keyboard strip, to sit under sheet music.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Works in browsers and Android WebViews (Capacitor). MIT licensed, no dependencies besides [`@pianomg/score-model`](https://github.com/Orcuthe/pianomg/tree/main/packages/score-model).

## Install

```sh
npm install @pianomg/piano-roll @pianomg/score-model
```

## Use

```ts
import { loadScore } from '@pianomg/score-model';
import { PianoRoll } from '@pianomg/piano-roll';

const score = loadScore(fileBytes);
const roll = new PianoRoll(document.querySelector('canvas')!, score, { beatsVisible: 8 });

// Redraw every frame from a @pianomg/practice-player PracticePlayer (position, muted hand and loop):
const stop = roll.follow(player);

// Or draw a frame yourself:
roll.render({ beat: 6, mutedHands: ['left'], loop: { start: 4, end: 12 }, pressed: [60, 64] });

// Show a wrong note: the key turns the `wrong` colour (pink), with its name on it.
roll.render({ beat: 6, wrong: [{ midi: 63, label: 'E♭' }] });
```

Size the canvas with CSS; the roll matches its pixels to the screen on every frame.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `mode` | `'falling'` | `'falling'` notes onto the keyboard, `'keyboard'` for just the lit keyboard strip, or `'notes'` for the falling notes alone |
| `range` | `'fit'` | Keys to draw: `'fit'` the piece (at least two octaves), `'full'` all 88, or `[low, high]` MIDI numbers |
| `beatsVisible` | `8` | Beats of music above the keyboard. Notes fall at the same spacing at any practice speed |
| `keyboardHeight` | a fifth of the canvas | Keyboard height in CSS pixels |
| `showFingering` | `true` | Finger numbers on notes |
| `suggestedFingering` | `null` | Extra finger numbers by note id for notes without one, such as `@pianomg/fingering`'s suggestions; drawn slanted |
| `showNoteNames` | `false` | Letter names on notes |
| `labelCs` | `true` | Label every C, with middle C as C4 |
| `showBars` | `true` | Bar lines and numbers in the falling area |
| `colors` | light theme | Any of `rightHand`, `leftHand`, `background`, `grid`, `label`, `whiteKey`, `blackKey`, `keyEdge`, `loop`, `pressed`, `wrong`, `noteText` |

Change options later with `roll.setOptions(...)`.

### Theming from CSS

`colorsFromCss(element)` reads `--pianomg-right-hand`, `--pianomg-left-hand`, `--pianomg-background`, `--pianomg-grid`, `--pianomg-label`, `--pianomg-white-key`, `--pianomg-black-key`, `--pianomg-key-edge`, `--pianomg-loop`, `--pianomg-pressed`, `--pianomg-wrong` and `--pianomg-note-text`, resolving `var()` and `light-dark()` (which a canvas can't use directly). Call it again when the theme changes:

```ts
roll.setOptions({ colors: colorsFromCss(document.documentElement) });
```

`DEFAULT_COLORS` and `DARK_COLORS` are ready-made light and dark sets.

## Other exports

- `roll.keyAt(x, y)`: the key under a tap, for an on-screen keyboard (works with `ScreenKeyboard` from `@pianomg/midi-input`).
- `keyboardLayout(low, high, width)`: key rectangles (`roll.keys()` gives the current ones).
- `fitRange(score)`, `isBlackKey(midi)`, `FULL_RANGE`.
- `notesInWindow(notes, from, to)` and `soundingKeys(notes, beat, gap?)`. When the same key is played twice in a row, the first note lets go `REPEAT_GAP` (0.15) beats early so the key visibly comes up between presses. When a key passes straight from one note to the next, as in Wait mode, the roll also leaves it dark for a tenth of a second.

## License

MIT.
