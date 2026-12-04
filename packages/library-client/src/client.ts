import { decodeFile, encodeFile, fileFormat, normaliseTags } from './helpers.js';
import type { Folder, Invite, Member, NewPiece, PieceFile, PieceFormat, PieceSummary, Scores, Status, ThankYou, ToCheck } from './types.js';

export interface LibraryConfig {
  /** The Supabase project's URL, like https://abcd.supabase.co */
  url: string;
  /** The project's publishable (or legacy anon) key. Public by design: the database rules guard everything. */
  key: string;
  /** Where to keep the sign-in between visits. Defaults to memory (signed out when the page closes). */
  sessions?: SessionStore;
  /** For tests, or a platform without a global fetch. */
  fetch?: typeof fetch;
}

/** A signed-in session. */
export interface Session {
  accessToken: string;
  refreshToken: string;
  /** When the access token runs out, in milliseconds since 1970. */
  expiresAt: number;
  email: string;
}

export interface SessionStore {
  load(): Promise<Session | null>;
  save(session: Session | null): Promise<void>;
}

export class MemorySessionStore implements SessionStore {
  private session: Session | null = null;
  async load() {
    return this.session;
  }
  async save(session: Session | null) {
    this.session = session;
  }
}

/**
 * Something went wrong, with a message fit to show a learner or parent. `code` is for code:
 * 'network', 'signed_out', 'bad_login', 'email_taken', 'weak_password', 'confirm_email',
 * 'bad_code', 'too_many_tries', 'not_allowed', 'not_found', 'too_big', 'bad_file', 'bad_name',
 * 'bad_input' or 'server'.
 */
export class LibraryError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'LibraryError';
  }
}

interface PieceRow {
  id: string;
  folder_id: string | null;
  title: string;
  composer: string;
  tags: string[];
  file_name: string;
  format: PieceFormat;
  bars: number;
  size: number;
  added_at: string;
  added_by: string | null;
  status: 'waiting' | 'shared';
  hidden: boolean;
}

interface FolderRow {
  id: string;
  parent_id: string | null;
  name: string;
  locked?: boolean;
}

const PIECE_COLUMNS = 'id,folder_id,title,composer,tags,file_name,format,bars,size,added_at,added_by,status,hidden';
const FOLDER_COLUMNS = 'id,parent_id,name,locked';
const toFolder = (r: FolderRow): Folder => ({ id: r.id, parentId: r.parent_id, name: r.name, locked: r.locked ?? false });
/** The largest file the library takes. A big MusicXML file is a few hundred kilobytes. */
const MAX_FILE_BYTES = 2_500_000;

const toPiece = (r: PieceRow): PieceSummary => ({
  id: r.id,
  folderId: r.folder_id,
  title: r.title,
  composer: r.composer,
  tags: r.tags,
  fileName: r.file_name,
  format: r.format,
  bars: r.bars,
  size: r.size,
  addedAt: r.added_at,
  addedBy: r.added_by ?? null,
  status: r.status ?? 'shared',
  hidden: r.hidden ?? false,
});

const byTitle = (a: PieceSummary, b: PieceSummary) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });

/** The shared library, as one signed-in (or signed-out) person sees it. */
export class LibraryClient {
  private readonly base: string;
  private readonly fetcher: typeof fetch;
  private readonly sessions: SessionStore;
  private session: Session | null = null;
  private loaded: Promise<void> | null = null;

  constructor(private readonly config: LibraryConfig) {
    this.base = config.url.replace(/\/+$/, '');
    this.fetcher = config.fetch ?? ((...args) => fetch(...args));
    this.sessions = config.sessions ?? new MemorySessionStore();
  }

  /** Whether this client has a server to talk to at all. */
  get configured(): boolean {
    return /^https:\/\/./.test(this.base) && this.config.key.length > 0;
  }

  /** The signed-in email address, or null. */
  async signedInAs(): Promise<string | null> {
    await this.load();
    return this.session?.email ?? null;
  }

  // ---- signing in ------------------------------------------------------------------------

  /** Make an account. Signs in straight away, unless the project asks people to confirm their email first. */
  async signUp(email: string, password: string): Promise<void> {
    const body = await this.auth('signup', { email: email.trim(), password });
    if (!body.access_token) {
      throw new LibraryError('confirm_email', 'Nearly there: open the email we just sent, tap the link in it, then sign in here.');
    }
    await this.keep(body);
  }

