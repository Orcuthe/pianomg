import { describe, expect, it } from 'vitest';
import {
  LibraryClient,
  LibraryError,
  MemorySessionStore,
  childFolders,
  decodeFile,
  encodeFile,
  fileFormat,
  folderTrail,
  makeInviteCode,
  normaliseTags,
  type Folder,
} from '../src/index.js';

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A pretend Supabase: answers each request with the first matching reply. */
function fakeServer(replies: Array<[RegExp, (call: Call) => { status?: number; body: unknown }]>) {
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? 'GET',
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const reply = replies.find(([pattern]) => pattern.test(`${call.method} ${call.url}`));
    if (!reply) return new Response(JSON.stringify({ message: 'no reply' }), { status: 500 });
    const { status = 200, body } = reply[1](call);
    return new Response(body === null ? null : JSON.stringify(body), { status });
  }) as typeof fetch;
  return { calls, fetcher };
}

const session = (extra: Record<string, unknown> = {}) => ({
  access_token: 'token-1',
  refresh_token: 'refresh-1',
  expires_in: 3600,
  user: { email: 'sam@example.com' },
  ...extra,
});

async function signedIn(replies: Parameters<typeof fakeServer>[0]) {
  const server = fakeServer([[/auth\/v1\/token\?grant_type=password/, () => ({ body: session() })], ...replies]);
  const client = new LibraryClient({ url: 'https://lib.example.co/', key: 'sb_publishable_x', fetch: server.fetcher });
  await client.signIn('sam@example.com', 'secret-password');
  server.calls.length = 0;
  return { client, calls: server.calls };
}

