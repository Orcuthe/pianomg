import { strFromU8, unzipSync } from 'fflate';
import { parseMusicXml } from './musicxml.js';
import type { Score } from './types.js';
import { ScoreParseError } from './xml.js';

/** Unzip a compressed MusicXML (.mxl) file and return the main score's XML text. */
export function extractMxl(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new ScoreParseError('Could not unzip this .mxl file. It may be damaged.');
  }
  const container = files['META-INF/container.xml'];
  let rootPath: string | undefined;
  if (container) {
    const match = /<rootfile[^>]*full-path\s*=\s*["']([^"']+)["']/.exec(strFromU8(container));
    rootPath = match?.[1];
  }
  rootPath ??= Object.keys(files).find((name) => !name.startsWith('META-INF/') && /\.(xml|musicxml)$/i.test(name));
  const file = rootPath ? files[rootPath] : undefined;
  if (!file) throw new ScoreParseError('This .mxl file does not contain a MusicXML score.');
  return decodeText(file);
}

export function parseMxl(bytes: Uint8Array): Score {
  return parseMusicXml(extractMxl(bytes));
}

/** Decode XML bytes, honouring a UTF-16 byte order mark (some editors export UTF-16). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  return new TextDecoder('utf-8').decode(bytes);
}
