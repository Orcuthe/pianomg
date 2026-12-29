# KeyQuest exercises, costumes and rewards

*Draft for discussion, 29 December 2026. Nothing here is agreed until it is ticked off under "To agree" and recorded in [ROADMAP.md](../ROADMAP.md).*

Every KeyQuest game is a piano exercise in a costume. The exercise decides what the pupil plays and how it is judged; the costume only decides the story, the picture and the words, and one exercise can wear many costumes with nothing in common.

## How a game is built

We agree the exercise once, then dress it in as many costumes as we like. The two layers are kept apart in the code as well as in the design.

- **The exercise** fixes what the pupil plays, what the app listens for, how it is scored and how it gets harder. It is the piano lesson.
- **A costume** fixes the setting, the picture, the words, the colours and the sound effects. It changes nothing about the lesson.
- **The village game** is one exercise in one fixed costume, with its own building and character. It gives general practice on made-up material.
- **Quest versions** use the same exercise on the piece being learnt, in whichever costume suits that quest's setting. A quest costume need have nothing to do with the village one: rhythm can be a golem in the village, a longship's oars at sea and a dwarven drum under the mountain.

The Mage's Tower already works this way: the chase is the exercise, and the spell, rockslide, whirlpool and lantern trail are costumes.

## The skills

These are the fifteen skills a pianist needs, from the skills review. Each one is either covered already, covered by a new exercise in the next section, left to quests, or out of the app's reach.

| Skill | What it means | Status | Where in KeyQuest |
| --- | --- | --- | --- |
| Reading pitch | Naming and finding written notes in both clefs, ledger lines, sharps and flats | Covered now | The Forge, Defend the Village, Key Dash, the Alchemy Lab. Key signatures are still a gap |
| Reading by shape | Reading the distance between notes (up a third, down a step) instead of naming each one. Fluent readers mostly do this | New exercise | Exercise 3, the Observatory |
| Reading rhythm | Note lengths, rests, ties, dotted notes, time signatures, counting | New exercise | Exercise 1, the Golem Yard, which replaces the Crystal Caves |
| Steady pulse | Keeping an even beat, not speeding up in easy bits or slowing in hard ones | New exercise | Exercise 2, the later stages of the Golem Yard |
| Knowing the keyboard | Finding keys by feel and landmark without looking down; moving hand positions | New exercise | Exercise 6, the Portal Circle |
| Technique | Even, controlled fingers; scales and arpeggios; thumb-under; smooth and detached playing | New exercise | Exercise 5, the Dragon Roost. Relaxed hands still need a teacher |
| Hand coordination | Hands together, and hands doing different jobs | New exercise | Exercise 7, the Forge's two-handed mode; PianOMG's trail |
| Sight-reading | Playing something new at first sight, reading ahead, not stopping to fix | New exercise | Exercise 4, the Mine Rails |
| The ear | Hearing and copying back, spotting mistakes, telling major from minor | New exercise | Exercise 8, the Sphinx and the Mimic |
| Understanding the music | Keys, chords, phrases, repeats, sections | Quest only | The structure exercise on quests; PianOMG's piece card |
| Expression | Loud and soft, smooth and detached, shaping a phrase, pedal | New exercise | Exercise 9, the Troll Bridge (digital piano only). Pedal later |
| Fingering | Choosing and keeping to good fingers | App can't judge | Shown in the music, not judged: the app can't see fingers |
| Memory | Playing without the music | Not planned yet | Optional; cold starts on quests help |
| Practising well | Small chunks, slow first, fixing the hard bit rather than playing from the top | Covered now | Built into PianOMG's trail and the shape of each quest |
| Performing | Playing through to the end, recovering from slips | New exercise | Exercise 4 on quests: the play-through rewards recovering, not just accuracy |

## The exercises

Nine new exercises cover the skills marked New exercise above; the tenth, the chase, is built. Note reading (Key Dash, Traversal, Defend the Village, the Alchemy Lab) stays as it is. Steady pulse was only a gap in the review; it is proposed here as an exercise of its own.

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
| 9 | Loud and soft | Expression | Plays a passage at the loudness asked for, including getting louder or softer | How hard keys are struck; pedal later | Finer steps between loud and soft | MIDI only |
| 10 | Echo and chase (built) | Learning a passage | Watches a passage played, copies it, then outruns a chaser in rounds getting faster | Notes right, ahead of the chaser, Great at full speed | Rounds speed up to the real tempo | Any |

