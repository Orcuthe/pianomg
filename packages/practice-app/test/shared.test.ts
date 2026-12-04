import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LibraryError, type Folder, type LibraryClient, type PieceSummary, type Status } from '@pianomg/library-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Library } from '../src/library.js';
import { SharedScreen } from '../src/shared.js';
import { MemoryStore } from '../src/store.js';

const twinkle = readFileSync(join(process.cwd(), 'src/pieces/twinkle.musicxml'), 'utf8');

/** A pretend library server holding one family's folders and pieces. */
function fakeClient() {
  const state = {
    signedIn: false,
    status: { member: false, keeper: false, name: null, empty: false, toCheck: 0 } as Status,
    folders: [
      { id: 'books', parentId: null, name: 'Books', locked: false },
      { id: 'book1', parentId: 'books', name: 'Piano Book 1', locked: false },
      { id: 'xmas', parentId: null, name: 'Christmas', locked: false },
    ] as Folder[],
    pieces: [
      { id: 'p1', folderId: 'book1', title: 'Twinkle', composer: 'Traditional', tags: ['Grade 1'], fileName: 'twinkle.musicxml', format: 'musicxml', bars: 12, size: 1, addedAt: '', addedBy: 'sam', status: 'shared', hidden: false },
    ] as PieceSummary[],
    added: [] as unknown[],
    unlocked: new Set<string>(),
    passwords: new Map<string, string>(),
    reports: [] as Array<[string, string]>,
    ratings: new Map<string, number>(),
    likes: new Set<string>(),
    thanked: [] as Array<[string, string]>,
    thanksIn: [] as Array<{ pieceId: string; title: string; from: string; note: string; at: string }>,
    approved: [] as string[],
  };
  /** What a member can see: nothing inside a locked folder they haven't opened. */
  const open = (folderId: string | null) => {
    if (state.status.keeper) return true;
    for (let f = state.folders.find((x) => x.id === folderId); f; f = state.folders.find((x) => x.id === f!.parentId)) {
      if (f.locked && !state.unlocked.has(f.id)) return false;
    }
    return true;
  };
  const client = {
    configured: true,
    signedInAs: async () => (state.signedIn ? 'gran@example.com' : null),
    signIn: async (email: string, password: string) => {
      if (password !== 'right') throw new LibraryError('bad_login', 'That email and password don’t match.');
      state.signedIn = true;
    },
    signUp: async () => {
      state.signedIn = true;
    },
    signOut: async () => {
      state.signedIn = false;
    },
    status: async () => state.status,
    join: async (code: string, name: string) => {
      if (code !== 'maple-oboe-river-42') throw new LibraryError('bad_code', 'That invite code isn’t right.');
      state.status = { member: true, keeper: false, name, empty: false, toCheck: 0 };
      return state.status;
    },
    folders: async () => state.folders.filter((f) => open(f.parentId)),
    pieces: async (folderId: string | null) => (open(folderId) ? state.pieces.filter((p) => p.folderId === folderId && (state.status.keeper || !p.hidden)) : []),
    unlocked: async () => state.unlocked,
    scores: async (ids: string[]) =>
      new Map(ids.map((id) => [id, { rating: state.ratings.has(id) ? state.ratings.get(id)! : null, ratings: state.ratings.has(id) ? 1 : 0, likes: state.likes.has(id) ? 1 : 0, thanks: state.thanked.filter(([p]) => p === id).length, myStars: state.ratings.get(id) ?? null, myLike: state.likes.has(id), myThanks: state.thanked.some(([p]) => p === id) }])),
    thanksReceived: async () => state.thanksIn,
    rate: async (id: string, stars: number) => {
      if (stars) state.ratings.set(id, stars);
      else state.ratings.delete(id);
    },
    like: async (id: string, liked: boolean) => {
      if (liked) state.likes.add(id);
      else state.likes.delete(id);
    },
    thank: async (id: string, note: string) => {
      state.thanked.push([id, note]);
    },
    passwords: async () => state.passwords,
    unlock: async (folderId: string, password: string) => {
      if (state.passwords.get(folderId) !== password) throw new LibraryError('bad_code', 'That password isn’t right.');
      state.unlocked.add(folderId);
    },
    setPassword: async (folderId: string, password: string | null) => {
      state.folders.find((f) => f.id === folderId)!.locked = password !== null;
      if (password) state.passwords.set(folderId, password);
    },
    report: async (id: string, reason: string) => {
      state.reports.push([id, reason]);
      state.pieces.find((p) => p.id === id)!.hidden = true;
    },
    toCheck: async () => state.pieces.filter((p) => p.status === 'waiting' || p.hidden).map((piece) => ({ piece, reports: state.reports.filter(([id]) => id === piece.id).map(([, reason]) => ({ reason, at: '' })) })),
    approve: async (id: string) => {
      state.approved.push(id);
      const piece = state.pieces.find((p) => p.id === id)!;
      piece.status = 'shared';
      piece.hidden = false;
    },
    deletePiece: async (id: string) => {
      state.pieces = state.pieces.filter((p) => p.id !== id);
    },
    search: async (words: string) => state.pieces.filter((p) => p.title.toLowerCase().includes(words.toLowerCase())),
    download: async () => ({ fileName: 'twinkle.musicxml', data: twinkle }),
    makeFolder: async (name: string, parentId: string | null) => {
      const folder = { id: `f${state.folders.length}`, parentId, name, locked: false };
      state.folders.push(folder);
      return folder;
    },
    addPiece: async (piece: { folderId: string | null; title: string }) => {
      state.added.push(piece);
      state.pieces.push({ id: `p${state.pieces.length + 1}`, folderId: piece.folderId, title: piece.title, composer: '', tags: [], fileName: 'x.musicxml', format: 'musicxml', bars: 12, size: 1, addedAt: '', addedBy: 'me', status: state.status.keeper ? 'shared' : 'waiting', hidden: false });
    },
    invites: async () => [],
    members: async () => [{ userId: 'me', name: 'Gran', keeper: false, joinedAt: '' }],
    deleteAccount: vi.fn(async () => {
      state.signedIn = false;
    }),
  };
  return { state, client: client as unknown as LibraryClient };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const text = () => document.getElementById('sharedBody')!.textContent!.replace(/\s+/g, ' ');
function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) document.querySelector<HTMLInputElement>(`#shared [name=${name}]`)!.value = value;
}
async function submit() {
  document.querySelector<HTMLFormElement>('#shared form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  await flush();
}
async function click(label: string) {
  const button = [...document.querySelectorAll<HTMLElement>('#shared button')].find((b) => b.textContent!.trim().startsWith(label));
  if (!button) throw new Error(`No button "${label}" in: ${text()}`);
  button.click();
  await flush();
  await flush();
}

describe('shared library screen', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="shared"><p id="sharedError" hidden></p><div id="sharedBody"></div></div>';
  });

  it('takes a learner from signing in, through joining, to adding a piece from a subfolder', async () => {
    const { client } = fakeClient();
    const store = new MemoryStore();
    const library = new Library(store);
    const opened: string[] = [];
    const screen = new SharedScreen(store, library, (id) => opened.push(id), client);

    await screen.open();
    expect(text()).toContain('Sign in to the private shared library');

    fill({ email: 'gran@example.com', password: 'wrong' });
    await submit();
    expect(document.getElementById('sharedError')!.textContent).toContain('don’t match');

    fill({ email: 'gran@example.com', password: 'right' });
    await submit();
    expect(text()).toContain('Join the library');

    fill({ code: 'nope', name: 'Gran' });
    await submit();
    expect(document.getElementById('sharedError')!.hidden).toBe(false);

    fill({ code: 'maple-oboe-river-42', name: 'Gran' });
    await submit();
    expect(text()).toContain('Books');
    expect(text()).toContain('Christmas');
    expect(text()).not.toContain('Keeper');

    await click('Books');
    await click('Piano Book 1');
    expect(text()).toMatch(/Library›Books›Piano Book 1/);
    expect(text()).toContain('Twinkle');

    await click('Add to my pieces');
    const mine = await library.list();
    expect(mine).toHaveLength(1);
    expect(mine[0]!.piece).toMatchObject({ title: 'Twinkle', sharedId: 'p1' });
    expect(opened).toEqual([mine[0]!.piece.id]);

    await screen.open();
    expect(text()).toContain('In your pieces: open');
  });

  it('searches across folders, saying where each piece is', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: false, name: 'Gran', empty: false, toCheck: 0 };
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    const box = document.getElementById('sharedSearch') as HTMLInputElement;
    box.focus();
    box.value = 'twin';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 350));
    await flush();
    expect(text()).toContain('1 piece found');
    expect(text()).toContain('Books › Piano Book 1');
    expect(document.activeElement?.id).toBe('sharedSearch');
  });

  it('lets the first person start the library as keeper, make a folder, and add a piece to it', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: false, keeper: false, name: null, empty: true, toCheck: 0 };
    state.folders = [];
    state.pieces = [];
    client.join = async (_code, name) => (state.status = { member: true, keeper: true, name, empty: false, toCheck: 0 });
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    expect(text()).toContain('you’ll be the library’s keeper');
    expect(document.querySelector('#shared [name=code]')).toBeNull();
    fill({ name: 'Sam' });
    await submit();
    expect(text()).toContain('The library is empty');

    fill({ name: 'Christmas' });
    await submit();
    await click('Christmas');
    const input = document.getElementById('sharedFile') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File([twinkle], 'twinkle.musicxml')], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
    expect(text()).toContain('Add “twinkle.musicxml” for Christmas');
    fill({ tags: 'Carols, Grade 1' });
    await submit();
    expect(state.added[0]).toMatchObject({ folderId: state.folders[0]!.id, title: 'Twinkle, Twinkle, Little Star', tags: ['Carols', 'Grade 1'], fileName: 'twinkle.musicxml' });
  });

  it('deletes the account only on a second tap', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: false, name: 'Gran', empty: false, toCheck: 0 };
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    await click('Delete my account');
    expect(client.deleteAccount).not.toHaveBeenCalled();
    await click('Tap again');
    expect(client.deleteAccount).toHaveBeenCalledOnce();
    expect(text()).toContain('Sign in');
  });

  it("shows a locked book's name, and its pieces once the right password is typed", async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: false, name: 'Gran', empty: false, toCheck: 0 };
    state.folders[1]!.locked = true;
    state.passwords.set('book1', 'Treble42');
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    await click('Books');
    expect(text()).toContain('Locked: needs its password');
    await click('Piano Book 1');
    expect(text()).toContain('Piano Book 1 is locked');
    expect(text()).not.toContain('Twinkle');
    expect(text()).not.toContain('Share a piece');
    fill({ password: 'wrong' });
    await submit();
    expect(document.getElementById('sharedError')!.textContent).toContain('isn’t right');
    fill({ password: 'Treble42' });
    await submit();
    expect(text()).toContain('Twinkle');
    expect(text()).not.toContain('is locked');
  });

  it('lets a keeper lock a book with a password and see it', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: true, name: 'Sam', empty: false, toCheck: 0 };
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    await click('Books');
    await click('Lock with a password');
    fill({ password: 'Treble42' });
    await submit();
    expect(state.folders[1]!.locked).toBe(true);
    expect(text()).toContain('Password: Treble42');
    expect(text()).toContain('Unlock for everyone');
  });

  it('lets a member suggest a free-to-share piece, and report one', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: false, name: 'Gran', empty: false, toCheck: 0 };
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    await click('Christmas');
    const input = document.getElementById('sharedFile') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File([twinkle], 'twinkle.musicxml')], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
    expect(text()).toContain('Suggest “twinkle.musicxml” for Christmas');
    expect(document.querySelector<HTMLInputElement>('#shared [name=free]')!.required).toBe(true);
    await submit();
    expect(text()).toContain('The keeper will check it');
    expect(text()).toContain('Waiting for the keeper');

    await click('Library');
    await click('Books');
    await click('Piano Book 1');
    await click('Report');
    fill({ reason: 'Wrong notes in bar 3' });
    await submit();
    expect(state.reports).toEqual([['p1', 'Wrong notes in bar 3']]);
    expect(text()).toContain('hidden until the keeper');
    expect(text()).not.toContain('Twinkle');
  });

  it('shows the keeper what to check, and puts a suggestion in the library', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: true, name: 'Sam', empty: false, toCheck: 1 };
    state.pieces.push({ ...state.pieces[0]!, id: 'p2', folderId: 'xmas', title: 'Jingle Bells', addedBy: 'me', status: 'waiting' });
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    expect(text()).toContain('1 piece to check');
    await click('Look at it');
    expect(text()).toContain('Suggested by Gran for Christmas');
    await click('Put it in the library');
    expect(state.approved).toEqual(['p2']);
    expect(text()).toContain('All done');
  });

  it('rates, likes and thanks, sorts by most liked, and shows thanks received', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: false, name: 'Gran', empty: false, toCheck: 0, me: 'gran' };
    state.pieces.push({ ...state.pieces[0]!, id: 'p2', title: 'Aardvark March' });
    state.thanksIn = [{ pieceId: 'p9', title: 'Jingle Bells', from: 'Ben', note: 'Lovely!', at: '' }];
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    expect(text()).toContain('You’ve been thanked once');
    await click('Books');
    await click('Piano Book 1');
    const titles = () => [...document.querySelectorAll('#shared .piece strong')].map((e) => e.textContent);
    expect(titles()).toEqual(['Aardvark March', 'Twinkle']);
    document.querySelector<HTMLButtonElement>('[data-act=rate][data-id="p1:4"]')!.click();
    await flush();
    await flush();
    expect(state.ratings.get('p1')).toBe(4);
    expect(text()).toContain('4.0 from 1 rating');
    document.querySelector<HTMLButtonElement>('[data-act=like][data-id="p1"]')!.click();
    await flush();
    await flush();
    expect(state.likes.has('p1')).toBe(true);
    const sort = document.getElementById('sharedSort') as HTMLSelectElement;
    sort.value = 'liked';
    sort.dispatchEvent(new Event('change', { bubbles: true }));
    expect(titles()).toEqual(['Twinkle', 'Aardvark March']);
    document.querySelector<HTMLButtonElement>('[data-act=thank][data-id="p1"]')!.click();
    await flush();
    fill({ note: 'Thank you!' });
    await submit();
    expect(state.thanked).toEqual([['p1', 'Thank you!']]);
    expect(text()).toContain('Thanked');
  });
});
