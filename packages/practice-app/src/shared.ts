// The shared library screen: sign in, join with an invite code, then browse folders and
// subfolders, search, and add pieces to your own. Keepers also make folders, add pieces and
// make invite codes. Everything it shows comes from @pianomg/library-client.
import {
  LibraryClient,
  LibraryError,
  childFolders,
  fileFormat,
  folderTrail,
  makeInviteCode,
  normaliseTags,
  type Folder,
  type Invite,
  type Member,
  type PieceSummary as SharedPiece,
  type Session,
  type SessionStore,
  type Status,
} from '@pianomg/library-client';
import { loadScore } from '@pianomg/score-model';
import type { Library, PieceRecord } from './library.js';
import { LIBRARY_KEY, LIBRARY_URL, PRIVACY_URL } from './library-config.js';
import type { Store } from './store.js';
import { $, esc } from './ui.js';

/** Keeps the sign-in with the app's other preferences, on this device only. */
class StoreSessions implements SessionStore {
  constructor(private readonly store: Store) {}
  async load() {
    return (await this.store.get<Session>('prefs', 'librarySession')) ?? null;
  }
  async save(session: Session | null) {
    if (session) await this.store.put('prefs', 'librarySession', session);
    else await this.store.delete('prefs', 'librarySession');
  }
}

type AccountMode = 'signIn' | 'signUp';

/** A file a keeper has chosen, waiting for its details before it goes into the library. */
interface Pending {
  fileName: string;
  data: string | Uint8Array;
  title: string;
  composer: string;
  bars: number;
}

