# Roadmap

What is built, what comes next, and ideas parked for later. The original design brief, the "Master Product & Technical Brief: Open-Source Piano Note-Fluency RPG", is the source for the buildings and their teaching purpose; this file records where things stand and the decisions taken since.

## Principles that hold throughout

- **Real notation only.** Everything the child reads is a note on a real grand stave. No falling bars and no letter names on noteheads.
- **Gear helps at the margins and never reads for the child.** A better weapon means fewer notes to read, never no reading.
- **Time pressure only once notes are known.** The engine's readiness check decides when a clock is fair.
- **Offline, no accounts, nothing sent anywhere.** Any feature that would break this needs its own privacy design first (see Friends).
- **No guilt mechanics.** Nothing sickens, leaves or is lost because a day of practice was missed.

## Built

- **Drill engine** (`@pianomg/drill-engine`): one-at-a-time drills, and several notes live at once (`TargetSession`). Records accuracy, speed and mix-ups per note, and brings weak notes round more often.
- **Microphone and MIDI**: room check, a confirm check that ignores knocks and voices, forgiving octaves on the microphone, and USB and Bluetooth MIDI in both Android apps (Bluetooth found and reconnected by the app itself, with plain help for each problem).
- **Input settings, the same in both apps** (`@pianomg/piano-connect`): None (PianOMG only), Screen keys, Digital piano (MIDI), Microphone; checks shown only for the input they concern; an indicator on the main page; a compatibility report to send when something won't connect.
- **KeyQuest app**: players, the village, a practice room.
- **The Forge**:
  - three doors (weapons, armour, special items), each a rack with one slot per item: forged (the best one made), ready, locked (with what it needs), or a mystery silhouette for the next few tiers;
  - an item page: the metal, then practise, forge or reforge, and master forge, each with a checklist of what it needs. The Master Forger explains the rules: a welcome for new smiths (and "?"), and what's still to do at every locked door;
  - practice has no clock and makes nothing: it passes when every note is right first time (armour, being more notes, allows a slip in twelve). Three passes in a metal open it for hot forging (copper, the way in, one); one pass of an item opens that item. A little gold for practice;
  - one of each item on the rack: a reforging replaces it only if better (the skill counts either way), and a piece can be sold for gold or smelted for some metal back;
  - hot forging, after a count-in, makes the item from ingots; a Flawless one opens the master forge (no landmark lines, a fiercer heat, more strikes, no potions) for a Master-forged piece;
  - fourteen metals in five tiers, each a stage of reading; metal comes from raiders and journeys, finer metals rarer and later, tougher and more exacting;
  - 27 weapons and 26 pieces of armour (all metal), five tiers each; weapons train speed, armour steady reading on a beat;
  - special items, forged by reading both staves in turn: a grappling hook (Traversal: a missed note is a stumble, not a splash) and, in precious metals, rings and amulets whose charms bring more gold, more scraps and finer metal;
  - a new item takes both the skill (the one before it forged Fine) and its blueprint, pieced together from scraps.