describe('signing in', () => {
  it('signs up, keeps the session in the given store, and sends the key and token', async () => {
    const sessions = new MemorySessionStore();
    const { calls, fetcher } = fakeServer([
      [/POST .*auth\/v1\/signup/, () => ({ body: session() })],
      [/rpc\/library_status/, () => ({ body: { member: false, keeper: false, name: null, empty: true } })],
    ]);
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'sb_publishable_x', fetch: fetcher, sessions });
    expect(client.configured).toBe(true);
    await client.signUp(' sam@example.com ', 'secret-password');
    expect(calls[0]!.body).toEqual({ email: 'sam@example.com', password: 'secret-password' });
    expect(calls[0]!.headers.apikey).toBe('sb_publishable_x');
    expect(calls[0]!.headers.authorization).toBeUndefined();
    expect((await sessions.load())?.email).toBe('sam@example.com');
    expect(await client.signedInAs()).toBe('sam@example.com');
    expect(await client.status()).toMatchObject({ empty: true });
    expect(calls[1]!.url).toBe('https://lib.example.co/rest/v1/rpc/library_status');
    expect(calls[1]!.headers.authorization).toBe('Bearer token-1');
  });

  it('picks up a saved session, so people stay signed in', async () => {
    const sessions = new MemorySessionStore();
    await sessions.save({ accessToken: 'saved', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, email: 'gran@example.com' });
    const { calls, fetcher } = fakeServer([[/library_folders/, () => ({ body: [] })]]);
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'k', fetch: fetcher, sessions });
    expect(await client.signedInAs()).toBe('gran@example.com');
    await client.folders();
    expect(calls[0]!.headers.authorization).toBe('Bearer saved');
  });

  it('refreshes a token that is about to run out', async () => {
    const sessions = new MemorySessionStore();
    await sessions.save({ accessToken: 'old', refreshToken: 'r-old', expiresAt: Date.now() + 10_000, email: 'gran@example.com' });
    const { calls, fetcher } = fakeServer([
      [/grant_type=refresh_token/, () => ({ body: session({ access_token: 'new', refresh_token: 'r-new', user: undefined }) })],
      [/library_folders/, () => ({ body: [] })],
    ]);
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'k', fetch: fetcher, sessions });
    await client.folders();
    expect(calls[0]!.body).toEqual({ refresh_token: 'r-old' });
    expect(calls[1]!.headers.authorization).toBe('Bearer new');
    expect(await sessions.load()).toMatchObject({ accessToken: 'new', refreshToken: 'r-new', email: 'gran@example.com' });
  });

  it('signs out when the refresh is refused', async () => {
    const sessions = new MemorySessionStore();
    await sessions.save({ accessToken: 'old', refreshToken: 'r-old', expiresAt: 0, email: 'gran@example.com' });
    const { fetcher } = fakeServer([[/grant_type=refresh_token/, () => ({ status: 400, body: { error_code: 'refresh_token_not_found' } })]]);
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'k', fetch: fetcher, sessions });
    await expect(client.folders()).rejects.toMatchObject({ code: 'signed_out' });
    expect(await sessions.load()).toBeNull();
  });

  it('explains sign-in problems in plain words', async () => {
    const { fetcher } = fakeServer([
      [/grant_type=password/, () => ({ status: 400, body: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } })],
      [/signup/, (c) => (c.body as { password: string }).password === 'short'
        ? { status: 422, body: { error_code: 'weak_password', msg: 'Password should be at least 6 characters.' } }
        : { status: 422, body: { error_code: 'user_already_exists', msg: 'User already registered' } }],
    ]);
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'k', fetch: fetcher });
    await expect(client.signIn('a@b.c', 'nope')).rejects.toMatchObject({ code: 'bad_login' });
    await expect(client.signUp('a@b.c', 'short')).rejects.toMatchObject({ code: 'weak_password', message: 'Please choose a longer password (at least 6 characters).' });
    await expect(client.signUp('a@b.c', 'long-enough')).rejects.toMatchObject({ code: 'email_taken' });
  });

  it('says so when the project wants emails confirmed first', async () => {
    const { fetcher } = fakeServer([[/signup/, () => ({ body: { id: 'u1', email: 'a@b.c' } })]]);
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'k', fetch: fetcher });
    await expect(client.signUp('a@b.c', 'long-enough')).rejects.toMatchObject({ code: 'confirm_email' });
    expect(await client.signedInAs()).toBeNull();
  });

  it('gives a clear error with no connection, and when signed out', async () => {
    const client = new LibraryClient({ url: 'https://lib.example.co', key: 'k', fetch: (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch });
    await expect(client.signIn('a@b.c', 'x')).rejects.toMatchObject({ code: 'network' });
    await expect(client.folders()).rejects.toMatchObject({ code: 'signed_out' });
    expect(new LibraryClient({ url: '', key: '' }).configured).toBe(false);
  });

  it('forgets the session on sign out', async () => {
    const { client, calls } = await signedIn([[/logout/, () => ({ status: 204, body: null })]]);
    await client.signOut();
    expect(calls[0]!.url).toMatch(/auth\/v1\/logout$/);
    expect(await client.signedInAs()).toBeNull();
  });
});

describe('membership', () => {
  it('joins with a code and a name', async () => {
    const { client, calls } = await signedIn([[/rpc\/library_join/, () => ({ body: { member: true, keeper: false, name: 'Gran', empty: false } })]]);
    expect(await client.join('maple-oboe-river-42', 'Gran')).toMatchObject({ member: true });
    expect(calls[0]!.body).toEqual({ invite_code: 'maple-oboe-river-42', display_name: 'Gran' });
  });

  it('explains a wrong code and too many tries', async () => {
    let reply = 'bad_code';
    const { client } = await signedIn([[/rpc\/library_join/, () => ({ body: { error: reply } })]]);
    await expect(client.join('nope', 'Gran')).rejects.toMatchObject({ code: 'bad_code' });
    reply = 'too_many_tries';
    await expect(client.join('nope', 'Gran')).rejects.toMatchObject({ code: 'too_many_tries', message: expect.stringContaining('hour') });
  });

  it('deletes the account and signs out', async () => {
    const { client, calls } = await signedIn([[/rpc\/library_leave/, () => ({ status: 204, body: null })]]);
    await client.deleteAccount();
    expect(calls[0]!.method).toBe('POST');
    expect(await client.signedInAs()).toBeNull();
  });
});