export class SharedScreen {
  readonly client: LibraryClient;
  private status: Status | null = null;
  private folders: Folder[] = [];
  private folderId: string | null = null;
  private pieces: SharedPiece[] = [];
  private query = '';
  private results: SharedPiece[] | null = null;
  private mine = new Map<string, PieceRecord>();
  private accountMode: AccountMode = 'signIn';
  private pending: Pending | null = null;
  private invites: Invite[] | null = null;
  private members: Member[] | null = null;
  private newCode: string | null = null;
  private renaming: string | null = null;
  private busy = false;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    store: Store,
    private readonly library: Library,
    /** Opens a piece the learner just added, in the app's import check. */
    private readonly opened: (pieceId: string) => void,
    client?: LibraryClient,
  ) {
    this.client = client ?? new LibraryClient({ url: LIBRARY_URL, key: LIBRARY_KEY, sessions: new StoreSessions(store) });
    const root = $('shared');
    root.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.onSubmit(e.target as HTMLFormElement);
    });
    root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLElement>('[data-act]');
      if (button) void this.onAction(button);
    });
    root.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.id !== 'sharedSearch') return;
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => void this.search(input.value), 300);
    });
    root.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.id === 'sharedFile' && input.files?.[0]) {
        const file = input.files[0];
        input.value = '';
        void this.chooseFile(file);
      }
    });
  }

  /** Show the screen, starting where the learner is: signed out, waiting to join, or browsing. */
  async open(folderId: string | null = this.folderId): Promise<void> {
    this.folderId = folderId;
    if (!this.client.configured) return this.paint();
    if (!(await this.client.signedInAs())) {
      this.status = null;
      return this.paint();
    }
    await this.attempt(async () => {
      this.status = await this.client.status();
      if (this.status.member) await this.refresh();
    });
  }

  // ---- loading ---------------------------------------------------------------------------

  private async refresh() {
    const [folders, pieces, mine] = await Promise.all([this.client.folders(), this.client.pieces(this.folderId), this.library.list()]);
    this.folders = folders;
    if (this.folderId && !folders.some((f) => f.id === this.folderId)) {
      this.folderId = null;
      this.pieces = await this.client.pieces(null);
    } else this.pieces = pieces;
    this.mine = new Map(mine.filter((p) => p.piece.sharedId).map((p) => [p.piece.sharedId!, p.piece]));
    if (this.query) this.results = await this.client.search(this.query);
  }

  private async search(words: string) {
    this.query = words.trim();
    if (!this.query) {
      this.results = null;
      return this.paint();
    }
    await this.attempt(async () => {
      this.results = await this.client.search(this.query);
    });
  }

  /** Run something that talks to the library, showing its error if it fails, then redraw. */
  private async attempt(work: () => Promise<void>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.error('');
    document.body.dataset.sharedBusy = 'yes';
    try {
      await work();
      return true;
    } catch (error) {
      if (error instanceof LibraryError && error.code === 'signed_out') this.status = null;
      this.paint();
      this.error(error instanceof LibraryError ? error.message : `Something went wrong: ${(error as Error)?.message ?? error}`);
      return false;
    } finally {
      this.busy = false;
      delete document.body.dataset.sharedBusy;
      if (!$('sharedError').textContent) this.paint();
    }
  }

  private error(text: string) {
    const el = $('sharedError');
    el.textContent = text;
    el.hidden = !text;
  }

  // ---- actions ---------------------------------------------------------------------------

  private async onSubmit(form: HTMLFormElement) {
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? '');
    switch (form.dataset.form) {
      case 'account':
        await this.attempt(async () => {
          if (this.accountMode === 'signUp') await this.client.signUp(value('email'), value('password'));
          else await this.client.signIn(value('email'), value('password'));
          this.status = await this.client.status();
          if (this.status.member) await this.refresh();
        });
        return;
      case 'join':
        await this.attempt(async () => {
          this.status = await this.client.join(value('code'), value('name'));
          await this.refresh();
        });
        return;
      case 'folder':
        await this.attempt(async () => {
          await this.client.makeFolder(value('name'), this.folderId);
          await this.refresh();
        });
        return;
      case 'rename':
        await this.attempt(async () => {
          await this.client.renameFolder(this.renaming!, value('name'));
          this.renaming = null;
          await this.refresh();
        });
        return;
      case 'piece': {
        const pending = this.pending!;
        await this.attempt(async () => {
          await this.client.addPiece({
            folderId: this.folderId,
            title: value('title'),
            composer: value('composer'),
            tags: normaliseTags(value('tags')),
            fileName: pending.fileName,
            data: pending.data,
            bars: pending.bars,
          });
          this.pending = null;
          await this.refresh();
        });
        return;
      }
      case 'invite': {
        const code = makeInviteCode();
        await this.attempt(async () => {
          await this.client.makeInvite(code, value('note'), Number(value('uses')) || 1);
          this.newCode = code;
          this.invites = await this.client.invites();
        });
        return;
      }
    }
  }

  private async onAction(el: HTMLElement) {
    const { act, id = '' } = el.dataset;
    switch (act) {
      case 'mode':
        this.accountMode = id as AccountMode;
        this.error('');
        return this.paint();
      case 'folder':
        this.query = '';
        this.results = null;
        this.pending = null;
        this.renaming = null;
        await this.attempt(async () => {
          this.folderId = id || null;
          this.pieces = await this.client.pieces(this.folderId);
        });
        window.scrollTo({ top: 0 });
        return;
      case 'get':
        return this.addToMine(id);
      case 'open':
        return this.opened(id);
      case 'rename':
        this.renaming = id;
        return this.paint();
      case 'cancel':
        this.renaming = null;
        this.pending = null;
        return this.paint();
      case 'deleteFolder':
      case 'deletePiece':
      case 'deleteInvite':
      case 'removeMember':
      case 'deleteAccount':
        if (!sure(el)) return;
        await this.attempt(async () => {
          if (act === 'deleteFolder') await this.client.deleteFolder(id);
          if (act === 'deletePiece') await this.client.deletePiece(id);
          if (act === 'deleteInvite') this.invites = (await this.client.deleteInvite(id), await this.client.invites());
          if (act === 'removeMember') this.members = (await this.client.removeMember(id), await this.client.members());
          if (act === 'deleteAccount') {
            await this.client.deleteAccount();
            this.status = null;
            return;
          }
          await this.refresh();
        });
        return;
      case 'signOut':
        await this.client.signOut();
        this.status = null;
        this.invites = this.members = null;
        return this.paint();
      case 'keeperTools':
        await this.attempt(async () => {
          [this.invites, this.members] = await Promise.all([this.client.invites(), this.client.members()]);
        });
        return;
      case 'copy':
        await navigator.clipboard?.writeText(id).catch(() => {});
        el.textContent = 'Copied';
        return;
    }
  }

  private async addToMine(id: string) {
    const piece = [...(this.results ?? []), ...this.pieces].find((p) => p.id === id);
    if (!piece) return;
    let added: PieceRecord | undefined;
    const ok = await this.attempt(async () => {
      const file = await this.client.download(piece);
      added = (await this.library.add(file.fileName, file.data, { sharedId: piece.id, title: piece.title, composer: piece.composer })).piece;
    });
    if (ok && added) this.opened(added.id);
  }

  private async chooseFile(file: File) {
    this.error('');
    if (!fileFormat(file.name)) return this.error('The library takes MusicXML (.musicxml, .xml, .mxl) and MIDI (.mid) files.');
    try {
      const data = /\.(musicxml|xml)$/i.test(file.name) ? await file.text() : new Uint8Array(await file.arrayBuffer());
      const score = loadScore(data);
      this.pending = {
        fileName: file.name,
        data,
        title: score.title?.trim() || file.name.replace(/\.[^.]+$/, ''),
        composer: score.composer?.trim() ?? '',
        bars: score.measures.length,
      };
      this.paint();
      document.querySelector<HTMLInputElement>('#shared [name=title]')?.focus();
    } catch (error) {
      this.error(`That file could not be opened: ${(error as Error)?.message ?? error}`);
    }
  }

  // ---- drawing ---------------------------------------------------------------------------

  private paint() {
    const root = $('sharedBody');
    if (!this.client.configured) {
      root.innerHTML = `<div class="card"><h3>Not switched on yet</h3><p class="muted">This copy of PianOMG isn’t connected to a shared library. Your own pieces work as usual.</p></div>`;
      return;
    }
    if (!this.status) return void (root.innerHTML = this.accountForm());
    if (!this.status.member) return void (root.innerHTML = this.joinForm(this.status));
    // Typing in the search box redraws the list, so keep the box focused with the cursor where it was.
    const search = document.activeElement?.id === 'sharedSearch' ? (document.activeElement as HTMLInputElement) : null;
    const caret = search?.selectionStart ?? null;
    root.innerHTML = this.browser(this.status);
    if (search) {
      const box = $<HTMLInputElement>('sharedSearch');
      box.value = search.value;
      box.focus();
      if (caret !== null) box.setSelectionRange(caret, caret);
    }
  }

  private accountForm() {
    const up = this.accountMode === 'signUp';
    return `<div class="card narrow">
      <div class="tabs" role="tablist">
        <button type="button" role="tab" data-act="mode" data-id="signIn" aria-selected="${!up}">Sign in</button>
        <button type="button" role="tab" data-act="mode" data-id="signUp" aria-selected="${up}">Make an account</button>
      </div>
      <p class="muted">${up ? 'The shared library is private. Make an account, then join with the invite code you were given.' : 'Sign in to the private shared library.'}</p>
      <form data-form="account" class="form">
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="${up ? 8 : 1}" required></label>
        ${up ? '<p class="muted small">At least 8 characters. Your email is used only to sign in. <a href="' + esc(PRIVACY_URL) + '" target="_blank" rel="noopener">Privacy policy</a></p>' : ''}
        <button class="primary" type="submit">${up ? 'Make my account' : 'Sign in'}</button>
      </form>
    </div>`;
  }

  private joinForm(status: Status) {
    return `<div class="card narrow">
      <h3>${status.empty ? 'Start the library' : 'Join the library'}</h3>
      <p class="muted">${status.empty ? 'Nobody has joined yet, so you’ll be the library’s keeper: you make the folders, add the pieces and give out invite codes.' : 'Type the invite code you were given. Codes look like maple-oboe-river-42.'}</p>
      <form data-form="join" class="form">
        ${status.empty ? '' : '<label>Invite code<input name="code" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>'}
        <label>Your name, as others in the library will see it<input name="name" maxlength="60" autocomplete="given-name" required></label>
        <button class="primary" type="submit">${status.empty ? 'Start it' : 'Join'}</button>
      </form>
      ${this.accountLine(status)}
    </div>`;
  }

  private browser(status: Status) {
    const keeper = status.keeper;
    const searching = this.results !== null;
    const trail = folderTrail(this.folders, this.folderId);
    const here = trail.at(-1);
    const subfolders = childFolders(this.folders, this.folderId);
    const crumbs = [`<button type="button" class="crumb" data-act="folder" data-id="">Library</button>`, ...trail.map((f, i) => (i === trail.length - 1 ? `<b>${esc(f.name)}</b>` : `<button type="button" class="crumb" data-act="folder" data-id="${esc(f.id)}">${esc(f.name)}</button>`))].join('<span aria-hidden="true">›</span>');
    const folderItem = (f: Folder) =>
      this.renaming === f.id
        ? `<li class="folder"><form data-form="rename" class="inline"><input name="name" value="${esc(f.name)}" maxlength="80" required aria-label="Folder name"><button class="primary" type="submit">Save</button><button type="button" data-act="cancel">Cancel</button></form></li>`
        : `<li class="folder"><button type="button" class="folderOpen" data-act="folder" data-id="${esc(f.id)}"><span class="icon" aria-hidden="true">${FOLDER_ICON}</span><strong>${esc(f.name)}</strong><span class="muted">${countInside(this.folders, f.id)}</span></button>${keeper ? `<div class="pieceActions"><button type="button" data-act="rename" data-id="${esc(f.id)}">Rename</button><button type="button" data-act="deleteFolder" data-id="${esc(f.id)}" data-label="Delete">Delete</button></div>` : ''}</li>`;
    const pieceItem = (p: SharedPiece, showWhere: boolean) => {
      const have = this.mine.get(p.id);
      const where = showWhere ? folderTrail(this.folders, p.folderId).map((f) => f.name).join(' › ') || 'Library' : '';
      const facts = [p.composer, p.bars ? `${p.bars} bars` : '', where].filter(Boolean);
      return `<li class="piece shared">
        <div><strong>${esc(p.title)}</strong><span class="muted">${esc(facts.join(' · '))}</span>${p.tags.length ? `<span class="tags">${p.tags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}</div>
        <div class="pieceActions">
          ${have ? `<button type="button" data-act="open" data-id="${esc(have.id)}">In your pieces: open</button>` : `<button type="button" class="primary" data-act="get" data-id="${esc(p.id)}">Add to my pieces</button>`}
          ${keeper ? `<button type="button" data-act="deletePiece" data-id="${esc(p.id)}" data-label="Delete">Delete</button>` : ''}
        </div>
      </li>`;
    };

    const body = searching
      ? `<p class="muted">${this.results!.length ? `${this.results!.length} piece${this.results!.length === 1 ? '' : 's'} found` : 'Nothing found. Try fewer words.'}</p>
         <ul class="sharedList">${this.results!.map((p) => pieceItem(p, true)).join('')}</ul>`
      : `<nav class="crumbs" aria-label="Folders">${crumbs}</nav>
         ${subfolders.length ? `<ul class="sharedList folders">${subfolders.map(folderItem).join('')}</ul>` : ''}
         ${this.pieces.length ? `<ul class="sharedList">${this.pieces.map((p) => pieceItem(p, false)).join('')}</ul>` : ''}
         ${!subfolders.length && !this.pieces.length ? `<p class="muted">${here ? 'This folder is empty.' : keeper ? 'The library is empty. Make a folder or add a piece to start it.' : 'The library is empty for now.'}</p>` : ''}
         ${keeper ? this.keeperHere(here) : ''}`;

    return `<div class="searchRow"><input id="sharedSearch" type="search" placeholder="Search titles, composers, tags and folders" value="${esc(this.query)}" aria-label="Search the shared library" autocomplete="off"></div>
      ${body}
      ${keeper ? this.keeperTools() : ''}
      ${this.accountLine(status)}`;
  }

  private keeperHere(here: Folder | undefined) {
    if (this.pending) {
      const p = this.pending;
      return `<div class="card keeper"><h3>Add “${esc(p.fileName)}” ${here ? `to ${esc(here.name)}` : 'here'}</h3>
        <form data-form="piece" class="form">
          <label>Title<input name="title" value="${esc(p.title)}" maxlength="200" required></label>
          <label>Composer<input name="composer" value="${esc(p.composer)}" maxlength="200"></label>
          <label>Tags, with commas between<input name="tags" placeholder="ABRSM Grade 1, Christmas" maxlength="300"></label>
          <p class="muted small">Only add music that’s free to share, or that everyone you invite owns. Pieces are seen by every member.</p>
          <div class="row"><button class="primary" type="submit">Add to the library</button><button type="button" data-act="cancel">Cancel</button></div>
        </form></div>`;
    }
    return `<div class="card keeper"><h3>Keeper</h3>
      <form data-form="folder" class="inline"><input name="name" placeholder="New folder name" maxlength="80" required aria-label="New folder name"><button type="submit">Make folder ${here ? 'inside this one' : ''}</button></form>
      <div class="row"><label class="button fileButton">Add a piece here<input id="sharedFile" type="file" accept=".musicxml,.xml,.mxl,.mid,.midi"></label></div>
    </div>`;
  }

  private keeperTools() {
    if (!this.invites || !this.members) {
      return `<div class="row"><button type="button" data-act="keeperTools">Invite codes and members</button></div>`;
    }
    const invites = this.invites
      .map((i) => `<li><code>${esc(i.code)}</code><span class="muted">${esc(i.note || 'No note')} · ${i.usesLeft ? `${i.usesLeft} use${i.usesLeft === 1 ? '' : 's'} left` : 'used up'}</span><button type="button" data-act="copy" data-id="${esc(i.code)}">Copy</button><button type="button" data-act="deleteInvite" data-id="${esc(i.code)}" data-label="Delete">Delete</button></li>`)
      .join('');
    const members = this.members
      .map((m) => `<li><b>${esc(m.name)}</b><span class="muted">${m.keeper ? 'keeper' : 'member'} · joined ${new Date(m.joinedAt).toLocaleDateString()}</span>${m.keeper ? '' : `<button type="button" data-act="removeMember" data-id="${esc(m.userId)}" data-label="Remove">Remove</button>`}</li>`)
      .join('');
    return `<div class="card keeper"><h3>Invite codes</h3>
        <p class="muted">Give a code to each person or family you want in the library. It works for the number of people you choose, then stops.</p>
        <form data-form="invite" class="inline"><input name="note" placeholder="Who it’s for, like Gran" maxlength="200" aria-label="Who the code is for"><select name="uses" aria-label="How many people can use it"><option value="1">1 person</option><option value="5">5 people</option><option value="30">30 people</option></select><button class="primary" type="submit">Make a code</button></form>
        ${this.newCode ? `<p class="newCode">New code: <code>${esc(this.newCode)}</code> <button type="button" data-act="copy" data-id="${esc(this.newCode)}">Copy</button></p>` : ''}
        ${invites ? `<ul class="codes">${invites}</ul>` : '<p class="muted">No codes yet.</p>'}
        <h3>Members</h3><ul class="codes">${members}</ul>
      </div>`;
  }

  private accountLine(status: Status) {
    return `<p class="foot accountLine">${status.name ? `Signed in as ${esc(status.name)}${status.keeper ? ' (keeper)' : ''}. ` : ''}
      <button type="button" class="linkish" data-act="signOut">Sign out</button> ·
      <button type="button" class="linkish" data-act="deleteAccount" data-label="Delete my account">Delete my account</button> ·
      <a href="${esc(PRIVACY_URL)}" target="_blank" rel="noopener">Privacy policy</a></p>`;
  }
}

/** A button that has to be tapped twice, like the app's other deletes. */
function sure(el: HTMLElement): boolean {
  if (el.dataset.sure === 'yes') return true;
  el.dataset.sure = 'yes';
  el.textContent = 'Tap again to confirm';
  setTimeout(() => {
    el.dataset.sure = '';
    el.textContent = el.dataset.label ?? 'Delete';
  }, 4000);
  return false;
}

function countInside(folders: readonly Folder[], id: string): string {
  const n = folders.filter((f) => f.parentId === id).length;
  return n ? `${n} folder${n === 1 ? '' : 's'}` : '';
}

const FOLDER_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>';