  async signIn(email: string, password: string): Promise<void> {
    await this.keep(await this.auth('token?grant_type=password', { email: email.trim(), password }));
  }

  async signOut(): Promise<void> {
    await this.load();
    const token = this.session?.accessToken;
    await this.setSession(null);
    if (token) {
      // Best effort: the session is forgotten here whatever the server says.
      await this.fetcher(`${this.base}/auth/v1/logout`, { method: 'POST', headers: { apikey: this.config.key, authorization: `Bearer ${token}` } }).catch(() => {});
    }
  }

  // ---- membership ------------------------------------------------------------------------

  async status(): Promise<Status> {
    const status = await this.rpc<Status>('library_status', {});
    return { ...status, toCheck: status.toCheck ?? 0 };
  }

  /** Join with an invite code. The very first person needs no code and becomes the keeper. */
  async join(inviteCode: string, name: string): Promise<Status> {
    const result = await this.rpc<Status | { error: string }>('library_join', { invite_code: inviteCode, display_name: name });
    if ('error' in result) {
      throw result.error === 'too_many_tries'
        ? new LibraryError('too_many_tries', 'Too many wrong codes. Please wait an hour, then try again.')
        : new LibraryError('bad_code', 'That invite code isn’t right, or has been used up. Check it with the person who gave it to you.');
    }
    return result;
  }

  /** Delete this account, and with it the membership. Pieces already added stay in the library. */
  async deleteAccount(): Promise<void> {
    await this.rpc('library_leave', {});
    await this.setSession(null);
  }

  // ---- browsing --------------------------------------------------------------------------

  /** Every folder in the library (a family library has dozens, not thousands). */
  async folders(): Promise<Folder[]> {
    const rows = await this.rest<FolderRow[]>('GET', `library_folders?select=${FOLDER_COLUMNS}`);
    return rows.map(toFolder);
  }

  /** The pieces directly in a folder (null: the top of the library), by title. */
  async pieces(folderId: string | null): Promise<PieceSummary[]> {
    const where = folderId ? `folder_id=eq.${encodeURIComponent(folderId)}` : 'folder_id=is.null';
    const rows = await this.rest<PieceRow[]>('GET', `library_pieces?select=${PIECE_COLUMNS}&${where}`);
    return rows.map(toPiece).sort(byTitle);
  }

  /** Pieces whose title, composer, tags or folder names contain every word typed. */
  async search(words: string): Promise<PieceSummary[]> {
    if (!words.trim()) return [];
    const rows = await this.rpc<PieceRow[]>('library_search', { words: words.trim() });
    return rows.map(toPiece);
  }

  /** Open a locked folder (a book) with its password. Everything inside it then shows, for good. */
  async unlock(folderId: string, password: string): Promise<void> {
    const result = await this.rpc<{ ok?: boolean; error?: string }>('library_unlock', { folder: folderId, password });
    if (result.error === 'too_many_tries') throw new LibraryError('too_many_tries', 'Too many wrong passwords. Please wait an hour, then try again.');
    if (!result.ok) throw new LibraryError('bad_code', 'That password isn’t right. Check it with the library’s keeper.');
  }

  /** The locked folders this person has opened with their password. */
  async unlocked(): Promise<Set<string>> {
    const rows = await this.rest<Array<{ folder_id: string }>>('GET', 'library_unlocks?select=folder_id');
    return new Set(rows.map((r) => r.folder_id));
  }

  /** Report a piece (wrong notes, or it shouldn't be shared). It's hidden until a keeper looks at it. */
  async report(pieceId: string, reason: string): Promise<void> {
    await this.rpc('library_report', { piece: pieceId, reason: reason.trim().slice(0, 500) });
  }

  // ---- ratings, likes and thanks ---------------------------------------------------------

  /** Rate a piece 1 to 5 stars, or 0 to take the rating away. */
  async rate(pieceId: string, stars: number): Promise<void> {
    const whole = Math.round(stars);
    if (whole < 0 || whole > 5) throw new LibraryError('bad_input', 'Stars go from 1 to 5.');
    await this.rpc('library_rate', { piece: pieceId, stars: whole });
  }

