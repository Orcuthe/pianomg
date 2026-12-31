import { blueprint, isBlueprint, metal, type ArmourPlace, type BlueprintId, type Item } from './forge.js';
import type { GiftPlace } from './gifts.js';
import type { Player } from './players.js';

/**
 * Wearing the Forge's armour: one piece in each place (head, body, arms, legs, and a shield in the
 * off hand), mixed freely across the sets, over the pupil's own clothes. What's worn is kept by
 * blueprint, so a better one forged later (which takes the old one's place on the rack) is worn
 * instead. A patron's gift and a forged piece share a place: putting one on takes the other off.
 * Defence is all the worn pieces' added together.
 */

export const ARMOUR_PLACES: readonly ArmourPlace[] = ['head', 'body', 'arms', 'legs', 'shield'];

/** The gifts' name for each place (gifts have no shield, and their body is "chest"). */
export const GIFT_PLACE_OF: Partial<Record<ArmourPlace, GiftPlace>> = { head: 'head', body: 'chest', arms: 'arms', legs: 'legs' };

/** Where a forged item is worn, if it's armour. */
export const placeOf = (i: Pick<Item, 'blueprint'>): ArmourPlace | undefined => blueprint(i.blueprint).place;

/** The forged pieces worn, by place: only pieces on the rack. */
export function armourWorn(player: Player): Partial<Record<ArmourPlace, Item>> {
  const out: Partial<Record<ArmourPlace, Item>> = {};
  for (const [place, id] of Object.entries(player.armour ?? {})) {
    const item = player.inventory.find((i) => i.blueprint === id);
    if (item && placeOf(item) === place) out[place as ArmourPlace] = item;
  }
  return out;
}

/** Whether a forged item is being worn. */
export const isWorn = (player: Player, item: Item): boolean => !!placeOf(item) && player.armour?.[placeOf(item)!] === item.blueprint;

/**
 * Put a forged piece on (in its place, instead of what was there, a gift included) or take it off.
 * Returns the name of a gift taken off to make room, if any.
 */
export function wearArmour(player: Player, item: Item, on = true): string | null {
  const place = placeOf(item);
  if (!place || !player.inventory.includes(item)) return null;
  const armour = (player.armour ??= {});
  if (!on) {
    if (armour[place] === item.blueprint) delete armour[place];
    return null;
  }
  armour[place] = item.blueprint;
  const gp = GIFT_PLACE_OF[place];
  const gift = gp ? player.gifts?.worn[gp] : undefined;
  if (gp && gift) {
    delete player.gifts!.worn[gp];
    return gift;
  }
  return null;
}

/** Defence: every worn piece's, added up. */
export const defence = (player: Player): number => Object.values(armourWorn(player)).reduce((n, i) => n + (i?.power ?? 0), 0);

/** The colour a forged piece is drawn in: its metal's. */
export const armourColour = (item: Item): string => metal(item.metal).colour;

/** A saved record of what's worn, checked. */
export function parseArmour(raw: unknown): Partial<Record<ArmourPlace, BlueprintId>> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Partial<Record<ArmourPlace, BlueprintId>> = {};
  for (const [place, id] of Object.entries(raw)) if (ARMOUR_PLACES.includes(place as ArmourPlace) && isBlueprint(id) && blueprint(id).place === place) out[place as ArmourPlace] = id;
  return Object.keys(out).length ? out : undefined;
}