- **Defend the Village** (single player): it opens on the village green (right hand only, around treble G, widening by wave). The tower stands at the left, its carved clefs the stave's clefs; every raider comes in from the right, vultures carrying the treble's boulder-notes and ogres the bass's. Arrows smash armour or cut ropes, never creatures. Tough attackers need several hits, each on a new note a few steps away, so a weaker weapon means more reading. Vultures fly in a convoy. Waves, gold, metal and blueprint scraps.
- **The Alchemy Lab**: calm, untimed brewing from each child's weakest notes (and both notes of a pair they mix up), into four potions: clarity (every landmark lit, the Cs too), mending (repairs a breach), steady hand (wrong keys at the Forge leave no crack) and slowing (raiders stand still). First-try accuracy sets the strength. Before a battle or a hot forging the child chooses potions to take; each works by itself when needed (hands stay on the keys), and any not needed go back on the shelf. Gold buys rare ingredients, shelf space, and potions ready-made (dear).
- **Traversal**: journeys to music. A made-up tune from the child's notes, one hand at a time (treble for the right, bass for the left), with a backing track; the child plays the gold notes in time, each judged as a sure step, a wobble (early or late), a stumble (a wrong key first) or a splash (missed). Four stages (the last note of each bar, any one note, two a bar, whole bars) and a tempo that creeps up. Gold, and metal and scraps found on the way. A timing check in Settings allows for each piano's or microphone's delay. With the microphone the backing is drums only and the app's own notes are muffled for the listener.
- **The Crystal Caves** (December 2026): the first of the new exercises, rhythm tap. A made-up rhythm scrolls by on one line with a click on every beat; the child taps it on any key, and each tap on time lights a crystal (spot on, a wobble, or missed and left dark). A tap where no note starts flickers the cave and costs half a note, so tapping every beat doesn't pass. Four stages, as in Traversal: crotchets and minims, rests, quavers, dotted rhythms; the tempo creeps up from 60 to 100. Gold, and now and then a blueprint scrap. Next: the same exercise on the trail in PianOMG, with a piece's own rhythm.
- **Key Dash**: a race through twenty notes, modelled on Note Rush's game. Six levels plus your own notes, stars by average time per note, best times per player, optional landmark hints, and a clock that can be hidden.
- **Goals in every game and mode** (both apps): what success is, said before starting and kept on screen, worked out from the real pass marks; a gentle word when it's out of reach this time ("Once more!" in Copy me).
- **Bluetooth for several tablets** (both apps): a Bluetooth check with a plain verdict, a watchdog that notices a lost link, "Forget" that really lets go, "Let go of the piano" for a clean handover to another tablet, and letting go after a minute in the background.
- **PianOMG listening**: "I can't hear you" when nothing arrives (Play in time slows then stops; Copy me doesn't mark a silent turn), and notes that light up green, gold or grey as they're judged, with the word ("Perfect!", "A bit early") on the note.

## First: a Bluetooth review (both apps)

Put first by Sam on 7 December 2026, ahead of the rest of the one-app plan. Bluetooth keeps failing when the boys pass the FP-10 between tablets: on 7 December Morrie played, then left his tablet in standby without letting go; Woody's tablet then said "Connected: FP-10" but heard nothing. Its check found the app holding the piano for 7 s, Android saying the link had gone, no notes or bytes ever arrived, and the piano advertising itself as free. The review covers Bluetooth in the round, in both apps (and the merged one):

*Built (December 2026, #80 and #81): letting go at once on standby or leaving the app, "connected" only once Android confirms the link (retried once, then plain help), never sharing a dead link, a watchdog that notices a lost link in about 4 s, "Let go of the piano" beside the input chip, and a Bluetooth log kept on each tablet (named, kept between runs) sent with the Bluetooth check. Still open: letting go sooner when a tablet is left awake with the app open (it now lets go when it sleeps, after 10 minutes), and whether pairing the FP-10 in Android's settings matters.*

- **Why it happened, as far as the code shows**:
  - *Letting go in standby*: letting go after a minute in the background uses a delayed timer, which doesn't run while the tablet sleeps, so a tablet put into standby can hold the piano indefinitely.
  - *"Connected" too soon*: the app says "connected" as soon as Android hands over the piano, before the link is confirmed or anything has arrived.
  - *A slow watchdog*: it needs two "gone" answers five seconds apart, so a dead link shows as connected for at least 10 s.
- **Checks when connecting**: "connected" only once Android confirms the link and the piano answers (asked for a reply where it can be, or the first note otherwise). A link that dies within seconds is retried once by itself, then the pupil is told plainly what to do. Faster detection of a dead link, and nothing marked while the link is in doubt.
- **Letting go by itself**: at once when the screen goes off or the app is left (reconnecting by itself on return), not on a timer; when a practice ends; and where possible when another tablet asks for the piano. Also find out whether the FP-10 being paired in Android's own Bluetooth settings makes things worse.
- **Sleep when left on the piano** (agreed 9 December 2026): after about 10 minutes with no notes, taps or music, the app dims the screen behind a dark "Asleep" screen, lets go of the Bluetooth piano, closes the microphone and rests the sound; a tap wakes it and takes the piano back. It never keeps the screen on (the tablet's own timeout still applies). Also for battery: the falling notes are redrawn only when something changes, and the sound engine rests after a minute's silence or in the background. *Built.*
- **Android's Back button** (agreed 9 December 2026): closes what's open, else pauses the music, else goes back a screen; on Your pieces the app goes into the background rather than closing. *Built.* (The separate KeyQuest app is no longer kept up to date: KeyQuest is part of PianOMG.)
- **Better reports**: a Bluetooth log kept on each tablet (connects, drops, standby and return, retries, bytes, Android's link state, timings), shareable as one file from Settings. Each tablet is named, so logs from two tablets can be read side by side. The Bluetooth check's verdict always agrees with the status line above it.

## Next: one app, pieces into quests

Planned in [PianOMG and KeyQuest: one app, pieces into quests](https://claude.ai/artifact/ErXE4mtGaGgx1yDk21MkXo) (7 December 2026), from Sam's Traditional learning path assessment and his KeyQuest evolution notes. Decided:

- **One app**: KeyQuest sits inside PianOMG behind a KeyQuest button (visible by default; a parent can hide it), sharing pupils, pieces, input and the note record. The separate KeyQuest app is retired: progress carries over by code (old app: Settings › "Move to PianOMG"; inside PianOMG: Settings › "Bring progress from the KeyQuest app"), and CI stopped building its APK on 10 December 2026. Nothing is shared between siblings: each pupil has their own quests.
- **Starting a piece**: Traditional asks "Have you started learning this?"; if so, one Play Along of the whole piece at 80%, At My Own Pace and marked as it goes ("That's as far as I've got" ends it), sets where each section starts. (Was Show me, with no live marks, until December 2026.)
- **Whole-piece runs are all Play Along** (December 2026): the "I've already started" run, the piece at full speed with the band, and any later performance run are Play Along with different settings, not exercises of their own. A performance-style run (no app playing, keep going through slips, recording) may come back as Play Along settings, and as KeyQuest's boss fight.
- **A shared diagnostic engine**: from the score (map, repeats, a probably-hardest bar, tie-safe loops, unpitched notes as taps) and from the playing (why a section went wrong: notes, rhythm, one hand, a join, speed, recovery), choosing the fix.
  - *Built (December 2026)*: `@pianomg/piece-diagnosis`. From the score: key, time, tempo, each bar's difficulty and why (including off-beat rhythm), the probably-hardest bar and the other tricky spots, the hands' ranges and positions, a 1–10 difficulty rating (Twinkle 1, Hip-hop 5), and tie-safe loop starts. From the playing: notes, weak hand, rhythm, joins, recovery, coordination (digital piano) and speed, at most two per section, each with its fix. Shown so far as a line on the piece page and a "why" line on the report. Unpitched notes *built (December 2026)*: x-noteheads (such as Hip-hop's finger clicks) and unpitched notes are taps, played on any key in time (both hands clicking together is one tap); they sound as a dry knock, not a piano note, show on the falling notes as a small ring with a cross, light no key, and are left out of fingering, the band's chords, and the hands' ranges and positions. Still to do: loops actually starting tie-safe, and keeping each run's results so "sure" and speed diagnoses can draw on earlier runs.
- **The Traditional trail**: the teacher's six stages on the piece page, per section, with drop-backs chosen by diagnosis and goals shown for each stage. Plain teacher-style stage names; a pupil can skip ahead a stage.
  - *Built (December 2026), first version*: phrase by phrase (about eight bars, grouped from four-bar chunks; a chunk starts where earlier music returns written out, and identical music is learnt once). Preview; Copy me per chunk (a chunk like an earlier one only on the bars that differ); the notes over the phrase; each tricky spot on its own (a loop never starts mid-tie); the phrase in time from 60% (+10% to 80%, then +5%), with drop-backs from the run's diagnosis (wrong notes back to the notes on those bars, a hold-up to that join, otherwise slower); each join twice cleanly at full speed; then Shape it (a checklist from the piece's markings), the whole piece at full speed (a weak phrase tidied first), and Perform (no marks or words while playing). The piece page shows each phrase's place on the trail. The Preview ends with the piece's info card (facts; how it's built, with what repeats and what's alike; what to watch out for, in order; the feel; the hands; the markings; how they'll learn it), also under "About this piece"; while the whole piece is heard, a strip lights each part. Every step says why on its start card and on the report's Next button, and has its own pass rule on the goal line. Tap the rhythm (December 2026): after Copy me, each phrase whose rhythm is more than plain crotchets and minims is tapped on any key with the click, one tap per onset (both hands together are one tap), until “Great!”; its best score is kept in the plan, not as a run of the notes. Still to come: Copy me with each hand separately, short bursts at full speed, cold starts from landmarks, skipping ahead a stage, and Perform with the falling notes and keyboard hidden.
- **Quests from a piece**: a piece unlocks as a quest once it has been added in PianOMG and its Listen step completed there. A quest is the trail in costume (opening, gate trials, joins, the climb, the finale), made of existing mini-games seeded with the piece's notes and new ones (rhythm tap, join the joins, hands together, the climb, Perform). Copy me joins KeyQuest: one costume is learning a spell, cast on the boss when those bars are played well in the finale. The boss is defeated at "Great!"; zero mistakes is a Flawless victory.
  - *Revised (8 December 2026)*: the Preview stays in PianOMG; a piece can be added as a quest once it has been listened to all the way through there and its info card looked over. A quest opens with note trials that can't be skipped: village games made from the piece's notes (the Forge, Key Dash, the Alchemy Lab). Each passage's game is chosen automatically from the difficulty map: plain passages get Traversal over the piece's own bars; the rest get Copy me in one of its concepts. The trickiest one or two parts (the key bits) are learnt with a concept that has a finale payoff, such as a spell cast on the curse or a combo move with a weapon won earlier in the quest; other concepts (an echoing canyon, a mimic bird, a mirror lake) have none. Learning a key bit counts as Copy me on the trail and back; one copied on the trail is known but proved afresh (in time, “Great!” at 70%). Every game has several concepts, kept with the games as data in one catalogue the quest builder reads, never naming one itself: checks fail the build if an entry is incomplete or a stage has no game, and a quest keeps the concepts it was built with. Quests are the only place for these: the village is for skills that apply to every piece, mainly reading notes. New mini-games to make: hands apart then together, cold starts, short bursts at full speed, spot the difference.
- **Many names for each exercise**: each name (with its own idea and graphics, never its own mechanics) is tagged with the environments it suits, so one name can turn up in several. A quest has an environment (fantasy only: forest, sea, mountains, desert ruins to begin) and picks a fitting name for each exercise, preferring ones the pupil hasn't met lately. The trail's stages get fantasy names too. Nothing is hurt: bosses are curses, storms or enchanted giants.
- **Skipping in KeyQuest**: allowed, but a trial simply skipped pays nothing; one skipped by passing a benchmark or gate pays in full.
- **Stories without AI**: templates steered by the title's words and the music's character (key, tempo, metre, range).

### Quests, revisited (agreed 29 December 2026)

Quests are back on (they were on hold). Sam's decisions:

- **A piece is a quest**, as long or short as the piece. Longer pieces are quests in chapters; the design allows chapters from the start, even while version 1 uses short pieces.
- **Quest progress is trail progress**: one record. A stage done in PianOMG shows as done in the quest, and the other way round.
- **Learning in costume, not just the piece in costume.** The village is general, unfocused practice; a quest is exercises tailored to its piece, chosen from the app's assessment of the piece (which bits will be tricky, and how best to learn them). A quest is a fairly random mix of:
  - *village places visited for the quest*: forging a quest-specific weapon at the Forge, learning the quest's spell at the mage's tower, brewing a potion at the Alchemy Lab, all on the piece's own notes;
  - *the quest's own parts*: crossing a river, surviving a raid on the camp and so on (nothing living is hurt: notes are struck, not creatures).
- **Re-assessing as the pupil goes**: if the app judged the tricky bits wrongly, or a pupil struggles on a bit, the quest adds a side quest aimed at that bit; a bit expected to be hard but passed first time is cleared early, with its rewards.
- **Rewards for genuine practice as well as success**: unique weapons; spells learnt raise a magic level, which opens magic titles and robes; better clothes, armour, accessories and pet appearance. Practice that is genuine (real attempts, not key-mashing) earns something even before a pass.
- **Spells are Copy Me in costume**, modelled on learning a spell in Hogwarts Legacy (Sam's report, 29 December): the mage casts and a glyph draws itself, the pupil echoes it, each note in time lights the next point of the glyph, an ember at the beat's pace follows behind, a wrong key stalls rather than fails, and a fizzle retries at once with no penalty. The glyph is the passage's own shape, so every spell looks different. Learnt spells are cast in the finale.
- **Spells in detail** (agreed 29 December 2026):
  - *On the stave*: the spell's notes sit where they are printed, in both clefs, joined one to the next by a curl of about three-quarters of a circle (above for the right hand, below for the left, kept small enough not to hide the music); each curl draws itself as its note is played.
  - *Learnt in rounds*: the mage casts it at full speed, then the pupil learns it from 50%, getting the notes right with the music waiting, then faster in about five rounds to full speed, the ember following at each round's speed from the second round. The mage plays each round's speed first.
  - *Charge*: each round passed (once at "Great!") charges the spell; full speed passed twice in a row charges it fully, as Copy Me's rule. A part-charged spell can be cast in the finale with less effect; the charge is kept between sessions. A failed round is tried again; two in a row drop back a speed.
  - *Proposed, to confirm*: longer tricky passages get a different exercise, building a bridge plank by plank (each plank a chunk learnt with Copy Me, possibly laid from the far end), then crossed in the same rounds. Hands chosen by the music: a hand repeating a pattern learnt earlier in the piece is played by the app in the slow round while the new hand is learnt; hands sharing one line play together from the start; new material in both hands goes hand by hand, then together.
- **Difficulty rating** (agreed 29 December 2026): the app suits pupils up to grade 3 or 4, so 10 is a grade 4 exam piece; a grade 1 piece is about 3, grade 2 about 5, grade 3 about 7 to 8. Length doesn't raise the rating (it sizes the quest). To calibrate against out-of-copyright pieces at known grades.
- **The map**: wanted; Sam has done some work towards it; to revisit later.
- **Scope**: any sensible order, as long as it gets there.
- **Grade 1 pieces must work**, such as The Wind (Piano Safari; copyrighted, so never committed: test fixtures are made-up). Checked 29 December: it reads, but needed hands taken from "LH"/"RH" marks where the hands cross and fermatas held rather than kept in strict time (both #130), a difficulty rating calibrated to grades (it rates 8 of 10), and the sustain pedal in the app's own playing.

The exercise names table (each exercise's village version and its quest names, ideas and environments) is in the plan, [PianOMG and KeyQuest: one app, pieces into quests](https://claude.ai/artifact/ErXE4mtGaGgx1yDk21MkXo), under "Many names for each exercise"; the quest builder's catalogue is to be built from it.

Build order: one app; starting a piece; (the Bluetooth review, above, comes next); the diagnostic engine; the trail; new exercises one at a time; Copy me in KeyQuest; quests version 1 (short pieces); quests grow.

## Next: from the Yousician assessment (December 2026)

Ideas taken from an assessment of how Yousician teaches and measures piano playing. It reads as a second-hand summary, so details are to be checked as we go.

**Casual is the Yousician-style path, made only of what Traditional has** (agreed December 2026). Of the two learning styles, Traditional follows the teacher's method; Casual is meant to be as close to Yousician as the app can make it. It is not a separate way of practising: Play in time is modelled on Yousician, and Casual is Play in time with presets, on the whole piece.
- **The whole piece, not chunks** (agreed 8 December 2026), as Yousician offers a song: Carry on is the whole piece in Play in time from 75%, faster after a good run (80 or more), slower after a poor one (under 60), until it goes well at full speed, the run for full stars. Each run is marked section by section. Casual has one way through: the piece page shows Carry on (and the tricky-section suggestion), with no separate Play it through. *Built (December 2026).*
- The weakest section of the last run, if it went badly, is offered on its own ("Bars 9–12 were tricky: practise just those?") on the piece page and the report; the pupil chooses, and Carry on stays with the whole piece. Once that section goes well on its own, it isn't offered again. *Built.*
- The Yousician-style features become Play in time settings, open to either style: speed that adjusts itself (finer steps, closer to Yousician's), points that build with a run of right notes, backing, and a clear split between practice runs and a full-speed run for stars.
- Casual's presets: automatic speed on, from 75%; scrolling music; backing on; run points on; note names and finger numbers on; its own thresholds (faster at 80, slower at 60).
- **Speed steps and presets** (agreed 9 December 2026). Casual moves in 5% steps between runs (75, 80, 85 … 100; 10% after a very good run, 90 or more; 5% slower after a poor one). Traditional keeps 10% steps. A Play in time setting speeds a loop up as it goes: each good round 5% faster (10% in Traditional), a poor one back down, to full speed; on in Casual, off in Traditional. Copy me's speed is left as it is for now. The speed buttons become a "− 80% +" control in the same steps, always showing the speed; reaching full speed says "Full speed: play for stars". Backing on in Casual (drums only with the microphone, which would hear the band's notes as the pupil's); note names and finger numbers are Play in time settings, on in Casual, off in Traditional. Run points are not wanted for now.
- In Traditional these features default to off, so careful work stays calm; either pupil can switch them. They sit in the "…" panel, keeping the main controls simple.
- After two poor runs, Casual suggests Copy me on the weakest section instead ("Bars 9–12 are tricky: want me to show you?"); the pupil chooses. It no longer switches on its own. *Built.*
- **Tap a section to practise it** (agreed 9 December 2026), as Yousician lets you tap a part or its stars: each section's stars (Casual) or each phrase of the trail (Traditional) on the piece page, and each section on the report, starts Play in time on those bars, at the speed they were last played in time. On Casual's piece page the weakest section is marked "tricky" in the stars, in place of a separate button; the report keeps its suggestion, and Copy me's suggestion stays a button. *Built.*
- **Wait for me** (agreed 9 December 2026): Play in time waits for the pupil on learning runs below full speed (it eases to a stop a little after a note not yet played), and keeps a steady tempo on a full-speed run, the run for stars, as Yousician's Practice and Play modes split. A note the music had to wait for counts as late. Settings: Below full speed (default), Always, Never. Learn the notes is in effect Play in time waiting; it becomes that setting when the underlying exercises are merged. *Built.*
- **Learn the notes merged into Play in time** (agreed 9 December 2026): the exercises are Listen, Copy me and Play in time. Play in time has an "At my own pace" switch beside the speed: the music waits for each note, marked on notes and timing as Play in time is (a note it waited for counts as late). Own-pace runs are kept as notes runs (up to two stars), and the trail's notes steps turn the switch on, at 60%. A piece left in Learn the notes opens in Play in time at own pace. Show me still uses the old waiting exercise underneath, for now. *Built.*
- **Play Along, with Show me and Perform folded in** (agreed 10 December 2026). Play in time is renamed Play Along (its timing can be tailored so much). Show me goes: "Have you started learning this?" → yes starts Play Along on the whole piece at 80%, At My Own Pace, marked as it goes, and each section's score sets where it starts. Perform is a Play Along run too: full speed, the music doesn't wait or play the pupil's part, and now marked as it goes; it is still recorded as the performance. The old waiting exercise underneath Learn the Notes is gone. Mode names are capitalised in the app: Listen, Copy Me, Play Along, At My Own Pace, Wait for Me. *Built.*
- **No Learn the notes step after Copy me** in the Traditional path: Copy me passes only with the notes right and in time, so it has proved them. Hands together after each hand alone goes straight to Play in time slowly, which waits. At My Own Pace (was Learn the notes) is the fallback when Play Along finds wrong notes. *Built.*
- **Copy me** (agreed 9 December 2026): picking a section already learnt copies the whole section as one chunk (one still to learn starts the two-bar learning); Loop picks any bars to copy whole; then back to where the learning had got to. Copy me waits for the pupil in their turn (on by default, a switch in Settings); a note it waited for counts as late, so passing still needs the notes right and in time. Waiting four seconds with nothing heard stops and says so. *Built.*

1. **Holding notes for their length.** Judge when a note is let go, not only when it starts: a minim played as a crotchet isn't right. On the falling notes, a held note's bar fills as it's held; let go early and the fill stops there, the rest grey if a little short, red if cut off very early (and it counts for less). The digital piano already reports releases; the microphone can only roughly. *Built (December 2026), on a digital piano only* (the microphone can only guess when a note stops, and screen keys are tapped), and broad on purpose (agreed 10 December 2026: right notes matter far more, and a length far wrong would sound wrong to the pupil anyway): minims or longer, not staccato, tied notes as one. Only a note let go before 40% of its length counts as cut off (a minim let go within its first beat), costing a quarter of that note; anything longer is fine. The sustain pedal counts as holding. On the falling notes the part still to come keeps its colour while held and turns grey if cut off; "Hold that one a little longer" is said, gently. Copy Me judges holds too; tapping a rhythm doesn't.
2. **Seeing each hit.** Colour says whether the note was right, the word says the timing. Built (December 2026) on the sheet music, the falling notes and the keyboard alike: perfect gold (metallic), right green, early or late green with a smaller swell and the word in amber, missed red. On the falling notes only the copy of a loop being played now is marked. On the keyboard a key played right lights gold or green for a moment; a wrong one lights pink with its name, and a stray key beside a right chord lights alone. How long a note is held shows on the falling notes too (item 1).
   - A perfect note glows once and gives off a small gold cloud that drifts out and fades, on the sheet music and the falling notes (agreed 10 December 2026, instead of a run of good notes making the gold richer). *Built.*
3. **Gold for a flawless section.** Above "Great!": every note right and tightly in time earns a section a gold mark (KeyQuest's Flawless victory is the same idea). *Built (December 2026)*: at full speed, every bar with notes right with none early, late, missed, wrong or cut short; "Flawless!" in the report, and a gold ✦ beside the section's stars, kept once earned.
4. **Coming back for missing stars.** Pieces with stars still to win are suggested again later, alongside the light rotation of learnt pieces. *Built (December 2026)*: "Come back to" at the top of Your pieces: the piece nearest to all its stars, once left two days or more ("2 stars to win · last played 4 days ago"), and a piece with all its stars left a week or more ("Keep it fresh"). A piece played in the last couple of days isn't suggested; at most one of each.
5. **The microphone and chords.** With the microphone, a chord counts if its top and bottom notes are clear, rather than every note. *Built (December 2026)*: a chord of three keys or more (in the hands being played); once the microphone hears its top and bottom notes, the notes between count as those two went (the later of the two), and one of them heard after all isn't a wrong note. A missed top or bottom note leaves the middle notes to be heard themselves. A digital piano still needs every note.

Kept as it is: stars below full speed or in Learn the notes are capped at two, rather than none (kinder for young beginners). Also noted: Yousician doesn't follow a drifting pupil either; its test mode is strict, with a backing track to keep time against. That bears on how Show me and Perform should keep time (still to be thought through).

### Timing in Show me and Perform (December 2026; both since folded into Play Along)

A fixed timetable marks a pupil who drifts steadily off the beat wrong for every note after, so Show me and Perform weren't fair. For now:

- **Recordings**: every marked run is recorded on the tablet (the notes due; each key pressed and released, when, how hard, and where the music was then). The last 20 are sent from Settings, Advanced, "Send practice recordings".
- **Show me waits for the pupil** (as in Learn the notes), with no click and nothing said, and times each bar. A part is secured only with the right notes *and* roughly the beat (no more than half as long again as in time); right notes with long pauses are "Nearly there".
- **Perform is stood down.** The trail ends with the whole piece at full speed with the band.

Also part of it (agreed 9 December 2026): judge against the music as heard, not as sent. The sound takes a moment to leave the tablet's speaker, and a pupil plays with what they hear, so on a tablet with a long sound delay they are judged a little late. Use the delay lined up in "Sound and picture" (Settings), else the one the tablet reports, in the judging too, and measure the piano's own delay against it.

Next: the proper fix, matching what was played to the music after the run (sequence alignment), designed and tested against the recordings. Its report: notes right, steadiness and drift, pauses and where, note lengths, restarts. Then a performance run (as Play Along settings) could come: the click off after a one-bar count-in, a pass on any steady speed within about 15–20% of the marked tempo, and a restart making it a rehearsal.

### One layout for Listen, Copy Me and Play Along (agreed 10 December 2026)

The three exercises had grown apart: Copy Me's card said "two bars" whatever the bars, the start card had no way to change anything unless the piece page had chosen the step, Done in the Loop panel threw the choice away, and picking a section in Copy Me quietly started with its first two bars. Agreed:
- **One start card**: the same rows in the same order, each changed on the card itself (Start begins with what it shows): Bars (with Loop on or off), Hands (your part; in Listen, what you hear), Speed, and one row of the exercise's own (At My Own Pace in Play Along, Wait for Me in Copy Me). The words use the real bars ("I'll play bars 3–4, then you copy them").
- **One strip while practising**: Your part, Speed, Loop, then the exercise's own row, in the same places in all three. Loop starts off in Listen and Play Along, on in Copy Me (which always goes round its bars). Copy Me's own panel goes; its speed is the shared control.
- **One bars chooser**: sections and "choose your own bars", from the Loop button and the card's Bars row alike. Done keeps what was chosen; only Stop looping undoes it.
- **Copy Me and new sections**: a section not yet learnt is still learnt two bars at a time, but said plainly ("Section 1, two bars at a time: bars 1–2 first").

### The scrolling marker and the notes (12 December 2026)

Woody found the place marker over the second note while the first was playing. In the scrolling layout the music slides past the marker at a steady pace, but the notes inside each bar are spaced for reading, not by time (short notes get more room per beat than long ones, and accidentals, chords and beams take room too). The bars are drawn in proportion to their length, so the bar lines arrive on time, but notes within a bar drift: measured, even crotchets reached the marker up to 0.3 of a beat early, and a minim after four semiquavers up to two-thirds of a beat late. The page layout is not affected (its marker jumps note to note and was over the right note every time).

- **A hard requirement (Sam)**: the music moves past the marker at a constant speed. A fix that varied the speed to bring each note on time (#122) was not taken.
- **The falling notes are an aid, never something to rely on**: they time well and are there if needed, but the pupil should be able to work from the sheet alone.
- **Built (#124, then widened 13 December)**: every note glows in the marker's orange (keeping its own colour; the right hand is already that orange) from when it is due until it ends, in both hands and both layouts. Head, stem, flag, dots and sharps or flats light together; a beam or tie with the last note it joins; only the head swells. The scrolling marker is a soft band as wide as the piece needs for every note to be comfortably inside it when due (the furthest any note drifts, either side, plus a notehead and a half; at least a beat, at most four), still at a constant speed.

### Notes late or bunched on a phone (29 December 2026)

Sam heard notes delayed and played over each other on his phone in a long piece (Kids, 152 bars). Measured with the CPU slowed to a phone's pace: the app plans its notes only a quarter of a second ahead, and when the phone is busy for longer than that, the notes due in the gap go out late, together. Two causes found: drawing the scrolling layout (one picture 32,767 pixels wide, the most a browser allows, with 13,000 parts: the first frames take up to 0.8 seconds on a phone) and, to a lesser degree, any long redraw.

- **Built (#128)**: the app plans 0.6 seconds ahead instead of 0.25, so a busy moment up to that long goes unheard. A speed change or a hand muted while playing takes back the notes planned but not yet begun and plans them again, so the gentle slow-down and muting take effect at once (before, up to a quarter-second played on as first planned). The microphone ignores the app's own notes only from when they sound, not from when they were planned. Each practice recording counts the app's late notes and the latest by how much, so the phone can be checked against real practice.
- **Next, a separate piece of work: draw the scrolling layout in sections.** Draw the music a few lines at a time, side by side, adding the next and dropping those well past, instead of one picture of the whole piece. Long pieces stop hitting the browser's size limit, a phone paints a fraction as much, and switching to the scrolling layout stops taking well over a second (today it draws the whole piece again and builds the place marker by walking the piece from the start for each note, which grows with the square of the piece's length). The marker must still move at a constant speed across the joins, and the glow, colours and band must carry on unbroken. To measure first: how long switching takes and how long the first frames take on Sam's phone, before and after.
- **Not agreed (only noted)**: notes so late they would jar could be left out rather than played on top of the next.

### One look for the notes (agreed 16 December 2026)

What each signal means, the same in the page and scrolling layouts (the falling notes are their own kind of picture, with the same meanings; KeyQuest's games keep their own look):

- **Where we are**: a soft neutral grey band, as wide as the piece needs, at a constant speed. In the page layout it moves along each line of music and on to the next; the note-to-note box is gone.
- **Which note is sounding**: a glow in the hand's colour (orange right, blue left, even when the notes are drawn in black), and a small swell (1.2x), less than any mark.
- **How it went**: green for a right note; a perfect note is green too, with the gold glint and cloud as its sparkle and its word in gold (the boys read gold notes as yellow, a warning); a light grey for missed. The falling notes use the same colours (missed was red there) and the same swells (perfect 1.6x, good 1.45x, early or late 1.3x).
- **Which hand**: orange and blue, as now; the colour-by-hand switch turns the notes black. The app's accent stays orange.
- **Timing**: the amber word, as now.

## Later

1. **Proportional spacing in the scrolling layout (to explore)**: draw each note inside a bar at its place in time, so the notes and a constant-speed marker agree exactly. It means stepping into the drawing library's layout (as is already done to make the bars proportional), bars wide enough for the piece's shortest note (so fewer bars on screen and a faster slide), and the music looking less like the printed page; busy runs may crowd or collide. Before building, compare how others solve this: Yousician's sheet-music view first, then others such as Flowkey, Simply Piano, Skoove, Piano Marvel, Playground Sessions, Tomplay and MuseScore's playback, and the proportional spacing options in notation programs (MuseScore, Dorico). A test run on a branch, with screenshots, comes first.
2. **The Loom, the Mage's Tower, dungeons and the Main Adventure**, as in the brief, now largely the quest locations above.
3. **More to spend gold on**: Forge upgrades; familiars' food, once familiars come (on hold for now: they would be tended in the Alchemy Lab).
4. **Sharing with family and friends**: for now, install the APK directly (allowing "unknown sources"; Fire tablets have no Google Play). Later, the Amazon Appstore and Google Play.

## To tune after play-testing

- **Key Dash**: the one-second penalty per wrong key, and twenty notes a dash.
- **The Forge**: how often raiders carry metal and scraps, ingot costs (1 to 6) and scrap costs (2 to 5), and how exacting the finer metals are.
- **The Alchemy Lab**: potion prices (90 to 120 gold), shelf space (3, up to 6), the rare ingredient (30 gold), and how strong each potion is.
- **Traversal**: the timing windows (sure within 0.16 s; a wobble up to 0.45 s early or 0.6 s late), tune length (eight bars), the starting tempo (60) and its steps (6 a time, up to 100).
- **Microphone**: an occasional false note heard as a key is let go (parked until it recurs).

## Ideas, agreed in principle

### Pets and familiars

- A familiar is won over by tending it, and tending means practising the child's weakest notes (the Alchemy Lab). The least exciting but most valuable practice becomes the thing they want to do.
- Familiars give gentle, limited help, such as lighting the landmark lines once in a battle or cushioning a single mistake. They never play or name notes.
- No guilt-trips: a familiar never sickens or leaves because practice was missed.

### Hall of heroes (same device)

Siblings sharing a tablet can see each other's characters and gear. No network needed.

## PianOMG: guided practice (to revisit)

The aim, in Sam's words: if the app can monitor and confirm 15 minutes of genuine, concerted effort that results in measurable improvement, it is serving a noble cause. The problem it answers is children rushing through a piece each day, repeating yesterday's mistakes, and calling it done. Sam wants to get this right, so it is written down here to come back to before anything is built. The full proposal is the [guided practice plan](https://claude.ai/artifact/NULDQqLMGoQbnhVXRnDjNU) (4 December 2026).

- **Players**: a "Who's practising?" screen, so each child has their own pieces, scores and plan, kept on the device.
- **Check-up**: one full play-through in Play along at a fixed speed, hands and input, scored bar by bar. It starts a plan and is repeated weekly, so scores can fairly be compared.
- **Focus spots**: up to three stretches of 1 to 4 bars that lose the most marks, each with a short lead-in. Parents can add bars the teacher marked.
- **A day's session** (about 15 to 20 minutes): a warm-up, then each focus spot climbs a ladder from Wait for me (hands separately if it scored under 60) to Play along at 60%, 80% and the check-up speed. A step is passed with 3 good passes out of the last 4.
- **Done for today**: every focus spot has climbed a step, or 15 minutes of real playing time on the set loops. That clock pauses when no notes are played, and playing the piece through from the start doesn't count.
- **Over weeks**: a spot is mended once it holds up on two different days. Check-up again every 7 days, raise the check-up speed as the piece improves, and finish at 90 or more at full speed. No broken streaks.
- **For parents**: a page behind a 4-digit code, with each day's tick and minutes, check-up scores over time, and the bars coloured before and after.
- **How it would be built**: phase 7, with a new package 18 (`@pianomg/practice-plan`, the rules only) on top of packages 1, 2, 7 and 16 and the app (9). Steps: 7.1 players and check-ups, 7.2 today's practice, 7.3 days and weeks and the parents page, 7.4 a summary for the teacher.
- **Open choices**: what makes a day done, how long a day is, how often to check up, how many pieces at once, the parents' lock, hands separately, and teacher's spots. The plan suggests an answer for each; none is decided yet.

## PianOMG: clearer practice modes and Copy me (built)

Planned in the [practice modes plan](https://claude.ai/artifact/AS7ghKgXAgpenXmbDngWYB) (5 December 2026). Step 1 (new mode names and cards, who does what, Join in, hand ticks that always mean your part, "Who's practising?") and step 2 (Copy me, with package 18 `@pianomg/practice-coach`) are built. Perform now comes with the Traditional trail (above); guided practice stays to revisit.

- **Modes as stages of learning a piece**, each saying who does what, by the pupil's name: Listen ("Tom, you listen while I play", with Join in for the practice-partner mode), Copy me, Learn the notes (was Wait for me), Play in time (was Play along), and later Perform.
- **Who's practising?**: pupil names, with stars and progress kept for each pupil.
- **Copy me**: the app plays a bar, counts the pupil in, and they copy it. Two good tries in a row move on; bars chain into phrases (1, 2, 1–2, 3, 2–3 …); the app slows down, or waits on a troublesome note, when a bar keeps going wrong; then it speeds up towards the piece's speed. Rules in a new package 18, `@pianomg/practice-coach`, which the guided practice programme would also use.

## Parked

### Two-player co-op in Defend the Village

Most families have one piano, so co-op is parked until there is demand.

### Friends

Children could see friends' characters and gear, as healthy competition. Parked because it needs a server, accounts and children's data online, which brings in UK GDPR, the ICO's Children's Code and Google Play's Families policy. When it returns, the agreed starting point is:

- **Anonymous character names** generated by the app (no real names, no free text), and befriending only by those names.
- **Mutual agreement** needed to connect.
- **Connecting shows only** each other's character and gear, with tightly limited interactions: likes and congratulations, no messages.
- **Compare characters and gear, not raw scores**, so a newer reader isn't ranked against a more advanced friend.
- **An offline first step**: swapping hero cards by QR code, which needs no server at all.