## Costumes

Each exercise has one village game and a pool of quest costumes spread across the five settings (village, forest, sea, mountains, ruins). A quest draws from the pool for its setting, so the same exercise can look completely different from one quest to the next. The pools are starting ideas, to be added to freely.

| Exercise | Village game | Quest costumes |
| --- | --- | --- |
| Rhythm reading | **The Golem Yard**: stomp out rune-scroll rhythms to make the stone golem build the village wall | Rowing a longship to the drum (sea); a dwarven forge-chant (mountains); stepping on the safe tiles of a trapped floor (ruins); woodpecker code to signal an ally (forest) |
| Steady pulse | Later stages of the Golem Yard, where the war drum falls silent | Keeping a lighthouse lamp turning through the dark (sea); marching across a rope bridge in step (mountains); a heartbeat that keeps a sleeping spirit at peace (ruins) |
| Reading by shape | **The Observatory**: play star groups to draw constellations | Rune patterns that open a sealed door (ruins); stepping stones across a river (forest); knot patterns to rig a ship's sails (sea) |
| Keeping going | **The Mine Rails**: a mine cart races a track written in music | River rapids on a raft (forest); a sled run down a glacier (mountains); outrunning a storm under full sail (sea); a collapsing corridor (ruins) |
| Scales and evenness | **The Dragon Roost**: fly a young dragon along scales and arpeggios | A griffin flight between peaks (mountains); a dolphin escort through a reef (sea); climbing a vine to the treetops (forest) |
| Keyboard geography | **The Portal Circle**: blink between standing stones | Leaping between rooftops (village); swinging between ship's rigging (sea); lighting distant beacon towers (mountains) |
| Hands apart | A new mode in **the Forge**: left hand works the bellows, right hand hammers | Steering and rowing at once (sea); turning the two cranks of a drawbridge (ruins); a cart with one hand on the reins and one on the brake (mountains) |
| By ear | **The Sphinx**, then the trickster **Mimic** for the wrong note | A siren's song to answer (sea); birdsong that shows the path (forest); echoes in a cavern (mountains); a music box with a ghostly fault (ruins) |
| Loud and soft | **The Troll Bridge**: tiptoe past the sleeping troll, then shatter the ice | Sneaking past a sleeping giant (mountains); calling a whale up from the deep (sea); waking a stone guardian, gently (ruins) |
| Echo and chase | **The Mage's Tower** (built) | Rockslide, whirlpool, lantern trail, rune lock, creature's call (built); the rare bridge (quest only) |

## Ways to learn a piece

These are the nineteen techniques teachers use to learn a piece, from the skills review, roughly in the order a teacher would use them. Most are covered by PianOMG already. The quest-only ones run on the piece itself and have no village game, but follow the same rule: an exercise with a pool of costumes.

