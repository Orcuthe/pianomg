# @pianomg/piano-connect

The Input settings shared by PianOMG and KeyQuest, so both apps say the same thing the same way.

- `INPUT_LABELS`, `INPUT_ABOUT`: the names of the inputs (None, Screen keys, Digital piano (MIDI), Microphone) and a line about each.
- `<pianomg-piano-connect>`: shows what's connected, how to connect by USB, and connects a Bluetooth piano with one button, using [`@pianomg/native-midi`](../native-midi). Each problem (no permission, Bluetooth off, Location off on older Android, an old pairing in the way…) gets a plain explanation and a button that fixes it. In a browser it explains what the browser can do instead.
- `inputIndicator()`: the small line on the main page, such as "Input: FP-10 (Bluetooth) ✓".
- `compatibilityReport()`: a plain-text report of what the device can do and the recent Bluetooth steps, with nothing personal in it, to send when something won't connect.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). MIT licensed.
