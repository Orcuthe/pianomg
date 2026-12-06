# @pianomg/piano-connect

The Input settings shared by PianOMG and KeyQuest, so both apps say the same thing the same way.

- `INPUT_LABELS`, `INPUT_ABOUT`: the names of the inputs (None, Screen keys, Digital piano (MIDI), Microphone) and a line about each.
- `<pianomg-piano-connect>`: shows what's connected, how to connect by USB, and connects a Bluetooth piano with one button, using [`@pianomg/native-midi`](../native-midi). Each problem (no permission, Bluetooth off, Location off on older Android, an old pairing in the way…) gets a plain explanation and a button that fixes it. In a browser it explains what the browser can do instead.
- **Handing over**: "Let go of the piano" frees it for another tablet and says whether it's really free; this tablet then waits for "Connect" rather than taking it back. `handoverButton()` gives each app the same quick button beside its input chip.
- **Bluetooth check**: a button by the chosen piano. It asks the tablet what's really happening (`checkPiano()`), then, if the tablet is linked, asks for a key press. `diagnose()` turns the facts into a plain verdict (working, connected but silent, "connected" but the link has gone, free, can't be heard, held by another app, blocked) with what to do, and `checkReport()` gives text to copy and send, naming the tablet so several in one house can be told apart.
- `inputIndicator()`: the small line on the main page, such as "Input: FP-10 (Bluetooth) ✓".
- `compatibilityReport()`: a plain-text report of what the device can do and the recent Bluetooth steps, with nothing personal in it, to send when something won't connect.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). MIT licensed.
