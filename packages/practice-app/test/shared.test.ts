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
    status: { member: false, keeper: false, name: null, empty: false } as Status,
    folders: [
      { id: 'books', parentId: null, name: 'Books' },
      { id: 'book1', parentId: 'books', name: 'Piano Book 1' },
      { id: 'xmas', parentId: null, name: 'Christmas' },
    ] as Folder[],
    pieces: [
      { id: 'p1', folderId: 'book1', title: 'Twinkle', composer: 'Traditional', tags: ['Grade 1'], fileName: 'twinkle.musicxml', format: 'musicxml', bars: 12, size: 1, addedAt: '' },
    ] as PieceSummary[],
    added: [] as unknown[],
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
      state.status = { member: true, keeper: false, name, empty: false };
      return state.status;
    },
    folders: async () => state.folders,
    pieces: async (folderId: string | null) => state.pieces.filter((p) => p.folderId === folderId),
    search: async (words: string) => state.pieces.filter((p) => p.title.toLowerCase().includes(words.toLowerCase())),
    download: async () => ({ fileName: 'twinkle.musicxml', data: twinkle }),
    makeFolder: async (name: string, parentId: string | null) => {
      const folder = { id: `f${state.folders.length}`, parentId, name };
      state.folders.push(folder);
      return folder;
    },
    addPiece: async (piece: unknown) => {
      state.added.push(piece);
    },
    invites: async () => [],
    members: async () => [],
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
    state.status = { member: true, keeper: false, name: 'Gran', empty: false };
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
    state.status = { member: false, keeper: false, name: null, empty: true };
    state.folders = [];
    state.pieces = [];
    client.join = async (_code, name) => (state.status = { member: true, keeper: true, name, empty: false });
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
    expect(text()).toContain('Add “twinkle.musicxml” to Christmas');
    fill({ tags: 'Carols, Grade 1' });
    await submit();
    expect(state.added[0]).toMatchObject({ folderId: state.folders[0]!.id, title: 'Twinkle, Twinkle, Little Star', tags: ['Carols', 'Grade 1'], fileName: 'twinkle.musicxml' });
  });

  it('deletes the account only on a second tap', async () => {
    const { client, state } = fakeClient();
    state.signedIn = true;
    state.status = { member: true, keeper: false, name: 'Gran', empty: false };
    const store = new MemoryStore();
    const screen = new SharedScreen(store, new Library(store), () => {}, client);
    await screen.open();
    await click('Delete my account');
    expect(client.deleteAccount).not.toHaveBeenCalled();
    await click('Tap again');
    expect(client.deleteAccount).toHaveBeenCalledOnce();
    expect(text()).toContain('Sign in');
  });
});
