# KeyQuest exercises and their costumes

*The single home for KeyQuest's exercise catalogue. It merges the "Many names for each exercise" section of the plan "PianOMG and KeyQuest: one app, pieces into quests" (agreed 7 December 2026) with the skills review and new exercises of 29 December 2026. The quest builder's catalogue is to be built from this file. Parts marked as proposed are not agreed until ticked off under "To agree" and recorded in [ROADMAP.md](../ROADMAP.md).*

Every KeyQuest game is a piano exercise in a costume. The exercise decides what the pupil plays and how it is judged; the costume only decides the story, the picture and the words, and one exercise can wear many costumes with nothing in common.

## How a game is built

We agree the exercise once, then dress it in as many costumes as we like. The two layers are kept apart in the code as well as in the design.

- **The exercise** fixes what the pupil plays, what the app listens for, how it is scored and how it gets harder. It is the piano lesson. Its mechanics, test and pass mark are the same in every costume.
- **A costume** (also called a name) fixes the setting, the picture, the words, the colours and the sound effects, and is tagged with the environments it suits. It changes nothing about the lesson.
- **The village game** is one exercise in one fixed costume, with its own building and character. It gives general practice on made-up material.
- **Quest versions** use the same exercise on the piece being learnt, in whichever costume suits that quest's environment. A quest costume need have nothing to do with the village one: rhythm can be a golem in the village, a longship's oars at sea and a dwarven drum under the mountain.

When a quest is made it is given an environment. For each exercise in it, the app picks a costume tagged for that environment, preferring one this pupil hasn't met lately. A costume tagged "any" fits every environment.

The Mage's Tower already works this way: the chase is the exercise, and the spell, rockslide, whirlpool, lantern trail, rune lock and creature's call are costumes.

## Environments

Environments are fantasy only: forest, sea, mountains and desert ruins to begin (`ruins` in the code), with more added later. The village is where village games stand. Nothing is hurt: bosses are curses, storms or enchanted giants that are lifted, freed or woken, and arrows hit boulders, not creatures.

## The village and quests

The village offers exercises for general piano playing on material tied to no piece. A quest offers exercises for learning its piece: some are its own (the key bits, the gate trials, the finale); others are visits to a village place from inside the quest, such as the smith forging the key the quest needs. On a visit the place, its screens and its rules are the same; only the material (the piece's notes) and the reward (the quest's item) change.

The village is for every skill that applies to every piece, not only reading notes and rhythm (agreed 29 December 2026; the plan of 7 December named notes and rhythm because they were the only such games then). It now has the Mage's Tower, and is to gain village games for the other general skills below.

Still to decide when quests are built (from the plan):

- Notes above the pupil's village level. Proposed: a quest visit forges with them anyway, since learning them is the point; the item is quest-only, so it doesn't skip the village's ladder of metals.
- One note record. Proposed: a note read on a quest visit counts as one read in the village, so the Alchemy Lab and Key Dash benefit from quest work, and the other way round.
- Separate rewards. Proposed: the quest gives its item, and a visit may still pay gold; village progress (metals, blueprints, stages) moves only through village play.
- Defend the Village as a visit. Proposed: raiders carrying the piece's notes to an outpost on the quest's road.

## The skills

The fifteen skills a pianist needs, from the skills review. Each one is covered already, covered by a new exercise, left to quests, or out of the app's reach.

| Skill | What it means | Status | Where in KeyQuest |
| --- | --- | --- | --- |
| Reading pitch | Naming and finding written notes in both clefs, ledger lines, sharps and flats, key signatures | Covered now | The Forge, Defend the Village, Key Dash, the Alchemy Lab. Key signatures to be added as later stages (agreed 29 December) |
| Reading by shape | Reading the distance between notes (up a third, down a step) instead of naming each one. Fluent readers mostly do this | New exercise | Exercise 3, the Observatory |
| Reading rhythm | Note lengths, rests, ties, dotted notes, time signatures, counting | New exercise | Exercise 1, the Golem Yard, which replaces the Crystal Caves |
| Steady pulse | Keeping an even beat, not speeding up in easy bits or slowing in hard ones | New exercise | Exercise 2, the later stages of the Golem Yard |
| Knowing the keyboard | Finding keys by feel and landmark without looking down; moving hand positions | New exercise | Exercise 6, the Portal Circle |
| Technique | Even, controlled fingers; scales and arpeggios; thumb-under; smooth and detached playing | New exercise | Exercise 5, the Dragon Roost. Relaxed hands still need a teacher |
| Hand coordination | Hands together, and hands doing different jobs | New exercise | Exercise 7, the Water Mill in the village; the Forge's two-handed mode; PianOMG's trail; the Hands together stage on quests |
| Sight-reading | Playing something new at first sight, reading ahead, not stopping to fix | Built (29 December) | Exercise 4, the Mine Rails |
| The ear | Hearing and copying back, spotting mistakes, telling major from minor | New exercise | Exercise 8, the Sphinx and the Mimic |
| Understanding the music | Keys, chords, phrases, repeats, sections | Quest only | Finding the repeats on quests; PianOMG's piece card |
| Expression | Loud and soft, smooth and detached, shaping a phrase, pedal | Not planned yet | Left to the pupil and teacher (agreed 29 December): the app needn't teach and test everything. Smooth and detached are in exercise 5 |
| Fingering | Choosing and keeping to good fingers | App can't judge | Shown in the music, not judged: the app can't see fingers |
| Memory | Playing without the music | Not planned yet | Later (agreed 29 December); cold starts, refreshers and the backward chase help |
| Practising well | Small chunks, slow first, fixing the hard bit rather than playing from the top | Covered now | Built into PianOMG's trail and the shape of each quest |
| Performing | Playing through to the end, recovering from slips | New exercise | Exercise 4 on quests and the finale: the play-through rewards recovering, not just accuracy |

