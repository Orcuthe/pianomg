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
  - fourteen metals in five tiers (Primitive to Mythic), each a stage of reading, from Copper (the landmarks) to Adamantine (everything, no landmark lines, a quicker heat);
  - 27 weapons and 26 pieces of armour (all metal), five tiers each. Weapons train speed against a racing clock; armour trains steady reading, rows of notes on a steady beat (dents for wrong keys, missing rings for missed beats);
  - cold forging is practice (no clock, makes nothing, a little gold) and opens hot forging, which makes the item and uses ingots;
  - metal comes from raiders, finer metals rarer and later, and tougher and more exacting to forge;
  - a new weapon or armour takes both the skill (the one before it forged Fine or better) and its blueprint, pieced together from scraps;
  - item quality, edge, dark quench and power; your gear.
- **Defend the Village** (single player): treble ogres from the right and bass vultures from the left carry boulder-notes towards the tower. Arrows smash armour or cut ropes, never creatures. Tough attackers need several hits, each on a new note a few steps away, so a weaker weapon means more reading. Vultures fly in a convoy. Waves, gold, metal and blueprint scraps.
- **The Alchemy Lab**: calm, untimed brewing from each child's weakest notes (and both notes of a pair they mix up), into four potions: clarity (every landmark lit, the Cs too), mending (repairs a breach), steady hand (wrong keys at the Forge leave no crack) and slowing (raiders stand still). First-try accuracy sets the strength. Potions are drunk from a belt in battle and in hot forging. Gold buys rare ingredients, shelf space, and potions ready-made (dear).
- **Traversal**: journeys to music. A made-up tune from the child's notes, one hand at a time (treble for the right, bass for the left), with a backing track; the child plays the gold notes in time, each judged as a sure step, a wobble (early or late), a stumble (a wrong key first) or a splash (missed). Four stages (the last note of each bar, any one note, two a bar, whole bars) and a tempo that creeps up. Gold, and metal and scraps found on the way. A timing check in Settings allows for each piano's or microphone's delay. With the microphone the backing is drums only and the app's own notes are muffled for the listener.
- **Key Dash**: a race through twenty notes, modelled on Note Rush's game. Six levels plus your own notes, stars by average time per note, best times per player, optional landmark hints, and a clock that can be hidden.

## Next

1. **The Loom, the Mage's Tower, dungeons and the Main Adventure**, as in the brief.
2. **More to spend gold on**: Forge upgrades; familiars' food, once familiars come (on hold for now: they would be tended in the Alchemy Lab).
3. **Sharing with family and friends**: for now, install the APK directly (allowing "unknown sources"; Fire tablets have no Google Play). Later, the Amazon Appstore and Google Play.

## To tune after play-testing

- **The Alchemy Lab**: calm, untimed brewing from each child's weakest notes (and both notes of a pair they mix up), into four potions: clarity (every landmark lit, the Cs too), mending (repairs a breach), steady hand (wrong keys at the Forge leave no crack) and slowing (raiders stand still). First-try accuracy sets the strength. Potions are drunk from a belt in battle and in hot forging. Gold buys rare ingredients, shelf space, and potions ready-made (dear).
- **Traversal**: journeys to music. A made-up tune from the child's notes, one hand at a time (treble for the right, bass for the left), with a backing track; the child plays the gold notes in time, each judged as a sure step, a wobble (early or late), a stumble (a wrong key first) or a splash (missed). Four stages (the last note of each bar, any one note, two a bar, whole bars) and a tempo that creeps up. Gold, and metal and scraps found on the way. A timing check in Settings allows for each piano's or microphone's delay. With the microphone the backing is drums only and the app's own notes are muffled for the listener.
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