| Technique | How it works | Status | In KeyQuest | Costume ideas |
| --- | --- | --- | --- | --- |
| Listen and look first | Hear it; find repeats, sections, the key and the hard bits | Quest only | PianOMG's Listen and piece card; finding the repeats as a puzzle on quests | Rooms of a dungeon map that look alike; matching tapestries; a ship's chart with repeating islands |
| Rhythm alone | Tap the rhythm before learning the notes | Quest only | Exercise 1 on the piece's own rhythm | Any rhythm costume |
| Notes alone | Right notes, with the timing set aside | Covered now | Wait for Me, At My Own Pace |  |
| Hands separately, then together | Each hand alone, then both, often slowly | Covered now | PianOMG's trail |  |
| Small chunks | A bar or phrase at a time | Covered now | Copy Me, two bars at a time |  |
| Joining chunks | Practise across the join so no seams show | Covered now | Joins on the trail |  |
| Slow, then faster | Step the speed up to full | Covered now | The speed ladder; spell rounds |  |
| Backward chaining | Learn the end first, then add the bar before, so you always finish on what you know best | Quest only | A new exercise; the usual costume is still to choose | Building a bridge from the far bank (rare); retracing footprints back to camp; unrolling a scroll from its end |
| Blocking | Play the notes under one hand position together as a chord, to learn the shapes and the moves | Quest only | Exercise 3 on the piece's own hand positions | Rune patterns on a sealed door; stepping stones across a river; knot patterns to rig a sail |
| Rhythm variations | Play a run long-short, then short-long, then straight, to even it out | Quest only | A new exercise | A goblin bard's teasing tunes; a smuggler's coded knocks; a dance at a woodland fair |
| Isolate the tricky bit | Loop the hard spot until it's right three times running | Covered now | Loop; spells |  |
| Cold starts | Start cleanly from any bar without a run-up | Quest only | Exercise 6 on the piece | A portal dropping you somewhere unknown; waking in a strange room; a map torn into pieces |
| Short bursts at full speed | A few notes at speed, a pause, then the next few, until they join up | Quest only | A new exercise | Dashing between cover; crossing a crumbling bridge; stepping between geysers |
| Add the second hand gradually | One hand plays; the other joins on its first note of each bar, then more | Quest only | Extends the familiar-hand rounds in spells | A companion joining a duet; a second rower picking up the stroke; lamps lit along both banks |
| Melody or bass alone | Hear and play the main line to understand its shape | Covered now | Listen with one hand muted |  |
| Spot the difference | Hear the passage with a deliberate mistake and find it | Quest only | Exercise 8 on the piece | A siren's song; a mimic chest; a music box with a ghostly fault |
| Play-through without stopping | The whole piece, keeping going after slips | Quest only | Exercise 4 on the whole piece; the boss fight | River rapids; a glacier sled run; outrunning a storm |
| Add the expression | Loud and soft, smooth and detached, once the notes are secure | Quest only | Exercise 9 on the piece's own markings | Sneaking past a sleeping giant; calling a whale up from the deep; waking a stone guardian |
| Spaced repetition | Come back to a learnt section on later days to keep it | Quest only | Spaced refreshers at camp | A protective ward that dims; a campfire to rekindle; a garden to water |

## Rewards

Every village game pays gold for genuine practice, and its own special reward for doing well. Each special reward feeds a different part of the pupil's progress, so every building is worth visiting.

- **Gold** is the common currency, paid for real attempts (capped per day so it can't be farmed). It buys clothes, armour and accessories.
- **The special reward** is paid for success and for moving up the game's levels. Each one is spent somewhere particular.

| Village game | Special reward | What it does |
| --- | --- | --- |
| The Golem Yard | Extra gold, as the golem's builder's wages | The village wall visibly grows round the village as stones are laid |
| The Observatory | Star shards | Enchant weapons and armour so they glow |
| The Mine Rails | Ore and gems | The materials the Forge needs for unique weapons, which links two buildings |
| The Dragon Roost | The dragon itself | It grows from hatchling to full size and gains colours; it becomes the pupil's companion on quests |
| The Portal Circle | Waystones | Open market stalls from far-off lands, each selling that setting's clothes and accessories |
| The Forge | Weapons | As now |
| The Sphinx | Riddle clues | Enough clues open the Sphinx's vault, which holds a rare item |
| The Troll Bridge | Troll trinkets | Odd hats, amulets and charms the troll hands over once won round |
| The Mage's Tower | Spells | Magic points and titles, as now |
| The Alchemy Lab | Potions | As now |

**Quests** pay differently. Their main reward is progress along the trail towards finishing the piece. Each minigame on the way also pays a smaller share of its exercise's special reward, so learning a piece still builds the dragon, the weapons and the rest. Finishing a quest gives one unique, named item that can't be got any other way.

## To agree

- [ ] The status of each skill and each way of learning a piece
- [ ] The ten exercises: any to drop, merge or add?
- [ ] Whether steady pulse is its own exercise or a later stage of rhythm reading
- [ ] Loud and soft needs a digital piano: keep it, knowing microphone users can't play it?
- [ ] The usual costume for backward chaining, with the bridge as its rare one
- [ ] Memory and key signatures: leave for later, or plan now?
- [ ] The village game for each exercise
- [ ] The special reward for each village game, and whether gold should be capped per day
- [ ] Quest rewards: trail progress, a share of special rewards, and one unique item at the end
- [ ] Which to build first: the Mine Rails and the Golem Yard were suggested, as they replace the Crystal Caves
