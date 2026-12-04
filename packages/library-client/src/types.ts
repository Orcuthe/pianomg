/** What the signed-in person is in the library. */
export interface Status {
  /** They have joined with an invite code (or were the first to join). */
  member: boolean;
  /** They can make folders, add and remove pieces, and make invite codes. */
  keeper: boolean;
  /** The name they joined with, or null before joining. */
  name: string | null;
  /** Nobody has joined yet: the next person to join needs no code and becomes the keeper. */
  empty: boolean;
  /** Keepers only (0 for others): suggested and reported pieces waiting for a look. */
  toCheck: number;
}

export interface Folder {
  id: string;
  /** null for a folder at the top of the library. */
  parentId: string | null;
  name: string;
  /** Locked with a password (a book): members see inside only once they've typed it. */
  locked: boolean;
}

export type PieceFormat = 'musicxml' | 'mxl' | 'midi';

/** A piece as listed: everything but the file itself. */
export interface PieceSummary {
  id: string;
  /** null for a piece at the top of the library. */
  folderId: string | null;
  title: string;
  composer: string;
  tags: string[];
  fileName: string;
  format: PieceFormat;
  bars: number;
  /** The file's size in bytes. */
  size: number;
  addedAt: string;
  /** Who added it (a member's user id), if they're still a member. */
  addedBy: string | null;
  /** 'waiting': suggested by a member, seen only by them and keepers until a keeper approves it. */
  status: 'waiting' | 'shared';
  /** Reported, and hidden from members until a keeper looks at it. Only keepers see these. */
  hidden: boolean;
}

/** A piece for a keeper to look at: a member's suggestion, or a reported piece with its reports. */
export interface ToCheck {
  piece: PieceSummary;
  reports: Array<{ reason: string; at: string }>;
}

/** A downloaded piece: MusicXML as text, .mxl and MIDI as bytes. */
export interface PieceFile {
  fileName: string;
  data: string | Uint8Array;
}

/** A piece to add: a keeper's goes straight in, anyone else's is a suggestion. */
export interface NewPiece {
  folderId: string | null;
  title: string;
  composer?: string;
  tags?: string[];
  fileName: string;
  data: string | Uint8Array;
  bars?: number;
}

export interface Invite {
  code: string;
  /** Who it's for, as the keeper wrote it. */
  note: string;
  usesLeft: number;
  madeAt: string;
}

export interface Member {
  userId: string;
  name: string;
  keeper: boolean;
  joinedAt: string;
}