## The exercises

### Exercises built or agreed before 29 December

From the plan's "Mini-games in quests", with the quest-only stages it names.

| Exercise | What it carries | Status |
| --- | --- | --- |
| Benchmark (Show me) | What the pupil can already play | Agreed |
| Preview map | The whole piece seen at once | Agreed |
| Copy Me | Learning a tricky passage by echo, one hand at a time | Exists in PianOMG; in KeyQuest as the chase (below) |
| The Forge | The piece's notes and intervals, accuracy first | Exists; seeded with the piece's notes on quests |
| The Alchemy Lab | The bars' wrong notes and mix-ups, untimed | Exists; seeded |
| The Tavern / crossings (was Traversal) | One hand with the music, in time | The Tavern in the village (made-up tunes); crossings on quests, over the piece's own bars, in many costumes (river stones, a cliff, rolling rocks, a maze) |
| Defend the Village | Reading the piece's notes several at a time | Exists; seeded |
| Key Dash | Speed reading of the piece's notes | Exists; seeded |
| Rhythm tap | The rhythm before the notes | Built in the village as the Crystal Caves; becomes exercise 1 |
| Join the joins | Last bar onto beat 1 of the next section | New |
| Hands together | Blocking (exercise 3 on the piece's hand positions), then a slow two-handed run | A quest stage made of other exercises, not an exercise of its own (agreed 29 December) |
| The climb | Speed ladder, sprints, cold starts | New |
| Side trial | A few tricky bars | New |
| The finale | Perform | New |

### New exercises (proposed 29 December)

Eight new exercises cover the skills marked New exercise above, the chase is built, and the backward chase reuses it for long passages. Steady pulse is its own exercise, so a quest can use it alone, but in the village it is the later stages of the Golem Yard, not a building of its own (agreed 29 December). Loud and soft was proposed and dropped (29 December).

| # | Exercise | Skill | What the pupil does | Judged on | Gets harder by | Input |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Rhythm reading | Reading rhythm | Plays a written rhythm on one key | When each note starts and how long it lasts, against the beat | Dotted notes, rests, ties, then syncopation | Any |
| 2 | Steady pulse | Steady pulse | Keeps playing in time when the click drops out for a bar or more | Drift from the beat while the click is silent | Longer silences, slower tempos | Any |
| 3 | Reading by shape | Reading by shape | Plays groups of 2 to 5 notes read as steps, skips and leaps | The whole group right, and how quickly it starts | Bigger groups, wider leaps, less time to look | Any |
| 4 | Sight-reading | Sight-reading; performing | Plays music that scrolls on and never waits | Notes right without stopping; recovering after a slip | Faster scrolling, less music shown ahead | Any |
| 5 | Scales and evenness | Technique | Plays scales and arpeggios, later smooth and detached | Evenness of timing and loudness; notes joined or separated as asked | More keys, hands together, faster | Timing and joins: any. Loudness: MIDI |
| 6 | Keyboard geography | Knowing the keyboard | Jumps between far-apart notes, eyes on the screen | Right note, time to land | Wider jumps, less warning | Any |
| 7 | Hands apart | Hand coordination | Left hand keeps a steady pattern while the right plays a rhythm | Both hands in time | Busier right hand, then left-hand patterns that move | Any |
| 8 | By ear | The ear | Copies a short tune heard but not shown; later finds the one wrong note in a replay | Notes and rhythm copied | Longer tunes, wider range, then spot the difference | Any |
| 10 | Echo and chase (built) | Learning a passage | Watches a passage played, copies it, then outruns a chaser in rounds getting faster | Notes right, ahead of the chaser, Great at full speed | Rounds speed up to the real tempo | Any |
| 11 | Backward chase | Learning a long passage | Learns the last chunk as a chase, then the chunk before joined on to it, and so on back to the start | As the chase, over the joined chunks | More chunks; the rounds speed up as in the chase | Any |

## Ways to learn a piece

The nineteen techniques teachers use to learn a piece, from the skills review, roughly in the order a teacher would use them. Most are covered by PianOMG already. The quest-only ones run on the piece itself and have no village game; their costumes are in the next section.

| Technique | How it works | Status | In KeyQuest |
| --- | --- | --- | --- |
| Listen and look first | Hear it; find repeats, sections, the key and the hard bits | Quest only | PianOMG's Listen and piece card; the preview map; finding the repeats as a puzzle |
| Rhythm alone | Tap the rhythm before learning the notes | Quest only | Rhythm tap: exercise 1 on the piece's own rhythm |
| Notes alone | Right notes, with the timing set aside | Covered now | Wait for Me, At My Own Pace |
| Hands separately, then together | Each hand alone, then both, often slowly | Covered now | PianOMG's trail; the Hands together stage |
| Small chunks | A bar or phrase at a time | Covered now | Copy Me, two bars at a time |
| Joining chunks | Practise across the join so no seams show | Covered now | Joins on the trail; Join the joins |
| Slow, then faster | Step the speed up to full | Covered now | The speed ladder; spell rounds |
| Backward chaining | Learn the end first, then add the bar before, so you always finish on what you know best | Quest only | Exercise 11, the backward chase: the usual exercise for long tricky passages (agreed 29 December) |
| Blocking | Play the notes under one hand position together as a chord, to learn the shapes and the moves | Quest only | Exercise 3 on the piece's own hand positions; the Hands together stage starts with it |
| Rhythm variations | Play a run long-short, then short-long, then straight, to even it out | Quest only | A new exercise |
| Isolate the tricky bit | Loop the hard spot until it's right three times running | Covered now | Loop; spells; side trials |
| Cold starts | Start cleanly from any bar without a run-up | Quest only | The climb; exercise 6 on the piece |
| Short bursts at full speed | A few notes at speed, a pause, then the next few, until they join up | Quest only | The climb's sprints |
| Add the second hand gradually | One hand plays; the other joins on its first note of each bar, then more | Quest only | Extends the familiar-hand rounds in spells |
| Melody or bass alone | Hear and play the main line to understand its shape | Covered now | Listen with one hand muted |
| Spot the difference | Hear the passage with a deliberate mistake and find it | Quest only | Exercise 8 on the piece |
| Play-through without stopping | The whole piece, keeping going after slips | Quest only | Exercise 4 on the whole piece; the finale |
| Add the expression | Loud and soft, smooth and detached, once the notes are secure | Not planned yet | Left to the pupil and teacher |
| Spaced repetition | Come back to a learnt section on later days to keep it | Quest only | Spaced refreshers at camp |

## Costumes

Each exercise's costumes, with the environments they fit. Village games are marked Village. Costumes added on 29 December are proposed; the rest were agreed in the plan or are built. The lists are starting points, to be added to freely.

| Exercise | Costume | The idea | Fits |
| --- | --- | --- | --- |
| Benchmark (Show me) | The Elder's Question | The village elder asks what you already know | Any |
|  | The Ranger's Trial | Show the rangers how far into the wild you can go | Forest, mountains |
|  | The Harbour Test | Sail out as far as you can | Sea |
|  | The Scout's Climb | Climb as high as you can | Mountains, ruins |
| Preview map | The Oracle's Pool | The whole journey seen in still water | Any |
|  | The Captain's Chart | The route marked on a sea chart | Sea |
|  | The Watchtower | The land seen from a high tower | Forest, mountains, ruins |
|  | The Mosaic Floor | The way laid out in tiles | Ruins |
| Echo and chase (Copy Me) | The Mage's Tower | The mage casts a spell; echo it, then outrun the chase (built) | Village |
|  | The spell | As in the tower, named for the quest, such as "Frostbind" in a winter quest (built) | Any |
|  | The rockslide | Hop the stepping stones before the rocks come down (built) | Mountains, ruins |
|  | The whirlpool | Follow the boatman's oars out of the whirlpool (built) | Sea |
|  | The lantern trail | Light the lamps along the way (built) | Forest, ruins |
|  | The rune lock | Sound the runes in order (built) | Ruins, mountains |
|  | The creature's call | Answer a shy creature's song to win its trust (built) | Forest, mountains, sea |
|  | The Wandering Wizard | A wizard teaches a spell, a phrase at a time | Any |
|  | The Druid's Charm | A druid teaches a charm among the trees | Forest |
|  | The Siren's Song | A sea-singer teaches a song | Sea |
|  | The Frost Mage | A mage teaches a spell of ice | Mountains |
|  | The Sphinx's Chant | A sphinx teaches a riddle-chant | Ruins |
| Rhythm reading (rhythm tap) | The Golem Yard | Stomp out rune-scroll rhythms so the stone golem builds the village wall (proposed; replaces the Crystal Caves) | Village |
|  | The Festival Drum | Drum the beat for the village festival | Any |
|  | The Woodpecker's Drum | Tap out the woodpecker's rhythm | Forest |
|  | The Oarsmen's Beat | Keep the rowers in time | Sea |
|  | The Ice-Cutter's Rhythm | Cut the steps in rhythm | Mountains |
|  | The Forge-Chant | Keep the dwarves' hammers in time (proposed) | Mountains |
|  | The Trapped Floor | Step only on the safe tiles, in rhythm (proposed) | Ruins |
| Steady pulse | The Silent Drum | The golem's war drum falls silent; keep it marching (proposed) | Village |
|  | The Turning Lamp | Keep the lighthouse lamp turning through the dark (proposed) | Sea |
|  | The Rope Bridge March | Cross in step so the bridge doesn't sway (proposed) | Mountains |
|  | The Sleeping Spirit | A steady heartbeat keeps a spirit at peace (proposed) | Ruins |
| Reading by shape (and blocking) | The Observatory | Play star groups to draw constellations (proposed) | Village |
|  | The Rune Door | Rune patterns open a sealed door (proposed) | Ruins |
|  | The Stepping Stones | Cross the river by the stones' pattern (proposed) | Forest |
|  | The Rigging Knots | Tie the knot patterns to set the sails (proposed) | Sea |
| Sight-reading | The Mine Rails | A mine cart rides a track written in music; the lantern lights less of it, deeper down (built 29 December) | Village |
|  | The Rapids | Ride a raft down the river (proposed) | Forest |
|  | The Glacier Run | A sled run down the ice (proposed) | Mountains |
|  | Before the Storm | Outrun a storm under full sail (proposed) | Sea |
|  | The Collapsing Hall | Keep going as the corridor falls in behind (proposed) | Ruins |
| Scales and evenness | The Dragon Roost | Fly a young dragon along scales and arpeggios (proposed) | Village |
|  | The Griffin Flight | Fly between the peaks (proposed) | Mountains |
|  | The Dolphin Escort | Swim through the reef (proposed) | Sea |
|  | The Great Vine | Climb to the treetops (proposed) | Forest |
| Keyboard geography | The Portal Circle | Blink between standing stones (proposed; shelved, see "Shelved for more thought") | Village |
|  | The Rigging Swing | Swing between the ship's ropes (proposed) | Sea |
|  | The Beacon Towers | Light distant beacons one after another (proposed) | Mountains |
| Hands apart (two jobs) | The Water Mill | The left hand keeps the wheel turning with a steady pattern while the right plays the tune; if the left hand stops, so does the wheel (agreed 29 December) | Village |
|  | The Forge's bellows | Left hand works the bellows, right hand hammers (proposed; set aside for the Water Mill) | Village |
|  | Row and Steer | Steer and row at once (proposed) | Sea |
|  | The Drawbridge | Turn its two cranks together (proposed) | Ruins |
|  | Reins and Brake | Drive a cart down the pass (proposed) | Mountains |
| Hands together (quest stage) | The Loom | Weave two threads into one cloth | Any |
|  | Haul Both Sails | Raise two sails at once | Sea |
|  | Turn the Twin Dials | Open a two-handed lock | Ruins, mountains |
| By ear (and spot the difference) | The Sphinx and the Mimic | Answer the Sphinx's riddle by ear; find the Mimic's false note (proposed; shelved, see "Shelved for more thought") | Village |
|  | The Siren's Riddle | Answer a song from the sea (proposed) | Sea |
|  | The Guiding Birdsong | Follow the birds' tune to the path (proposed) | Forest |
|  | The Cavern Echo | Answer the echoes (proposed) | Mountains |
|  | The Haunted Music Box | Find its ghostly wrong note (proposed) | Ruins |
| The Forge (piece's notes) | The Rune-Key | Forge the key that opens the way | Forest, mountains, ruins |
|  | The Anchor | Forge a new anchor | Sea |
|  | The Scarab Key | Cast the key to the tomb door | Ruins |
| Alchemy (wrong notes) | The Healing Draught | Brew a cure for a curse | Any |
|  | Cure the Withering | Bring a fading glade back to life | Forest |
|  | Calm the Bewitched Tide | Settle an enchanted sea | Sea |
|  | Thaw the Frozen Spirit | Warm a spirit trapped in ice | Mountains |
| One hand with the music | The Tavern | Play your part with the village band, in the village (built: renamed from Traversal on 30 December; the crowd and band still to draw); crossings on quests | Village and quests |
|  | The River Crossing | Hop from stone to stone across the river, on the beat | Forest, mountains, ruins |
|  | The Cliff Climb | Climb hold by hold up a cliff face (agreed in principle 29 December) | Mountains |
|  | Rolling Rocks | Dodge the rocks rolling down at you, in time (agreed in principle 29 December) | Mountains, ruins |
|  | The Maze Run | Run the maze turn by turn (agreed in principle 29 December) | Ruins, forest |
|  | Through the Reef | Steer between the rocks | Sea |
|  | The Ice Bridge | Cross before it cracks | Mountains |
|  | The Dune Path | Ride the shifting dunes | Ruins |
| Defend (piece's notes) | Defend the Village | As in the village, with the piece's notes | Any |
|  | Hold the Lighthouse | Keep the light burning | Sea |
|  | Hold the Pass | Keep the mountain road open | Mountains, ruins |
| Key Dash | Race the Fox | Race a fox through the trees | Forest, mountains |
|  | Outrun the Squall | Beat the storm to harbour | Sea |
|  | Beat the Avalanche | Get down before the snow | Mountains |
|  | Race the Sandstorm | Reach shelter before the storm | Ruins |
| Join the joins | Mend the Rope Bridge | Tie the bridge between two places | Forest, mountains |
|  | Splice the Rigging | Join two ropes on the ship | Sea |
|  | Reset the Temple Stones | Fit two stones together | Ruins, mountains |
| The climb: speed ladder and sprints | Climb the Great Oak | Higher and faster, branch by branch | Forest |
|  | Catch the Trade Wind | Faster as the wind rises | Sea |
|  | Race the Sunrise | Reach the summit by dawn | Mountains |
|  | Run the Pillar Steps | Leap faster from pillar to pillar | Ruins |
|  | Dash Between Cover | A few notes at a time, cover to cover (proposed) | Any |
|  | The Geyser Steps | Cross between eruptions (proposed) | Mountains |
| The climb: cold starts | The Hidden Clearings | Dropped into a clearing, find the way on | Forest |
|  | The Lost Islands | Washed up mid-voyage, sail on | Sea |
|  | The Trapdoor Halls | Fall into a hall and play your way out | Ruins, mountains |
|  | The Portal | A portal drops you into the piece at a landmark bar | Any |
|  | The Torn Map | Start from whichever piece of the map you find (proposed) | Any |
| Backward chase | Back to Camp | Retrace your footprints from the end of the trail, a stretch further each time (the usual costume) | Forest, mountains |
|  | The Bridge | Build a bridge from the far bank, plank by plank (rare) | Any |
|  | The Labyrinth Thread | Follow the thread back from the heart of the maze to the door | Ruins |
|  | The Anchor Chain | Haul the chain up link by link from the anchor | Sea |
|  | The Summit Steps | Cut steps down from the summit to the valley | Mountains |
|  | The Beacon Chain | Light the beacons from the castle back to the border | Mountains, forest |
|  | The Unwoven Tapestry | Reweave it from the last thread backwards | Any |
|  | The Homing Birds | Each bird released flies back to the one before | Forest |
|  | The Scroll | Unroll a scroll from its end | Any |
| Rhythm variations | The Goblin Bard | Copy the bard's teasing versions of the run (proposed) | Any |
|  | The Smuggler's Knock | Coded knocks, long-short and short-long (proposed) | Sea |
|  | The Woodland Fair | Dance the run in different steps (proposed) | Forest |
| Adding the second hand | The Duet | A companion joins in, a little more each time (proposed) | Any |
|  | The Second Rower | A rower picks up the stroke (proposed) | Sea |
| Finding the repeats | The Dungeon Map | Rooms that look alike are the repeats (proposed) | Ruins, mountains |
|  | The Matching Tapestries | Find the pairs (proposed) | Any |
|  | The Island Chart | Islands that repeat on the chart (proposed) | Sea |
| Spaced refreshers | The Fading Ward | Renew a ward before it fades (proposed) | Any |
|  | The Campfire | Rekindle it (proposed) | Forest, mountains |
| Side trial (a few bars) | A Tangle of Brambles | Clear the way through | Forest |
|  | A Hole in the Hull | Patch it before it fills | Sea |
|  | A Crevasse | Rope across a gap in the ice | Mountains |
|  | A Sand Trap | Climb out of the sinking sand | Ruins |
| Finale (Perform) | Wake the Sleeping Forest | Play the whole piece to wake it | Forest |
|  | Lift the Storm Curse | Play the storm away | Sea, mountains |
|  | Free the Frozen Giant | Play to melt the ice | Mountains |
|  | Wake the Stone Colossus | Play to bring it to life | Ruins, mountains |

The trail's stages get fantasy names by the same rule: for example Preview might be "The Gathering", Up to speed "The Climb", and Perform "The Finale".

## Key bits and finale payoffs

The trickiest one or two parts of a piece, found by the difficulty map, are its key bits. They are learnt with a costume that has a finale payoff, and come back in the finale: playing those bars at "Great!" there lands the payoff, a visible blow against the curse and a short pause in its attack. Other costumes have no payoff and teach the rest.

| Costume with a payoff | Learnt as | In the finale |
| --- | --- | --- |
| Learning a spell | The chase, as in the Mage's Tower; the spell is named for the quest | The spell is cast on the curse |
| A combo move | A master shows a run of strikes with a weapon won earlier in the same quest | The combo is unleashed |

## The catalogue

Games and costumes are kept as data in one catalogue that the quest builder reads; the builder never names a game or costume itself, so anything added is used by every quest built from then on.

- A game says what it teaches and which passages it suits (crossings: plain passages, one hand moving; Copy Me: leaps, off-beat or dotted rhythm, both hands moving). Stages are matched to games by what they teach.
- Choosing the game for each passage is automatic, from the difficulty map.
- A costume points to one game and carries its words (start, success, a slip), its pictures, the environments it fits, and, for Copy Me, any finale payoff.
- Checks fail the build when an entry is incomplete, when a quest stage has no game, or when a game has too few costumes for an environment. A catalogue page in Settings lists everything and where it can turn up.
- The builder prefers costumes the pupil hasn't met lately, so new ones appear soon.
- A quest keeps the games and costumes it was built with, so its story stays the same; new entries go into quests made after.

## Rewards

**In the village**, every game pays gold for genuine practice, and its own special reward for doing well (proposed 29 December). Each special reward feeds a different part of the pupil's progress, so every building is worth visiting. Rewards change the pupil's character and belongings, never the village picture, which stays the same (agreed 29 December).

- **Gold** is the common currency, paid for real attempts and tapered after 20 minutes so it can't be farmed (see "Agreed"). It buys clothes, armour and accessories.
- **The special reward** is paid for success and for moving up the game's levels.

| Village game | Special reward | What it does |
| --- | --- | --- |
| The Golem Yard | Extra gold, as the golem's builder's wages | The wall grows as stones are laid, shown in the Golem Yard itself; the village picture stays the same |
| The Observatory | Star shards | Enchant weapons and armour so they glow |
| The Mine Rails | Ore and gems | The materials the Forge needs for unique weapons |
| The Dragon Roost | The dragon itself | It grows from hatchling to full size and gains colours; it becomes the pupil's companion on quests |
| The Portal Circle | Shelved | See "Shelved for more thought" |
| The Forge | Weapons, from metals and blueprints | As now |
| The Sphinx and the Mimic | Shelved | See "Shelved for more thought" |
| The Mage's Tower | Spells | Magic points and titles, as now |
| The Alchemy Lab | Potions | As now |
| The Tavern | To agree | |
| The Water Mill | To agree | |
| The Market | To agree, with its game | |

**On quests**, the main reward is progress along the trail towards finishing the piece. Quests also pay gold, metal and scraps as in the village, plus things only quests give: a named weapon or relic, a trophy for the village square, and the piece's spells. Each quest game also pays its exercise's special reward at the full village rate (agreed 29 December), because practising pieces matters most; learning a piece builds the dragon, the weapons and the rest as fast as village play. A trial skipped by passing a benchmark or gate pays in full, with a small bonus. A trial simply skipped pays nothing, so the easy rewards of doing it are the reason not to.

## Shelved for more thought

Both exercises stand; only their village costumes are being rethought. Nothing more is to be designed or built for them for now (29 December 2026).

**Keyboard geography.** The Portal Circle felt abstract, with nothing at stake in a miss and a vague reward. Options to weigh:

- The Siege Range: a trebuchet on the village wall lobs stones at straw targets and old boulders across the valley; bigger leaps are longer shots, and the eyes stay on the target. Reward: trebuchet upgrades that help in Defend the Village.
- The Grappling Hook: swing across a chasm by hooking far-apart anchor points; a miss leaves you dangling for a moment.
- The Messenger Falcon: send a falcon to watchtowers across the valley.

**The ear.** A sphinx sits oddly in a village, is already a desert-ruins Copy Me costume, and the Sphinx and the Mimic is two characters for one building. Whichever is chosen, spot the difference is answered by playing the right note where the wrong one was, so hands stay on the keys. Options to weigh:

- The Songbird Aviary: birds sing tunes to copy; a mockingbird slips in one wrong note. Reward: a collection of birds for an aviary book, perching round the village.
- The Minstrels' Tavern: a minstrel's tunes to play back to join the tavern band; a rival bard slips in a mistake. Reward: renown, as the band grows and the tavern livens up. (Since 29 December the Tavern is where the village plays along with the band, so this would be a second game in the same building, or set aside.)

## Agreed on 29 December 2026

- The village is for every skill that applies to every piece; quests are for the piece.
- Hands together is a quest stage (blocking, then a slow two-handed run), not an exercise of its own; blocking belongs to reading by shape; hands doing different jobs (exercise 7) stays a village game.
- Backward chaining (the backward chase) is the usual exercise for long tricky passages, with Back to Camp as its usual costume and the bridge as a rare one; more costumes are listed above.
- Steady pulse is its own exercise in the catalogue, but in the village it is the later stages of the Golem Yard.
- Loud and soft is dropped: the app needn't teach and test everything, and it is easy to learn without it.
- Key signatures are added to the existing note games as later stages, with no new building: the Forge (orders "in G major", say), then Key Dash and Defend the Village; the Alchemy Lab diagnoses a forgotten key signature as a mix-up. On quests the piece's own key signature applies. Grade 1 needs one sharp or flat; grade 3 reaches two or three.
  - Built at the Forge (29 December 2026): orders in a key, offered 40% of the time once Silver is found; G and F major first, D and B♭ after 3 orders in a key, A and E♭ after 8. Pays 5 (cracked) to 40 (Flawless) gold extra. Sharp metals take only sharp keys; flat metals only flat keys. Hot forging only: not practice, not the master forge.
  - Reworked (30 December 2026) as the lands below: no key menus.
- Memory is left out for now: graded exams at these grades don't require it, and early memorising can mask weak reading. Cold starts, spaced refreshers and the backward chase already build the habits it needs. A later idea, on the roadmap: the music fades bar by bar on replays ("Play from the fog").
- Gold for practice tapers rather than stopping: full rate for the first 20 minutes of play, then half, then a quarter, back to full once 3 hours have passed since the taper began (so a morning and an evening session both earn fully). An attempt counts when a round is finished with a reasonable share of right notes. Special rewards are paid for success and are not tapered.
- Quest games pay their exercise's special reward at the full village rate (ore for a sight-reading play-through, star shards for reading by shape, and so on), because practising pieces matters more than village play. The quest's own rewards remain trail progress and its unique item; village levels (metals, blueprints, stages) still move only through village play.
- Build order: the Golem Yard first (replacing the Crystal Caves and reusing its rhythm engine, with steady pulse as its later stages), then the Mine Rails; after them, roughly, key signatures in the note games, the Observatory, then the Dragon Roost.

- Traversal became the Tavern in the village (29 December, later the same day): playing your part with the music, without stopping, is sound; walking a path was the weak part. In the village, the pupil plays with the village band and the Tavern livens up. On quests the same exercise has many traversal costumes: hopping across stones over a river, climbing a cliff, dodging rocks rolling towards you, running a maze, and more. The game itself may need work too, to be looked at with the Tavern.
- **The Water Mill** is the village game for hands doing different jobs (exercise 7), in place of the Forge's bellows.
- **The Market** joins the village. Its game is still to choose: dashing round the stalls felt contrived, so Key Dash stays as it is for now.
- **The village map** should look lived-in: buildings closer together round the square, with scenery between them (cottages, stalls, villagers, carts, animals), and wooden signs, lettered in a storybook font, for the names. Assembled from separate pictures it never looked like one place, so it is now one painted picture of the whole village (30 December 2026), with tappable areas and signs on top.
- **The village stays the same** (29 December): it doesn't grow or change as the pupil plays. Progress shows on the pupil's character instead (clothes, armour, gear, titles, companions) and in gold to buy new things. Places not yet built stand in the picture from the start and open when the game has them.

## Agreed on 30 December 2026

- **Keys through the world, not menus.** Keys come from the people who use them: at the Forge, patrons whose orders are worked in their key (the Frost Guard's smiths strike every F sharp, say), shown by their mark after the clef; in Defend the Village, later waves bring raiders from clans whose boulders carry their key; Key Dash's levels become routes through those lands. The pupil never picks "a key", and the game never names one. The Master Forger explains the mark the first time only. The key choice in PR #137 and the "order in G major" wording from #136 are to be reworked this way.
- **The word "Traversal" goes** (30 December): in the village the exercise is the Tavern, playing your part with the village band (as agreed on 29 December); on quests it is crossings in many costumes. The Tavern is tappable on the village picture; Key Dash starts at the START arch. The grappling hook helps on the Mine Rails (and later on crossings).
- **The lands** (agreed the same day): each key's land starts with its letter; sharps in the north, flats in the lowlands. Patron at the Forge / raiders in Defend / Key Dash route / mark:
  - G, Glacierholm: the Glacier Guard / Glacierholm ogres / the Glacier Road / ❄️
  - D, Dragonspire: the Dwarf-lords of Dragonspire / Dragonspire ogres / the Dragonspire Pass / ⛰️
  - A, the Aerie: the Aerie Wardens / Avalanche ogres from the Aerie / the Aerie Climb / 🪶
  - F, the Fens: the Fenwardens / Fen ogres / the Fen Causeway / 🌾
  - B♭, Brinehaven: the Harbour Masters of Brinehaven / Brine ogres from the shore / the Brinehaven Shore / ⚓
  - E♭, Evenmere: the Lady of Evenmere / Evenmere ogres / Round Evenmere / 🪷
  Built: raiders from a known land every third wave past the village green; one Key Dash route per land (both staves around middle C).
- **The Market is the shop** (30 December): clothes and trinkets for the hero, bought with gold or earned, purely for looks; no game of its own. Made with the AI tool, in the village's style (Sam chose this over ready-made layered packs, which don't match the painted style or suit the public repo).
- **A layered hero** (30 December): Sam chose layers over whole-figure outfits, so faces and clothes can be added without drawing every combination. Pictures come as sheets of interchangeable pieces on one bald figure (heads in a grid; full figures in 3×2 or 4×2 grids with an empty-handed first cell). Skin, hair and eye colours are the app's; weapons and armour are drawn in plain grey steel so the app can colour them for any metal. The hero is chosen at the mirror; an outfit replaces the everyday clothes; a hat hides the hair.
- **Wearing things together** (31 December): Sam asked for one blanket approach for all clothes, not just the patron sets. Helmets are armour from the Forge, not Market wares. Hoods are part of hooded cloaks. Pieces are labelled long, suit, two-handed, keeps-hair or covers-chin; the newest choice wins a clash and the pupil is told what came off. Pictures are drawn to fit: close-fitting clothes, armour slightly proud of the body, cloaks open at the front.
- **Spirit mantles** (31 December): the wolf, bear, lion and stag pieces are spirit mantles: an animal's spirit, made of pale glowing light, worn as a hooded cloak (hood up over the head, or down on the shoulders). No real pelts, so nothing living is hurt. They follow the hooded-cloak rules.
- **The first patron sets** (31 December): six sets from Sam's sheets (frost, forest, crimson, sea, sky, lilac), each a chest piece, arm and leg armour, a hooded cloak (hood up and down), three helms (open, visored, plumed), a cap or circlet, a mask and a crown. The head sheets' separate hoods aren't used: hoods come with the cloaks.
- **Patrons' gifts** (31 December): each land's patron gives its set for work in its key, and only that work counts (an order for them at the Forge, or a wave of their raiders fought to the end). Ten pieces, after 1, 3, 6, 10, 14, 19, 25, 31, 38 and 45 pieces of work: cap or circlet, hooded cloak, mask, helm, breastplate, arm guards, leg guards, visored helm, plumed helm, crown (arms and legs two gifts, Sam, 31 December). Glacierholm gives the frost set, the Fens forest, Dragonspire crimson, Brinehaven sea, the Aerie sky, Evenmere lilac. While a patron has gifts still to give, orders in a key come up more often (60% rather than 40%) and that patron's twice as often; the pupil can also ask a patron for an order at the Forge, or call out a land's raiders for any wave on the roads. Gifts are worn at the mirror; one that can't be worn with the outfit (armour over a suit, leg guards under a long robe) doesn't go on, and the mirror says why.
- **Armour in sets** (31 December; replaces "Armour piece by piece"): the Forge's armour is five sets, one a tier: studded leather (metal studs, buckles and rims take the metal's colour), mail, scale, plate and Champion's. Each has a head, body, arms and legs piece and a shield for the off hand; mail, plate and Champion's offer a second body piece (hauberk, cuirass, gothic plate). Studded leather: skull cap, bracers, buckler, studded leggings, studded jerkin. Mail: chain coif, mail mittens, round shield, mail chausses, chain shirt, hauberk. Scale: spangenhelm, vambraces, heater shield, scale greaves, scale coat. Plate: full helm, gauntlets, kite shield, greaves, breastplate (with pauldrons), cuirass. Champion's: great helm, Champion's gauntlets, tower shield, Champion's greaves, full plate, gothic plate. Every old piece has a place; the nasal helm, gorget, pauldrons and half plate were dropped, and any already forged became the skull cap, studded jerkin, breastplate and full plate. Pieces are worn one in each place, mixed across sets, over the pupil's own clothes, and forged in any metal (its colour and strength); defence adds up over the pieces worn. Exotic sets (dwarven, elven, dragonscale) and magical ones come later. Forged pieces are worn from the rack (Wear / Take off); a forged piece and a patron's gift share a place, and whichever goes on last stays. The pictures are Sam's six armour sheets and helm sheet, drawn in plain grey and coloured by the app for the metal (leather keeps its brown).
- **Older faces** (31 December): Sam found the hero's face too young for gear meant for young teens. Faces are a layer of their own, so new ones are cut from a head sheet (sheets/faces.py): only the face inside the head's outline changes, so hair, hats, helms, beards and marks still fit. The first sheet gives seven older faces (about fourteen to sixteen) with expressions: calm, a half-smile, fierce, a grin, focused, weary, proud. They take any skin tone and eye colour. Expressions could later change in play (a grin when a raid is beaten off).
- **Spirit sets** (31 December): wolf, bear, lion and stag, from Sam's sheets in a grittier style for young teens: dark weathered leather and iron with the animal's spirit as smoky light (cold blue, ember amber, gold fire, green marsh-glow). Each a vest, arm guards, leg guards and a mantle (hood down; hood up with the animal's head over the hero's own face). How pupils earn them is parked (on the roadmap).
- **Weapons in the hero's hand** (31 December, Sam: a priority): the hero holds the best weapon on the rack, coloured for its metal; one held in both hands (the two-handed tier) puts the shield or lantern down. Each Forge weapon has a picture from Sam's weapon sheets (drawn in grey); every one now has its own (Sam's later sheets also hold seven spares for exotic sets: dwarven war-axe and war-hammer, elven leaf-blade and long-knife, morning star, war pick, spear). The first weapons sheet (weapons drawn without a hand) was dropped: it cut badly. outfits2-5 is a whole suit of armour (nothing goes over it); outfits7-5 takes armour over it.
- **Making a hero** (1 January 2027): a new hero starts at the mirror (a welcome, then "Into the village"). The mirror has a tab for each part (face, hair, beard, marks, top, bottoms, boots), each a grid of small pictures of the hero with that choice, and the colours that go with it: skin and eyes, hair colour, and a dye for each garment (Sam: clothes coloured like hair and skin; "As made" keeps the garment's own colour). Dye takes the cloth's own colour only, keeping its light and shade.
- **Scales are a village game only**, not a quest exercise: they don't improve a particular piece. The catalogue's Dragon Roost is its proposed home; the Tower Stair idea is dropped, and the costume and reward are still to settle.

## To agree

- [ ] The status of each skill and each way of learning a piece
- [ ] The special reward for each village game (the Portal Circle's and the ear game's are shelved with them)
- [ ] The village game for each exercise, apart from the two shelved
- [ ] The scales game's costume and reward
- [ ] Whether the Tavern's game needs reworking, beyond its new costume