  async like(pieceId: string, liked = true): Promise<void> {
    await this.rpc('library_like', { piece: pieceId, liked });
  }

  /** Thank whoever shared a piece. The note is seen only by them. Thanking again changes the note. */
  async thank(pieceId: string, note = ''): Promise<void> {
    await this.rpc('library_thank', { piece: pieceId, note: note.trim().slice(0, 300) });
  }

  /** Totals for these pieces, by id. Pieces this person can't see are left out. */
  async scores(pieceIds: readonly string[]): Promise<Map<string, Scores>> {
    if (!pieceIds.length) return new Map();
    const rows = await this.rpc<Array<{ piece_id: string; rating: number | string | null; ratings: number; likes: number; thanks: number; my_stars: number | null; my_like: boolean; my_thanks: boolean }>>('library_scores', { pieces: [...new Set(pieceIds)] });
    return new Map(
      rows.map((r) => [
        r.piece_id,
        { rating: r.rating === null ? null : Number(r.rating), ratings: r.ratings, likes: r.likes, thanks: r.thanks, myStars: r.my_stars, myLike: r.my_like, myThanks: r.my_thanks },
      ]),
    );
  }

  /** Thank-yous for pieces this person shared, newest first. */
  async thanksReceived(): Promise<ThankYou[]> {
    const rows = await this.rpc<Array<{ piece_id: string; title: string; from_name: string; note: string; at: string }>>('library_thanks_received', {});
    return rows.map((r) => ({ pieceId: r.piece_id, title: r.title, from: r.from_name, note: r.note, at: r.at }));
  }

  async download(piece: Pick<PieceSummary, 'id' | 'fileName' | 'format'>): Promise<PieceFile> {
    const rows = await this.rest<Array<{ data: string }>>('GET', `library_files?select=data&piece_id=eq.${encodeURIComponent(piece.id)}`);
    if (!rows[0]) throw new LibraryError('not_found', 'That piece has been taken out of the library.');
    return { fileName: piece.fileName, data: decodeFile(rows[0].data, piece.format) };
  }

  // ---- keeping the library (keepers only; the server refuses anyone else) -----------------

  async makeFolder(name: string, parentId: string | null): Promise<Folder> {
    const [row] = await this.rest<FolderRow[]>('POST', `library_folders?select=${FOLDER_COLUMNS}`, { name: tidyName(name), parent_id: parentId });
    return toFolder(row!);
  }

  async renameFolder(id: string, name: string): Promise<void> {
    await this.rest('PATCH', `library_folders?id=eq.${encodeURIComponent(id)}`, { name: tidyName(name) });
  }

  /** Delete a folder with everything in it: its subfolders and their pieces too. */
  async deleteFolder(id: string): Promise<void> {
    await this.rest('DELETE', `library_folders?id=eq.${encodeURIComponent(id)}`);
  }

  /**
   * Lock a folder with a password (a book), change its password, or pass null to open it to every
   * member again. Members who already typed the old password keep their access.
   */
  async setPassword(folderId: string, password: string | null): Promise<void> {
    if (password !== null && password.trim().length < 4) throw new LibraryError('bad_input', 'Please use at least 4 characters for the password.');
    await this.rpc('library_set_password', { folder: folderId, password: password === null ? null : password.trim() });
  }

  /** Each locked folder's password, by folder id, for keepers to give out. */
  async passwords(): Promise<Map<string, string>> {
    const rows = await this.rest<Array<{ folder_id: string; code: string }>>('GET', 'library_book_codes?select=folder_id,code');
    return new Map(rows.map((r) => [r.folder_id, r.code]));
  }

  /** Suggested and reported pieces waiting for a keeper, newest first. */
  async toCheck(): Promise<ToCheck[]> {
    const [rows, reports] = await Promise.all([
      this.rest<PieceRow[]>('GET', `library_pieces?select=${PIECE_COLUMNS}&or=(status.eq.waiting,hidden.is.true)&order=added_at.desc`),
      this.rest<Array<{ piece_id: string; reason: string; at: string }>>('GET', 'library_reports?select=piece_id,reason,at&order=at'),
    ]);
    return rows.map((r) => ({
      piece: toPiece(r),
      reports: reports.filter((x) => x.piece_id === r.id).map((x) => ({ reason: x.reason, at: x.at })),
    }));
  }

