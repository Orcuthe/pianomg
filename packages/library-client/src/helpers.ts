import type { Folder, PieceFormat } from './types.js';

/** The folders from the top of the library down to `id`, inclusive. Empty for the top itself. */
export function folderTrail<F extends Pick<Folder, 'id' | 'parentId'>>(folders: readonly F[], id: string | null): F[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const trail: F[] = [];
  const seen = new Set<string>();
  for (let f = id ? byId.get(id) : undefined; f && !seen.has(f.id); f = f.parentId ? byId.get(f.parentId) : undefined) {
    seen.add(f.id);
    trail.unshift(f);
  }
  return trail;
}

/** The folders directly inside `parentId` (null: the top), sorted by name as people expect ("Book 2" before "Book 10"). */
export function childFolders<F extends Pick<Folder, 'parentId' | 'name'>>(folders: readonly F[], parentId: string | null): F[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

/** The kind of file, from its name, or null if the library doesn't take it. */
export function fileFormat(fileName: string): PieceFormat | null {
  const ext = /\.([a-z]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  if (ext === 'musicxml' || ext === 'xml') return 'musicxml';
  if (ext === 'mxl') return 'mxl';
  if (ext === 'mid' || ext === 'midi') return 'midi';
  return null;
}

/** A file as the database keeps it: MusicXML as itself, anything else as base64. */
export function encodeFile(data: string | Uint8Array): string {
  if (typeof data === 'string') return data;
  let binary = '';
  for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The reverse of `encodeFile`, for a file of the given kind. */
export function decodeFile(text: string, format: PieceFormat): string | Uint8Array {
  if (format === 'musicxml') return text;
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Tags from what someone typed: split on commas, tidied, without repeats (ignoring capitals). */
export function normaliseTags(input: string | readonly string[]): string[] {
  const parts = typeof input === 'string' ? input.split(',') : input;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const tag = part.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      out.push(tag);
    }
  }
  return out;
}

const WORDS = [
  'apple', 'banjo', 'cello', 'daisy', 'eagle', 'fiddle', 'grape', 'harp', 'island', 'jazz', 'kite', 'lemon',
  'maple', 'nutmeg', 'oboe', 'piano', 'quartz', 'river', 'sonata', 'tango', 'tulip', 'violin', 'willow', 'zebra',
  'amber', 'breeze', 'cocoa', 'drum', 'ember', 'forest', 'garden', 'honey', 'lantern', 'meadow', 'otter', 'pebble',
  'robin', 'snow', 'thistle', 'velvet', 'walnut', 'acorn', 'bramble', 'clover', 'dolphin', 'fern', 'heron', 'juniper',
];

/**
 * An invite code that's easy to read out or type: three words and a number, like "maple-oboe-river-42".
 * About 10 million possibilities, and the library allows each account only 10 wrong tries an hour,
 * so guessing one is not practical.
 */
export function makeInviteCode(random: (n: number) => number = secureRandom): string {
  const word = () => WORDS[random(WORDS.length)]!;
  return `${word()}-${word()}-${word()}-${10 + random(90)}`;
}

function secureRandom(n: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! % n;
}
