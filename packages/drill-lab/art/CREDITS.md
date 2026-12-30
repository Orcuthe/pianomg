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

- Backgrounds (`place-*`, `setting-*`, `village`, `frame-*`, `title`): resized to 1600 pixels wide
  and saved as WebP.
- The village (`village`): resized to 1800 pixels wide. The Golem Yard's wall (`village-wall-1` to `-4`): pale background removed, edges softened.
- Characters, dragons and the raider (`char-*`, `dragon-*`, `raider-*`): background removed, resized to
  at most 1100 pixels (800 for the raider).
- Items and the badge (`item-*`, `badge-title`): background removed, edges softened, cropped and resized to at most 512 pixels.

## What is here

| Group | Files |
| --- | --- |
| The village | village (the whole village in one picture), village-wall-1 to village-wall-4 (the Golem Yard's wall as it grows) |
| The hero | hero-villager (the first outfit; more to come) |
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

`village.webp` is the whole village in one picture (December 2026), made with the same tool; the places on the map are boxes over it, set in `src/art.ts`.

`hero/` is the hero's picture library (December 2026), made by Sam with the same tool as sheets of
interchangeable pieces on one bald figure; `hero/build.py` and the scripts beside it cut them into the
layers in `hero/parts`, listed in `hero/hero.json`, which `src/doll.ts` puts together and colours.