describe('browsing', () => {
  const row = { id: 'p1', folder_id: 'f2', title: 'Silent Night', composer: 'Gruber', tags: ['Christmas'], file_name: 'silent.mxl', format: 'mxl', bars: 24, size: 3, added_at: '2026-12-03' };

  it('lists folders, the pieces in one, and the top of the library', async () => {
    const { client, calls } = await signedIn([
      [/library_folders/, () => ({ body: [{ id: 'f1', parent_id: null, name: 'Christmas', locked: true }] })],
      [/library_pieces/, () => ({ body: [{ ...row, title: 'Book 10' }, { ...row, title: 'Book 2' }] })],
    ]);
    expect(await client.folders()).toEqual([{ id: 'f1', parentId: null, name: 'Christmas', locked: true }]);
    expect((await client.pieces('f1')).map((p) => p.title)).toEqual(['Book 2', 'Book 10']);
    expect(calls[1]!.url).toContain('folder_id=eq.f1');
    await client.pieces(null);
    expect(calls[2]!.url).toContain('folder_id=is.null');
  });

  it('searches, and skips the server for an empty search', async () => {
    const { client, calls } = await signedIn([[/rpc\/library_search/, () => ({ body: [row] })]]);
    expect(await client.search('  ')).toEqual([]);
    expect(calls).toHaveLength(0);
    const found = await client.search(' silent night ');
    expect(calls[0]!.body).toEqual({ words: 'silent night' });
    expect(found[0]).toMatchObject({ id: 'p1', folderId: 'f2', fileName: 'silent.mxl', format: 'mxl', tags: ['Christmas'] });
  });

  it('downloads a piece as bytes or text', async () => {
    const { client } = await signedIn([[/library_files/, (c) => ({ body: c.url.includes('p1') ? [{ data: encodeFile(new Uint8Array([80, 75, 3])) }] : [] })]]);
    const file = await client.download({ id: 'p1', fileName: 'silent.mxl', format: 'mxl' });
    expect(file).toEqual({ fileName: 'silent.mxl', data: new Uint8Array([80, 75, 3]) });
    await expect(client.download({ id: 'gone', fileName: 'x.mxl', format: 'mxl' })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('says plainly when only a keeper may do something', async () => {
    const { client } = await signedIn([[/library_folders/, () => ({ status: 403, body: { code: '42501', message: 'new row violates row-level security policy' } })]]);
    const error = await client.makeFolder('Hack', null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LibraryError);
    expect(error).toMatchObject({ code: 'not_allowed', message: 'Only the library’s keeper can do that.' });
  });
});

describe('books, suggestions and reports', () => {
  it('opens a locked book with its password, and explains a wrong one', async () => {
    let reply: unknown = { error: 'bad_code' };
    const { client, calls } = await signedIn([[/rpc\/library_unlock/, () => ({ body: reply })]]);
    await expect(client.unlock('book1', 'nope')).rejects.toMatchObject({ code: 'bad_code', message: expect.stringContaining('password') });
    reply = { error: 'too_many_tries' };
    await expect(client.unlock('book1', 'nope')).rejects.toMatchObject({ code: 'too_many_tries' });
    reply = { ok: true };
    await client.unlock('book1', 'Treble42');
    expect(calls[2]!.body).toEqual({ folder: 'book1', password: 'Treble42' });
  });

  it('lets a keeper set, read and remove book passwords', async () => {
    const { client, calls } = await signedIn([
      [/rpc\/library_set_password/, () => ({ status: 204, body: null })],
      [/library_book_codes/, () => ({ body: [{ folder_id: 'book1', code: 'Treble42' }] })],
    ]);
    await client.setPassword('book1', ' Treble42 ');
    await client.setPassword('book1', null);
    expect(calls.map((c) => c.body)).toEqual([{ folder: 'book1', password: 'Treble42' }, { folder: 'book1', password: null }]);
    await expect(client.setPassword('book1', 'abc')).rejects.toMatchObject({ code: 'bad_input' });
    expect(await client.passwords()).toEqual(new Map([['book1', 'Treble42']]));
  });

  it('reports a piece, and gives keepers what to check with its reports', async () => {
    const waiting = { id: 'p2', folder_id: null, title: 'Jingle Bells', composer: '', tags: [], file_name: 'j.musicxml', format: 'musicxml', bars: 8, size: 9, added_at: 'now', added_by: 'gran', status: 'waiting', hidden: false };
    const reported = { ...waiting, id: 'p3', title: 'Minuet', status: 'shared', hidden: true };
    const { client, calls } = await signedIn([
      [/rpc\/library_report/, () => ({ status: 204, body: null })],
      [/rpc\/library_approve/, () => ({ status: 204, body: null })],
      [/library_pieces/, () => ({ body: [waiting, reported] })],
      [/library_reports/, () => ({ body: [{ piece_id: 'p3', reason: 'Wrong notes', at: 'then' }] })],
    ]);
    await client.report('p3', '  Wrong notes ');
    expect(calls[0]!.body).toEqual({ piece: 'p3', reason: 'Wrong notes' });
    const list = await client.toCheck();
    expect(calls[1]!.url).toContain('or=(status.eq.waiting,hidden.is.true)');
    expect(list.map((x) => [x.piece.title, x.piece.status, x.piece.hidden, x.reports.length])).toEqual([
      ['Jingle Bells', 'waiting', false, 0],
      ['Minuet', 'shared', true, 1],
    ]);
    await client.approve('p2');
    expect(calls.at(-1)!.body).toEqual({ piece: 'p2' });
  });
});

describe('ratings, likes and thanks', () => {
  it('rates, likes and thanks, and reads the totals', async () => {
    const { client, calls } = await signedIn([
      [/rpc\/library_(rate|like|thank)$/, () => ({ status: 204, body: null })],
      [/rpc\/library_scores/, () => ({ body: [{ piece_id: 'p1', rating: '4.5', ratings: 2, likes: 3, thanks: 1, my_stars: 4, my_like: true, my_thanks: false }] })],
      [/rpc\/library_thanks_received/, () => ({ body: [{ piece_id: 'p1', title: 'Jingle Bells', from_name: 'Ben', note: 'Lovely!', at: 'now' }] })],
    ]);
    await client.rate('p1', 4);
    await client.like('p1', false);
    await client.thank('p1', '  Lovely! ');
    expect(calls.map((c) => c.body)).toEqual([{ piece: 'p1', stars: 4 }, { piece: 'p1', liked: false }, { piece: 'p1', note: 'Lovely!' }]);
    await expect(client.rate('p1', 6)).rejects.toMatchObject({ code: 'bad_input' });
    expect((await client.scores(['p1', 'p1'])).get('p1')).toEqual({ rating: 4.5, ratings: 2, likes: 3, thanks: 1, myStars: 4, myLike: true, myThanks: false });
    expect(calls[3]!.body).toEqual({ pieces: ['p1'] });
    expect(await client.scores([])).toEqual(new Map());
    expect(await client.thanksReceived()).toEqual([{ pieceId: 'p1', title: 'Jingle Bells', from: 'Ben', note: 'Lovely!', at: 'now' }]);
  });
});

describe('keeping the library', () => {
  it('adds a piece with its file, tidying the details', async () => {
    const { client, calls } = await signedIn([
      [/POST .*library_pieces/, (c) => ({ status: 201, body: [{ id: 'p9', added_at: 'now', ...(c.body as object) }] })],
      [/POST .*library_files/, () => ({ status: 201, body: [] })],
    ]);
    const piece = await client.addPiece({ folderId: 'f1', title: '  Minuet in G ', composer: 'Petzold', tags: ['Grade 1', ' grade 1', 'Baroque'], fileName: 'minuet.musicxml', data: '<score-partwise/>', bars: 32 });
    expect(calls[0]!.headers.prefer).toBe('return=representation');
    expect(calls[0]!.body).toEqual({ folder_id: 'f1', title: 'Minuet in G', composer: 'Petzold', tags: ['Grade 1', 'Baroque'], file_name: 'minuet.musicxml', format: 'musicxml', bars: 32, size: 17 });
    expect(calls[1]!.body).toEqual({ piece_id: 'p9', data: '<score-partwise/>' });
    expect(piece).toMatchObject({ id: 'p9', title: 'Minuet in G', format: 'musicxml' });
  });

  it('takes the piece back out if its file cannot be saved', async () => {
    const { client, calls } = await signedIn([
      [/POST .*library_pieces/, (c) => ({ status: 201, body: [{ id: 'p9', added_at: 'now', ...(c.body as object) }] })],
      [/POST .*library_files/, () => ({ status: 400, body: { code: '23514', message: 'too big' } })],
      [/DELETE .*library_pieces\?id=eq.p9/, () => ({ status: 204, body: null })],
    ]);
    await expect(client.addPiece({ folderId: null, title: 'X', fileName: 'x.mid', data: new Uint8Array([1]) })).rejects.toBeInstanceOf(LibraryError);
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST', 'DELETE']);
  });

  it('refuses files it does not take, before sending anything', async () => {
    const { client, calls } = await signedIn([]);
    await expect(client.addPiece({ folderId: null, title: 'X', fileName: 'x.pdf', data: 'x' })).rejects.toMatchObject({ code: 'bad_file' });
    await expect(client.addPiece({ folderId: null, title: 'X', fileName: 'x.mid', data: new Uint8Array(3_000_000) })).rejects.toMatchObject({ code: 'too_big' });
    await expect(client.makeFolder('   ', null)).rejects.toMatchObject({ code: 'bad_name' });
    expect(calls).toHaveLength(0);
  });

  it('makes, lists and deletes invite codes', async () => {
    const { client, calls } = await signedIn([
      [/POST .*library_invites/, (c) => ({ status: 201, body: [{ made_at: 'now', ...(c.body as object) }] })],
      [/GET .*library_invites/, () => ({ body: [{ code: 'a-b-c-12', note: 'Gran', uses_left: 1, made_at: 'now' }] })],
      [/DELETE .*library_invites/, () => ({ status: 204, body: null })],
    ]);
    expect(await client.makeInvite('a-b-c-12', ' Gran ', 0)).toEqual({ code: 'a-b-c-12', note: 'Gran', usesLeft: 1, madeAt: 'now' });
    expect(await client.invites()).toEqual([{ code: 'a-b-c-12', note: 'Gran', usesLeft: 1, madeAt: 'now' }]);
    await client.deleteInvite('a-b-c-12');
    expect(calls[2]!.url).toContain('code=eq.a-b-c-12');
  });
});

describe('helpers', () => {
  const folders: Array<Omit<Folder, 'locked'>> = [
    { id: 'books', parentId: null, name: 'Books' },
    { id: 'b10', parentId: 'books', name: 'Book 10' },
    { id: 'b2', parentId: 'books', name: 'Book 2' },
    { id: 'xmas', parentId: null, name: 'Christmas' },
    { id: 'loop', parentId: 'loop2', name: 'Loop' },
    { id: 'loop2', parentId: 'loop', name: 'Loop 2' },
  ];

  it('finds the trail down to a folder, and its subfolders in a sensible order', () => {
    expect(folderTrail(folders, 'b2').map((f) => f.name)).toEqual(['Books', 'Book 2']);
    expect(folderTrail(folders, null)).toEqual([]);
    expect(folderTrail(folders, 'loop')).toHaveLength(2);
    expect(childFolders(folders, null).map((f) => f.name)).toEqual(['Books', 'Christmas']);
    expect(childFolders(folders, 'books').map((f) => f.name)).toEqual(['Book 2', 'Book 10']);
  });

  it('knows the file kinds and round-trips files', () => {
    expect(['a.musicxml', 'a.XML', 'a.mxl', 'a.mid', 'a.MIDI', 'a.pdf', 'a'].map(fileFormat)).toEqual(['musicxml', 'musicxml', 'mxl', 'midi', 'midi', null, null]);
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(decodeFile(encodeFile(bytes), 'midi')).toEqual(bytes);
    expect(decodeFile(encodeFile('<x/>'), 'musicxml')).toBe('<x/>');
  });

  it('tidies tags', () => {
    expect(normaliseTags(' ABRSM  Grade 1, christmas,, Christmas ')).toEqual(['ABRSM Grade 1', 'christmas']);
  });

  it('makes readable invite codes', () => {
    let n = 0;
    expect(makeInviteCode(() => n++)).toBe('apple-banjo-cello-13');
    expect(makeInviteCode()).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d\d$/);
  });
});
