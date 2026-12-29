# KeyQuest art: credits

Every picture in this folder was made for KeyQuest with an AI image generator, from prompts written for
the project. The generator's terms place no restrictions on how its pictures are used, shared or
published.

The pictures are released under the same MIT licence as the rest of this repository (see `LICENSE` at
the root). No copyrighted characters, artworks or third-party material were used.

The prompts are kept in the "KeyQuest image prompts" working document, with a checklist of what has
been made.

## The font

`fonts/almendra-700.woff2` is Almendra Bold by Ana Sanfelippo, under the SIL Open Font License 1.1 (`fonts/OFL-Almendra.txt`), taken from the Fontsource package. It letters the village's signs.

## How the files were prepared

- Backgrounds (`place-*`, `setting-*`, `village-ground`, `frame-*`, `title`): resized to 1600 pixels wide
  and saved as WebP.
- Village pieces (`village-*`): pale background removed, edges softened, resized to 1600 pixels.
- Characters, dragons and the raider (`char-*`, `dragon-*`, `raider-*`): background removed, resized to
  at most 1100 pixels (800 for the raider).
- Items and the badge (`item-*`, `badge-title`): background removed, edges softened, cropped and resized to at most 512 pixels.

## What is here

| Group | Files |
| --- | --- |
| Village ground and pieces | village-ground, village-forge, village-tower, village-lab, village-golemyard, village-mine, village-observatory, village-roost, village-well, village-road, village-dash, village-wall, village-wall-1 to village-wall-4 (the wall as it grows) |
| New places (stand in the village until their games are built) | village-tavern, village-mill, village-market |
| Village life (scenery) | deco-cottage-1 to deco-cottage-4, deco-orchard, deco-haycart, deco-barrels, deco-lamp |
| Villagers and animals | folk-baker, folk-water, folk-bench, folk-children, folk-goat, folk-chickens, folk-cat, folk-horsecart |
| Places (backdrops) | place-forge, place-tower-study, place-lab, place-golemyard, place-minerails, place-observatory, place-roost, place-tavern, place-mill, place-market |
| Quest settings | setting-forest, setting-sea, setting-mountains, setting-ruins |
| Characters | char-forger, char-mage, char-alchemist, char-captain, char-mineforeman, char-golem, char-starreader, char-dragonkeeper, char-guide, char-boatman, char-lamplighter, char-runekeeper, char-creature, char-stonewright, char-bandleader, char-miller |
| Faces (for speech bubbles) | face-forger, face-mage, face-alchemist and one for every other character: square crops of the character pictures |
| Dragons | dragon-1, dragon-2, dragon-3 |
| Items | item-sword, item-battleaxe, item-roundshield, item-helmet, item-bow, item-potion-red, item-potion-violet, item-potion-blue, item-goldpurse, item-starshard, item-ore, item-gems, item-wallstone |
| Raiders | raider-boulder, raider-ogre, raider-vulture |
| Frames, badge, sign and title | frame-spellbook, frame-parchment, badge-title, sign-board (the blank board the village's signs are lettered on), title |
| App icon | icon (512 WebP), icon-1024 (PNG, for the app stores) |

## Where the game uses them

`build.mjs` copies this folder to `dist/art`, and PianOMG's build copies it beside `keyquest.html`, so the
pictures load as needed rather than making the page bigger. `src/art.ts` puts them on screen:

- the village map on the home screen, built from the pieces (a building appears only once the game has
  its place, and opens that place);
- a picture at the top of each place's own screen;
- the teachers' faces in their speech bubbles (so far the Master Forger).

If a picture can't be loaded, the game carries on as before.

`layout.py` lays the village out: each piece is sized from its real height and how far back it stands, matched to the perspective of the ground picture, so the whole village is to one scale. Every piece's ground patch is feathered into the grass.
