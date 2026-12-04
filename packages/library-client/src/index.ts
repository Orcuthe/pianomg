/**
 * @pianomg/library-client: a private, invite-only shared music library for piano apps.
 *
 * Talks to a Supabase project set up with `server/setup.sql`, over plain `fetch` (no other
 * dependencies). People sign in with an email and password, join with an invite code, then
 * browse folders and subfolders of pieces, search them, and download them. Keepers also make
 * folders, add and remove pieces, lock folders (books) with a password, and make invite codes.
 * Members can suggest pieces for a keeper to approve, report pieces, rate them, like them and
 * thank whoever shared them. The database's own
 * rules enforce who can do what, so the project's public key can ship inside an open-source app.
 */

export { LibraryClient, LibraryError, MemorySessionStore } from './client.js';
export type { LibraryConfig, Session, SessionStore } from './client.js';
export {
  childFolders,
  decodeFile,
  encodeFile,
  fileFormat,
  folderTrail,
  makeInviteCode,
  normaliseTags,
} from './helpers.js';
export type { Folder, Invite, Member, NewPiece, PieceFile, PieceFormat, PieceSummary, Scores, Status, ThankYou, ToCheck } from './types.js';
