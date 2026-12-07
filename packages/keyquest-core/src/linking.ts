/**
 * KeyQuest inside PianOMG: its players are PianOMG's pupils. Each pupil has one KeyQuest player,
 * linked by the pupil's id, holding their gear and progress. And moving progress over from the
 * standalone KeyQuest app, which can't share storage with PianOMG, by a code.
 */
import { addPlayer, parseSave, type Player, type Save } from './players.js';

export interface Pupil {
  id: string;
  name: string;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Make sure every pupil has a player, linking an unlinked player of the same name where there is one
 * (and taking the pupil's name for it), and make the current pupil's player current. Players with
 * no pupil are kept (they may yet be brought in), but aren't among the pupils' players.
 */
export function linkPupils(save: Save, pupils: readonly Pupil[], current: string | null, now = Date.now()): void {
  for (const pupil of pupils) {
    if (save.players.some((p) => p.pupil === pupil.id)) continue;
    const named = save.players.find((p) => !p.pupil && sameName(p.name, pupil.name));
    if (named) {
      named.pupil = pupil.id;
      continue;
    }
    const keep = save.current;
    let name = pupil.name.trim().slice(0, 20) || 'Player';
    for (let n = 2; save.players.some((p) => sameName(p.name, name)); n++) name = `${pupil.name.trim().slice(0, 16)} ${n}`;
    const player = addPlayer(save, name, now + save.players.length);
    player.pupil = pupil.id;
    save.current = keep;
  }
  // A pupil's player takes their name as it is in PianOMG (renamed there, say).
  for (const pupil of pupils) {
    const player = save.players.find((p) => p.pupil === pupil.id);
    if (player && pupil.name.trim()) player.name = pupil.name.trim().slice(0, 20);
  }
  const mine = pupilPlayers(save, pupils);
  const chosen = mine.find((p) => p.pupil === current) ?? (mine.some((p) => p.id === save.current) ? null : mine[0]);
  if (chosen) save.current = chosen.id;
  else if (!mine.some((p) => p.id === save.current)) save.current = null;
}

/** The players of these pupils, in the pupils' order. */
export function pupilPlayers(save: Save, pupils: readonly Pupil[]): Player[] {
  return pupils.map((u) => save.players.find((p) => p.pupil === u.id)).filter((p): p is Player => !!p);
}

const PREFIX = 'KEYQUEST1:';

/** The whole save as a code to copy into PianOMG. */
export function progressCode(save: Save): string {
  const bytes = new TextEncoder().encode(JSON.stringify(save));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return PREFIX + btoa(binary);
}

/** A code back to a save, or null if it isn't one (spaces and line breaks from pasting are ignored). */
export function readProgressCode(code: string): Save | null {
  const clean = code.replace(/\s+/g, '');
  if (!clean.startsWith(PREFIX)) return null;
  try {
    const binary = atob(clean.slice(PREFIX.length));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const save = parseSave(JSON.parse(new TextDecoder().decode(bytes)));
    return save.players.length ? save : null;
  } catch {
    return null;
  }
}

/** For each player in a code, the pupil of the same name, if any (each pupil at most once). */
export function suggestMatches(imported: Save, pupils: readonly Pupil[]): Array<{ player: Player; pupil: string | null }> {
  const taken = new Set<string>();
  return imported.players.map((player) => {
    const pupil = pupils.find((u) => !taken.has(u.id) && sameName(u.name, player.name));
    if (pupil) taken.add(pupil.id);
    return { player, pupil: pupil?.id ?? null };
  });
}

/**
 * Bring players in from a code: each chosen pupil's player becomes the brought-in one (its gear,
 * progress and note record), keeping the link and the pupil's name. Returns how many came in.
 */
export function bringIn(save: Save, pupils: readonly Pupil[], choices: ReadonlyArray<{ player: Player; pupil: string | null }>, now = Date.now()): number {
  let n = 0;
  for (const { player, pupil } of choices) {
    const who = pupils.find((u) => u.id === pupil);
    if (!who) continue;
    const at = save.players.findIndex((p) => p.pupil === who.id);
    const brought: Player = { ...structuredClone(player), id: at >= 0 ? save.players[at]!.id : `${now.toString(36)}-in${n}`, name: who.name.slice(0, 20), pupil: who.id };
    if (at >= 0) save.players[at] = brought;
    else save.players.push(brought);
    n++;
  }
  return n;
}
