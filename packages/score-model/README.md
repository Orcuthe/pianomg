# @pianomg/score-model

Turn a MusicXML (`.musicxml`, `.xml`), compressed MusicXML (`.mxl`) or MIDI (`.mid`) file into one practice timeline: every note with its spelled pitch, start and length in beats, bar, hand, fingering and articulations, plus bars, tempo and dynamics.

It also checks every bar and flags any whose notes and rests don't add up to the time signature. That is the most common sign of a mistake made when scanning printed music (OMR), such as a missed dot or rest.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme). Works in browsers, Node 22+ and Capacitor apps. MIT licensed.

## Install

```sh
npm install @pianomg/score-model
```

## Use

```ts
import { loadScore, notesForHand, secondsAt } from '@pianomg/score-model';

const bytes = new Uint8Array(await file.arrayBuffer()); // .musicxml, .mxl or .mid
const score = loadScore(bytes);

score.title;            // "Minuet in G"
score.measures[0];      // { number: "1", start: 0, duration: 3, timeSignature: { beats: 3, beatType: 4 }, ... }
score.notes[0];         // { pitch: { name: "D5", midi: 74, ... }, start: 0, duration: 1, hand: "right", fingering: [5], ... }

for (const issue of score.issues) console.warn(issue.message);
// "Bar 3: Right hand (staff 1, voice 1) has 3 beats, but 4/4 needs 4. A rest or dot may be missing."

const leftHand = notesForHand(score, 'left');
const seconds = secondsAt(score, 16, 0.6); // where beat 16 falls when playing at 60% speed
```

## The timeline

All times are in **beats, where one beat is a quarter note**, counted from the start of the piece. Use `secondsAt` and `beatAt` to convert with the score's tempo changes and any practice speed.

| Field | Meaning |
| --- | --- |
| `pitch` | Spelled pitch: `step`, `alter`, `octave`, `midi` and `name` such as `"F#4"` |
| `start`, `duration` | Position and length in beats. Tied notes are joined into one note |
| `measureIndex`, `measureNumber`, `beatInMeasure` | Which bar, as an index and as printed, and where in the bar |
| `hand`, `staff`, `voice` | `"right"` or `"left"`, from the staff (treble = right) or clef |
| `fingering` | Finger numbers written in the score, 1 = thumb |
| `articulations`, `slurs` | Staccato, accent, tenuto, fermata and so on |
| `grace` | Grace notes take no time (duration 0) |
| `velocity` | Loudness 0–1 from dynamics (MusicXML) or velocity (MIDI) |

## Helpers

| Function | Use |
| --- | --- |
| `loadScore(bytes \| text, options?)` | Detects the format and parses it |
| `parseMusicXml`, `parseMxl`, `parseMidi` | Parse a known format |
| `secondsAt(score, beat, speed?)`, `beatAt(score, seconds, speed?)`, `bpmAt(score, beat)` | Tempo map |
| `notesForHand(score, hand)` | Practise hands separately |
| `notesInBars(score, from, to)` | Notes for an A–B loop |
| `notesSoundingAt(score, beat)` | What should be held down right now (for Wait mode) |
| `findSections(score, options?)` | Sections to practise and score: at rehearsal marks, double bar lines and repeat signs, otherwise four-bar phrases (a pickup joins the first). A section that plays the same printed bars as an earlier one has `repeatOf` (that section's index) |
| `playOrder(nav)` | The order written bars are played in, from each bar's repeats, endings and jumps |
| `sectionOf(sections, measureIndex)` | The section a bar is in |

Bars also carry `mark` (a rehearsal mark, such as "A") and `sectionEnd` (a double bar line or repeat sign closes the bar) when the MusicXML has them.

## MIDI files

MIDI stores sounds, not notation, so some things are guessed:

- **Hands:** with two or more tracks, the higher track is the right hand. With one track, notes at or above middle C go to the right hand (change with `{ splitPoint }`).
- **Spelling:** notes use flats in flat keys and sharps otherwise.
- **Bars:** laid out from the time signature. MIDI has no fingering, articulation or bar-length check.

## Not supported yet

- Repeats are played: repeat signs (and `times="3"`), first- and second-time endings, D.C. and D.S., al Fine and al Coda (from MusicXML's playback marks, or from the words alone). After a D.C. or D.S. the music plays through without repeats, taking the last ending. `measures` are the bars as played, each with `written` (its printed bar) and `pass` (1, 2...); `writtenMeasures` are the bars as printed. Bar problems are reported against the printed bars.
- Timewise MusicXML (rare) throws an error asking for partwise.
- Tuplets work, because positions come from MusicXML durations, but are not labelled.

## License

MIT. Dependencies: [@xmldom/xmldom](https://www.npmjs.com/package/@xmldom/xmldom) (MIT), [fflate](https://www.npmjs.com/package/fflate) (MIT), [@tonejs/midi](https://www.npmjs.com/package/@tonejs/midi) (MIT).
