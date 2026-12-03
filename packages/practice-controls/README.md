# @pianomg/practice-controls

Big, child-friendly controls for piano practice, as standard Web Components: play and pause, practice speed, which hands to hear, A–B loop, metronome and count-in, and a switch between ways of showing the music. They work in any page or framework, with no dependencies.

Give them a [`@pianomg/practice-player`](https://github.com/Orcuthe/pianomg/tree/main/packages/practice-player) `PracticePlayer` and they drive it and stay in step with it, even when something else changes the player.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Works in browsers and Android WebViews (Capacitor). MIT licensed.

## Install

```sh
npm install @pianomg/practice-controls
```

## Use

```html
<pianomg-practice-controls id="controls"></pianomg-practice-controls>
<pianomg-view-mode value="both"></pianomg-view-mode>
```

```ts
import { defineControls } from '@pianomg/practice-controls';

defineControls();
document.querySelector('#controls')!.player = player;

document.querySelector('pianomg-view-mode')!.addEventListener('change', (e) => {
  showView((e as CustomEvent).detail.value); // 'sheet', 'both' or 'falling'
});
```

## Elements

| Element | What it does |
| --- | --- |
| `<pianomg-practice-controls>` | All five panels below in one responsive grid |
| `<pianomg-transport>` | Play/Pause, Back to start, and "Bar 3, beat 2" |
| `<pianomg-tempo>` | Speed as a percentage with the beats per minute, a slider and presets. Attributes `min`, `max`, `step`, `presets` ("50,75,100") |
| `<pianomg-hands>` | Left, Both or Right |
| `<pianomg-loop>` | Loop bars on or off, with from and to bars. The range is kept while the loop is off. Add `compact` to show the bar choices only while the loop is on |
| `<pianomg-click>` | Metronome and count-in. Attribute `count-in-bars` (default 1) |
| `<pianomg-view-mode>` | A switch between views. Attribute `options` ("sheet:Sheet music,both:Both,falling:Falling notes") and `value`; fires `change` |

Each player element has a `player` property and a `refresh()` method. Any object with the members in `PlayerLike` works as the player, so the controls can drive another audio engine.

## Looks

The controls use large touch targets (48 px by default) and full keyboard support. Change their look with custom properties on the page:

`--pianomg-ink`, `--pianomg-muted`, `--pianomg-surface`, `--pianomg-panel`, `--pianomg-edge`, `--pianomg-accent`, `--pianomg-on-accent`, `--pianomg-focus`, `--pianomg-radius`, `--pianomg-target-size`, `--pianomg-font`

The defaults follow the page's light or dark `color-scheme`. For finer changes, style the exposed parts, such as `pianomg-transport::part(play-button)`.

Labels are in English for now.

## License

MIT.
