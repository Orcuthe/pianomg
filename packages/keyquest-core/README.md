# @pianomg/keyquest-core

KeyQuest's game rules, kept apart from the screens so they can be tested on their own. It runs on [`@pianomg/drill-engine`](../drill-engine), which knows nothing about games.

Part of [PianOMG](../../README.md). MIT licensed. Not published to npm.

## The Forge

Three choices make an item:

| Choice | What it decides | Options |
| --- | --- | --- |
| Metal | Which notes | Iron (landmarks and neighbours), Silver (treble stave), Deep-bronze (bass stave). Obsidian (sharps and flats) and Star-metal (ledger lines) are shown as coming later |
| Blueprint | What is asked | Dagger (single notes), Buckler (steps), Longsword (skips: thirds, fourths, fifths). Plate armour (switching staves) and Greatsword (two notes together) are coming later |
| Heat | The clock | Cold: no clock. Hot: the adaptive clock, open once the metal's notes are known (`heatAvailable`) |

A forging is graded with `scoreForging` and `forgeItem`:

- **Quality**, from notes right first time: Flawless (all), Fine (95%+), Tempered (80%+), Crude (60%+), Cracked.
- **A wrong key cracks the steel** and counts against quality. **A cooled note** (hot forging's clock ran out) only needed reheating: it doesn't count against quality, only against the edge.
- **Edge**, hot forging only, from typical strike speed once accuracy is at least 85% and at most one note in five cooled: Balanced (2 s or quicker), Razor-honed (1.4 s), Masterwork (1 s).
- **Dark quench**: forged without the landmark lines, for 10% more power.
- **Power** (attack for weapons, defence for armour) combines blueprint, metal, quality, edge and dark quench.

## Defend the Village

Ogres walk in from both ends of the stave, each carrying a boulder that is a note, along that note's line or space. Built on the engine's `TargetSession`.

- **Roads** (`ROADS`): the near fields (landmarks), the valley roads (C3 to G4) and the far hills (C2 to C6).
- **Waves** (`wave(n)`): wave 1 is eight ogres, one at a time; each wave adds two more (up to 20), up to three at once from wave 4, brutes from wave 2 and a chieftain at the end of every wave from 3. Three ogres reaching the wall and the village falls.
- **Hits**: each ogre kind has health, and the player's best weapon's power is taken off per hit: `hitsFor(kind, power)`, from one to three. With nothing forged, the village fights with a stick (power 2).
- **Rewards** (`siegeRewards`): gold for every ogre stopped (half if the village fell, a bonus for no breaches), and blueprint scraps (one ogre in four, always from a chieftain). Five scraps make a blueprint.
- **Progress** (`recordDefence`, `nextWave`): gold, scraps and the highest wave held on each road are kept on the player.

## Players

`Save` holds every player on the device: name, note record (`StatsBook` JSON), inventory and last choices. `parseSave` reads a save back and drops anything it can't use, so a damaged save never stops the app.