  /** Put a suggested or reported piece into the library for everyone, clearing its reports. */
  async approve(pieceId: string): Promise<void> {
    await this.rpc('library_approve', { piece: pieceId });
  }

  /**
   * Add a piece. A keeper's goes straight into the library. Anyone else's is a suggestion: only
   * they and the keepers see it until a keeper approves it, and it can't go in a locked folder.
   */
  async addPiece(piece: NewPiece): Promise<PieceSummary> {
    const format = fileFormat(piece.fileName);
    if (!format) throw new LibraryError('bad_file', 'The library takes MusicXML (.musicxml, .xml, .mxl) and MIDI (.mid) files.');
    if (format === 'musicxml' && typeof piece.data !== 'string') throw new LibraryError('bad_file', 'MusicXML should be given as text.');
    const data = encodeFile(piece.data);
    const size = typeof piece.data === 'string' ? new TextEncoder().encode(piece.data).length : piece.data.length;
    if (size > MAX_FILE_BYTES) throw new LibraryError('too_big', 'That file is too big for the library (the limit is 2.5 MB).');
    const [row] = await this.rest<PieceRow[]>('POST', `library_pieces?select=${PIECE_COLUMNS}`, {
      folder_id: piece.folderId,
      title: piece.title.trim().slice(0, 200) || piece.fileName,
      composer: (piece.composer ?? '').trim().slice(0, 200),
      tags: normaliseTags(piece.tags ?? []),
      file_name: piece.fileName.slice(0, 200),
      format,
      bars: piece.bars ?? 0,
      size,
    });
    try {
      await this.rest('POST', 'library_files', { piece_id: row!.id, data });
    } catch (error) {
      await this.deletePiece(row!.id).catch(() => {});
      throw error;
    }
    return toPiece(row!);
  }

  async updatePiece(id: string, changes: { title?: string; composer?: string; tags?: string[]; folderId?: string | null }): Promise<void> {
    const body: Record<string, unknown> = {};
    if (changes.title !== undefined) body.title = changes.title.trim().slice(0, 200);
    if (changes.composer !== undefined) body.composer = changes.composer.trim().slice(0, 200);
    if (changes.tags !== undefined) body.tags = normaliseTags(changes.tags);
    if (changes.folderId !== undefined) body.folder_id = changes.folderId;
    await this.rest('PATCH', `library_pieces?id=eq.${encodeURIComponent(id)}`, body);
  }

  async deletePiece(id: string): Promise<void> {
    await this.rest('DELETE', `library_pieces?id=eq.${encodeURIComponent(id)}`);
  }

  async invites(): Promise<Invite[]> {
    const rows = await this.rest<Array<{ code: string; note: string; uses_left: number; made_at: string }>>('GET', 'library_invites?select=code,note,uses_left,made_at&order=made_at.desc');
    return rows.map((r) => ({ code: r.code, note: r.note, usesLeft: r.uses_left, madeAt: r.made_at }));
  }

  async makeInvite(code: string, note: string, uses: number): Promise<Invite> {
    const [row] = await this.rest<Array<{ code: string; note: string; uses_left: number; made_at: string }>>('POST', 'library_invites', {
      code,
      note: note.trim().slice(0, 200),
      uses_left: Math.max(1, Math.min(500, Math.round(uses))),
    });
    return { code: row!.code, note: row!.note, usesLeft: row!.uses_left, madeAt: row!.made_at };
  }

  async deleteInvite(code: string): Promise<void> {
    await this.rest('DELETE', `library_invites?code=eq.${encodeURIComponent(code)}`);
  }

  async members(): Promise<Member[]> {
    const rows = await this.rest<Array<{ user_id: string; name: string; keeper: boolean; joined_at: string }>>('GET', 'library_members?select=user_id,name,keeper,joined_at&order=joined_at');
    return rows.map((r) => ({ userId: r.user_id, name: r.name, keeper: r.keeper, joinedAt: r.joined_at }));
  }

  async removeMember(userId: string): Promise<void> {
    await this.rest('DELETE', `library_members?user_id=eq.${encodeURIComponent(userId)}`);
  }

  // ---- plumbing --------------------------------------------------------------------------

