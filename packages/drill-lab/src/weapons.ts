import type { BlueprintId } from '@pianomg/keyquest-core';

/**
 * The picture of each Forge weapon held in the hand (art/hero). Six borrow the nearest picture until
 * their own are drawn: the katar, claymore, greatsword, zweihänder, greataxe and executioner's axe.
 */
export const WEAPON_PICTURE: Partial<Record<BlueprintId, string>> = {
  beltknife: 'w4x2-5',
  seax: 'weapons2-3',
  dagger: 'weapons3-2',
  stiletto: 'weapons6-1',
  hatchet: 'wtest-2',
  dirk: 'wtest-1',
  katar: 'weapons3-3',
  handaxe: 'w4x2-2',
  shortsword: 'weapons2-2',
  gladius: 'weapons4-7',
  armingsword: 'w4x2-1',
  rapier: 'w4x2-7',
  scimitar: 'weapons3-1',
  cutlass: 'weapons4-5',
  beardedaxe: 'weapons7-2',
  battleaxe: 'weapons4-2',
  falchion: 'weapons2-1',
  katana: 'weapons7-5',
  bastardsword: 'weapons7-1',
  longsword: 'weapons4-1',
  broadaxe: 'weapons2-7',
  claymore: 'weapons4-1',
  greatsword: 'weapons7-1',
  zweihander: 'w4x2-1',
  daneaxe: 'weapons6-5',
  greataxe: 'weapons6-5',
  executionersaxe: 'weapons7-2',
};