  private load(): Promise<void> {
    this.loaded ??= this.sessions.load().then((s) => {
      this.session = s;
    });
    return this.loaded;
  }

  private async setSession(session: Session | null) {
    await this.load();
    this.session = session;
    await this.sessions.save(session);
  }

  private async keep(body: AuthBody) {
    await this.setSession({
      accessToken: body.access_token!,
      refreshToken: body.refresh_token!,
      expiresAt: body.expires_at ? body.expires_at * 1000 : Date.now() + (body.expires_in ?? 3600) * 1000,
      email: body.user?.email ?? '',
    });
  }

  private async call(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetcher(url, init);
    } catch {
      throw new LibraryError('network', 'Can’t reach the library. Check the internet connection and try again.');
    }
  }

  private async auth(path: string, body: unknown): Promise<AuthBody> {
    const response = await this.call(`${this.base}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: this.config.key, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await response.json().catch(() => ({}))) as AuthBody;
    if (!response.ok) throw authError(response.status, json);
    return json;
  }

  /** A fresh access token, refreshing it if it's about to run out. */
  private async token(): Promise<string> {
    await this.load();
    const session = this.session;
    if (!session) throw new LibraryError('signed_out', 'Please sign in to the library.');
    if (session.expiresAt - Date.now() > 60_000) return session.accessToken;
    try {
      const body = await this.auth('token?grant_type=refresh_token', { refresh_token: session.refreshToken });
      await this.keep({ ...body, user: body.user ?? { email: session.email } });
    } catch (error) {
      if (error instanceof LibraryError && error.code === 'network') throw error;
      await this.setSession(null);
      throw new LibraryError('signed_out', 'Please sign in to the library again.');
    }
    return this.session!.accessToken;
  }

  private async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    return this.rest<T>('POST', `rpc/${name}`, args);
  }

  private async rest<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      apikey: this.config.key,
      authorization: `Bearer ${await this.token()}`,
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (method === 'POST' && !path.startsWith('rpc/')) headers.prefer = 'return=representation';
    const response = await this.call(`${this.base}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    const json = text ? (JSON.parse(text) as unknown) : null;
    if (!response.ok) throw restError(response.status, (json ?? {}) as { code?: string; message?: string });
    return json as T;
  }
}

interface AuthBody {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: { email?: string };
  error_code?: string;
  code?: string | number;
  msg?: string;
  error?: string;
  error_description?: string;
}

function tidyName(name: string): string {
  const tidy = name.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!tidy) throw new LibraryError('bad_name', 'Please give the folder a name.');
  return tidy;
}

function authError(status: number, body: AuthBody): LibraryError {
  const code = String(body.error_code ?? body.error ?? '');
  const message = body.msg ?? body.error_description ?? '';
  if (code === 'invalid_credentials' || code === 'invalid_grant') return new LibraryError('bad_login', 'That email and password don’t match. Check them and try again.');
  if (code === 'user_already_exists' || code === 'email_exists') return new LibraryError('email_taken', 'There’s already an account with that email. Sign in instead.');
  if (code === 'weak_password') return new LibraryError('weak_password', `Please choose a longer password${/(\d+) characters/.test(message) ? ` (at least ${/(\d+) characters/.exec(message)![1]} characters)` : ''}.`);
  if (code === 'email_not_confirmed') return new LibraryError('confirm_email', 'Please open the email we sent you and tap the link in it first.');
  if (code === 'validation_failed' || code === 'email_address_invalid') return new LibraryError('bad_login', 'Please check the email address.');
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || status === 429) return new LibraryError('too_many_tries', 'Too many tries. Please wait a few minutes and try again.');
  return new LibraryError('server', `The library couldn’t do that (${message || status}).`);
}

function restError(status: number, body: { code?: string; message?: string }): LibraryError {
  if (status === 401 && body.code === 'PGRST301') return new LibraryError('signed_out', 'Please sign in to the library again.');
  if (body.code === '42501' || status === 403) return new LibraryError('not_allowed', 'Only the library’s keeper can do that.');
  if (body.code === '28000') return new LibraryError('signed_out', 'Please sign in to the library.');
  if (body.code === '23514' || body.code === '22023') return new LibraryError('bad_input', body.message ?? 'That wasn’t quite right.');
  return new LibraryError('server', `The library couldn’t do that (${body.message ?? status}).`);
}
