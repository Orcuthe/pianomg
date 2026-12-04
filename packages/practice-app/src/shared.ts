// The shared library screen: sign in, join with an invite code, then browse folders and
// subfolders, open locked books with their password, search, add pieces to your own, suggest
// free-to-share pieces and report pieces. Keepers also make folders, add pieces, lock books with
// a password, check suggestions and reports, and make invite codes. Members rate pieces, like
// them, thank whoever shared them, and sort by most liked, best rated or newest. Everything it shows comes
// from @pianomg/library-client.
import {
  LibraryClient,
  LibraryError,
  childFolders,
  folderTrail,
  makeInviteCode,
  normaliseTags,
  type Folder,
  type Invite,
  type Member,
  type PieceSummary as SharedPiece,
  type Session,
  type SessionStore,
  type Scores,
  type Status,
  type ThankYou,
  type ToCheck,
} from '@pianomg/library-client';
import { loadScore } from '@pianomg/score-model';
import { readPieceFile, type Library, type PieceRecord } from './library.js';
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
type SortBy = 'title' | 'liked' | 'rated' | 'new';

/** A file someone has chosen, waiting for its details before it goes into the library. */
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
  /** Locked folders this person has opened, and (keepers) each locked folder's password. */
  private unlocked = new Set<string>();
  private passwords = new Map<string, string>();
  /** The folder whose password a keeper is setting, and the piece being reported. */
  private settingPassword: string | null = null;
  private reporting: string | null = null;
  private checking: ToCheck[] | null = null;
  private notice = '';
  private scores = new Map<string, Scores>();
  private sortBy: SortBy = 'title';
  private thanking: string | null = null;
  private thanksIn: ThankYou[] = [];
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
      if (input.id === 'sharedSort') {
        this.sortBy = input.value as SortBy;
        return this.paint();
      }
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
    const keeper = this.status?.keeper ?? false;
    const [folders, pieces, mine, unlocked, passwords] = await Promise.all([
      this.client.folders(),
      this.client.pieces(this.folderId),
      this.library.list(),
      keeper ? Promise.resolve(new Set<string>()) : this.client.unlocked(),
      keeper ? this.client.passwords() : Promise.resolve(new Map<string, string>()),
    ]);
    this.folders = folders;
    this.unlocked = unlocked;
    this.passwords = passwords;
    if (this.folderId && !folders.some((f) => f.id === this.folderId)) {
      this.folderId = null;
      this.pieces = await this.client.pieces(null);
    } else this.pieces = pieces;
    this.mine = new Map(mine.filter((p) => p.piece.sharedId).map((p) => [p.piece.sharedId!, p.piece]));
    if (this.query) this.results = await this.client.search(this.query);
    [this.thanksIn] = await Promise.all([this.client.thanksReceived(), this.loadScores()]);
    if (keeper) {
      this.status = await this.client.status();
      if (this.checking) this.checking = await this.client.toCheck();
    }
  }

  /** Ratings, likes and thanks for the pieces on screen. */
  private async loadScores() {
    const ids = [...this.pieces, ...(this.results ?? [])].filter((p) => p.status === 'shared' && !p.hidden).map((p) => p.id);
    this.scores = await this.client.scores(ids);
  }

  private async search(words: string) {
    this.query = words.trim();
    if (!this.query) {
      this.results = null;
      return this.paint();
    }
    await this.attempt(async () => {
      this.results = await this.client.search(this.query);
      await this.loadScores();
    });
  }

  /** Run something that talks to the library, showing its error if it fails, then redraw. */
  private async attempt(work: () => Promise<void>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.error('');
    this.notice = '';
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
      case 'unlock':
        await this.attempt(async () => {
          await this.client.unlock(this.folderId!, value('password'));
          await this.refresh();
        });
        return;
      case 'password':
        await this.attempt(async () => {
          await this.client.setPassword(this.settingPassword!, value('password'));
          this.settingPassword = null;
          await this.refresh();
        });
        return;
      case 'thank':
        await this.attempt(async () => {
          await this.client.thank(this.thanking!, value('note'));
          this.thanking = null;
          await this.loadScores();
          this.notice = 'Thank-you sent.';
        });
        return;
      case 'report':
        await this.attempt(async () => {
          await this.client.report(this.reporting!, value('reason'));
          this.reporting = null;
          await this.refresh();
          this.notice = 'Thanks. The piece is hidden until the keeper has looked at it.';
        });
        return;
      case 'piece': {
        const pending = this.pending!;
        const suggestion = !this.status?.keeper;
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
          if (suggestion) this.notice = 'Thanks. The keeper will check it, then everyone can see it. Until then only you can.';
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
        this.settingPassword = null;
        this.reporting = null;
        await this.attempt(async () => {
          this.folderId = id || null;
          this.pieces = await this.client.pieces(this.folderId);
          await this.loadScores();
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
        this.settingPassword = null;
        this.reporting = null;
        this.thanking = null;
        return this.paint();
      case 'setPassword':
        this.settingPassword = id;
        return this.paint();
      case 'removePassword':
        if (!sure(el)) return;
        await this.attempt(async () => {
          await this.client.setPassword(id, null);
          await this.refresh();
        });
        return;
      case 'report':
        this.reporting = id;
        return this.paint();
      case 'thank':
        this.thanking = id;
        return this.paint();
      case 'rate': {
        const [pieceId, stars] = id.split(':');
        const mine = this.scores.get(pieceId!)?.myStars;
        await this.attempt(async () => {
          // Tapping your own rating again takes it away.
          await this.client.rate(pieceId!, mine === Number(stars) ? 0 : Number(stars));
          await this.loadScores();
        });
        return;
      }
      case 'like':
        await this.attempt(async () => {
          await this.client.like(id, !this.scores.get(id)?.myLike);
          await this.loadScores();
        });
        return;
      case 'toCheck':
        await this.attempt(async () => {
          [this.checking, this.members] = await Promise.all([this.client.toCheck(), this.client.members()]);
        });
        return;
      case 'closeCheck':
        this.checking = null;
        return this.paint();
      case 'approve':
        await this.attempt(async () => {
          await this.client.approve(id);
          await this.refresh();
        });
        return;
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
    const piece = [...(this.results ?? []), ...this.pieces, ...(this.checking ?? []).map((c) => c.piece)].find((p) => p.id === id);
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
    // Any file can be chosen (Android greys out .musicxml and .mxl if we filter), so judge it by what's inside.
    try {
      const { fileName, data } = await readPieceFile(file);
      const score = loadScore(data);
      this.pending = {
        fileName,
        data,
        title: score.title?.trim() || fileName.replace(/\.[^.]+$/, ''),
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
    const inLocked = trail.some((f) => f.locked);
    // A member who hasn't typed this book's password sees only the lock.
    const shut = !keeper && here?.locked && !this.unlocked.has(here.id);
    const subfolders = childFolders(this.folders, this.folderId);
    const crumbs = [`<button type="button" class="crumb" data-act="folder" data-id="">Library</button>`, ...trail.map((f, i) => (i === trail.length - 1 ? `<b>${f.locked ? LOCK : ''}${esc(f.name)}</b>` : `<button type="button" class="crumb" data-act="folder" data-id="${esc(f.id)}">${esc(f.name)}</button>`))].join('<span aria-hidden="true">›</span>');

    const body = searching
      ? `<p class="muted">${this.results!.length ? `${this.results!.length} piece${this.results!.length === 1 ? '' : 's'} found` : 'Nothing found. Try fewer words.'}</p>
         ${this.sortRow(this.results!.length)}
         <ul class="sharedList">${this.sorted(this.results!).map((p) => this.pieceItem(p, true, keeper)).join('')}</ul>`
      : `<nav class="crumbs" aria-label="Folders">${crumbs}</nav>
         ${shut ? this.unlockForm(here!) : `
         ${subfolders.length ? `<ul class="sharedList folders">${subfolders.map((f) => this.folderItem(f, keeper)).join('')}</ul>` : ''}
         ${this.pieces.length ? `${this.sortRow(this.pieces.length)}<ul class="sharedList">${this.sorted(this.pieces).map((p) => this.pieceItem(p, false, keeper)).join('')}</ul>` : ''}
         ${!subfolders.length && !this.pieces.length ? `<p class="muted">${here ? 'This folder is empty.' : keeper ? 'The library is empty. Make a folder or add a piece to start it.' : 'The library is empty for now.'}</p>` : ''}
         ${keeper ? this.keeperHere(here) : inLocked ? '' : this.suggestHere(here)}`}`;

    return `${keeper && status.toCheck && !this.checking ? `<div class="card checkBanner"><b>${status.toCheck} piece${status.toCheck === 1 ? '' : 's'} to check</b><span class="muted">Suggested by members, or reported.</span><button type="button" class="primary" data-act="toCheck">Look at ${status.toCheck === 1 ? 'it' : 'them'}</button></div>` : ''}
      ${keeper && this.checking ? this.checkList() : ''}
      ${this.notice ? `<p class="notice" role="status">${esc(this.notice)}</p>` : ''}
      <div class="searchRow"><input id="sharedSearch" type="search" placeholder="Search titles, composers, tags and folders" value="${esc(this.query)}" aria-label="Search the shared library" autocomplete="off"></div>
      ${body}
      ${this.thanksCard()}
      ${keeper ? this.keeperTools() : ''}
      ${this.accountLine(status)}`;
  }

  private sorted(pieces: readonly SharedPiece[]): SharedPiece[] {
    const score = (p: SharedPiece) => this.scores.get(p.id);
    const byTitle = (a: SharedPiece, b: SharedPiece) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
    const list = [...pieces];
    if (this.sortBy === 'liked') return list.sort((a, b) => (score(b)?.likes ?? 0) - (score(a)?.likes ?? 0) || byTitle(a, b));
    if (this.sortBy === 'rated') return list.sort((a, b) => (score(b)?.rating ?? 0) - (score(a)?.rating ?? 0) || (score(b)?.ratings ?? 0) - (score(a)?.ratings ?? 0) || byTitle(a, b));
    if (this.sortBy === 'new') return list.sort((a, b) => b.addedAt.localeCompare(a.addedAt) || byTitle(a, b));
    return list.sort(byTitle);
  }

  private sortRow(count: number) {
    if (count < 2) return '';
    const option = (value: SortBy, label: string) => `<option value="${value}"${this.sortBy === value ? ' selected' : ''}>${label}</option>`;
    return `<div class="sortRow"><label for="sharedSort">Sort</label><select id="sharedSort">${option('title', 'A to Z')}${option('liked', 'Most liked')}${option('rated', 'Best rated')}${option('new', 'Newest')}</select></div>`;
  }

  private thanksCard() {
    if (!this.thanksIn.length) return '';
    const n = this.thanksIn.length;
    return `<details class="card thanksCard"><summary><b>You’ve been thanked ${n === 1 ? 'once' : `${n} times`}</b><span class="muted">for pieces you shared</span></summary>
      <ul class="codes">${this.thanksIn.map((t) => `<li><b>${esc(t.from)}</b><span>for ${esc(t.title)}${t.note ? `: “${esc(t.note)}”` : ''}</span></li>`).join('')}</ul></details>`;
  }

  private folderItem(f: Folder, keeper: boolean) {
    if (this.renaming === f.id) {
      return `<li class="folder"><form data-form="rename" class="inline"><input name="name" value="${esc(f.name)}" maxlength="80" required aria-label="Folder name"><button class="primary" type="submit">Save</button><button type="button" data-act="cancel">Cancel</button></form></li>`;
    }
    const open = !f.locked || keeper || this.unlocked.has(f.id);
    const label = f.locked ? (keeper ? 'Locked with a password' : open ? 'Unlocked' : 'Locked: needs its password') : countInside(this.folders, f.id);
    let tools = '';
    if (keeper && this.settingPassword === f.id) {
      tools = `<form data-form="password" class="inline pw"><input name="password" value="${esc(this.passwords.get(f.id) ?? '')}" minlength="4" maxlength="60" required autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Password for ${esc(f.name)}" placeholder="Password, at least 4 characters"><button class="primary" type="submit">Lock with this password</button><button type="button" data-act="cancel">Cancel</button></form>`;
    } else if (keeper) {
      const password = this.passwords.get(f.id);
      tools = `${f.locked ? `<p class="pwLine">Password: <code>${esc(password ?? '?')}</code></p>` : ''}
        <div class="pieceActions"><button type="button" data-act="rename" data-id="${esc(f.id)}">Rename</button>
        <button type="button" data-act="setPassword" data-id="${esc(f.id)}">${f.locked ? 'Change password' : 'Lock with a password'}</button>
        ${f.locked ? `<button type="button" data-act="copy" data-id="${esc(password ?? '')}">Copy password</button><button type="button" data-act="removePassword" data-id="${esc(f.id)}" data-label="Unlock for everyone">Unlock for everyone</button>` : ''}
        <button type="button" data-act="deleteFolder" data-id="${esc(f.id)}" data-label="Delete">Delete</button></div>`;
    }
    return `<li class="folder${f.locked ? ' locked' : ''}"><button type="button" class="folderOpen" data-act="folder" data-id="${esc(f.id)}"><span class="icon" aria-hidden="true">${f.locked ? (keeper || !open ? LOCK_ICON : UNLOCKED_ICON) : FOLDER_ICON}</span><strong>${esc(f.name)}</strong><span class="muted">${label}</span></button>${tools}</li>`;
  }

  private pieceItem(p: SharedPiece, showWhere: boolean, keeper: boolean) {
    const have = this.mine.get(p.id);
    const where = showWhere ? folderTrail(this.folders, p.folderId).map((f) => f.name).join(' › ') || 'Library' : '';
    const facts = [p.composer, p.bars ? `${p.bars} bars` : '', where].filter(Boolean);
    const badges = [p.status === 'waiting' ? `<em class="badge">${keeper ? 'Suggested' : 'Waiting for the keeper'}</em>` : '', p.hidden ? '<em class="badge bad">Reported</em>' : ''].join('');
    const mineToRemove = !keeper && p.status === 'waiting';
    if (this.thanking === p.id) {
      return `<li class="piece shared"><div><strong>Thank the person who shared “${esc(p.title)}”</strong><span class="muted">Only they will see your note.</span></div>
        <form data-form="thank" class="form"><label>A note, if you like<input name="note" maxlength="300" placeholder="My daughter loves this one!"></label>
        <div class="row"><button class="primary" type="submit">Send thanks</button><button type="button" data-act="cancel">Cancel</button></div></form></li>`;
    }
    if (this.reporting === p.id) {
      return `<li class="piece shared"><div><strong>Report “${esc(p.title)}”</strong><span class="muted">It will be hidden until the keeper has looked at it.</span></div>
        <form data-form="report" class="form"><label>What’s wrong?<input name="reason" maxlength="500" placeholder="Wrong notes in bar 3, or it shouldn’t be shared" required></label>
        <div class="row"><button class="primary" type="submit">Report it</button><button type="button" data-act="cancel">Cancel</button></div></form></li>`;
    }
    return `<li class="piece shared">
      <div><strong>${esc(p.title)}</strong>${badges}<span class="muted">${esc(facts.join(' · '))}</span>${p.tags.length ? `<span class="tags">${p.tags.map((t) => `<i>${esc(t)}</i>`).join('')}</span>` : ''}</div>
      ${this.social(p)}
      <div class="pieceActions">
        ${have ? `<button type="button" data-act="open" data-id="${esc(have.id)}">In your pieces: open</button>` : `<button type="button" class="primary" data-act="get" data-id="${esc(p.id)}">Add to my pieces</button>`}
        ${keeper || mineToRemove ? `<button type="button" data-act="deletePiece" data-id="${esc(p.id)}" data-label="Delete">Delete</button>` : `<button type="button" data-act="report" data-id="${esc(p.id)}">Report</button>`}
      </div>
    </li>`;
  }

  /** Stars to rate with, the like button, totals, and Say thanks, for a piece in the library. */
  private social(p: SharedPiece) {
    const score = this.scores.get(p.id);
    if (!score || p.status !== 'shared' || p.hidden) return '';
    const own = !!this.status?.me && p.addedBy === this.status.me;
    const stars = [1, 2, 3, 4, 5]
      .map((n) => `<button type="button" class="star${(score.myStars ?? 0) >= n ? ' on' : ''}" data-act="rate" data-id="${esc(p.id)}:${n}" aria-label="${n} star${n === 1 ? '' : 's'}" aria-pressed="${score.myStars === n}">★</button>`)
      .join('');
    const totals = [
      score.ratings ? `${score.rating!.toFixed(1)} from ${score.ratings} rating${score.ratings === 1 ? '' : 's'}` : 'Not rated yet',
      score.thanks ? `${score.thanks} thank-you${score.thanks === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(' · ');
    return `<div class="social">
      <span class="yours muted">Your stars</span><span class="stars rate" role="group" aria-label="Your rating">${stars}</span>
      <button type="button" class="like" data-act="like" data-id="${esc(p.id)}" aria-pressed="${score.myLike}">${score.myLike ? '♥' : '♡'} ${score.likes || ''}<span class="sr">${score.myLike ? 'Liked' : 'Like'}</span></button>
      ${own ? '' : score.myThanks ? '<span class="thanked">Thanked</span>' : `<button type="button" class="thank" data-act="thank" data-id="${esc(p.id)}">Say thanks</button>`}
      <span class="muted totals">${totals}</span>
    </div>`;
  }

  private unlockForm(folder: Folder) {
    return `<div class="card narrow lockCard"><h3>${LOCK}${esc(folder.name)} is locked</h3>
      <p class="muted">The pieces in here are for people who own the book. Type its password, which you can get from the library’s keeper.</p>
      <form data-form="unlock" class="inline"><input name="password" required autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Password" placeholder="Password"><button class="primary" type="submit">Open</button></form>
    </div>`;
  }

  private pendingForm(here: Folder | undefined, suggestion: boolean) {
    const p = this.pending!;
    return `<div class="card keeper"><h3>${suggestion ? 'Suggest' : 'Add'} “${esc(p.fileName)}” ${here ? `for ${esc(here.name)}` : 'for the library'}</h3>
      <form data-form="piece" class="form">
        <label>Title<input name="title" value="${esc(p.title)}" maxlength="200" required></label>
        <label>Composer<input name="composer" value="${esc(p.composer)}" maxlength="200"></label>
        <label>Tags, with commas between<input name="tags" placeholder="ABRSM Grade 1, Christmas" maxlength="300"></label>
        ${suggestion
          ? '<label class="check"><input type="checkbox" name="free" required>This piece is free to share: it’s out of copyright, or I wrote or arranged it myself.</label><p class="muted small">The keeper checks it before anyone else can see it.</p>'
          : '<p class="muted small">Only add music that’s free to share here. Put pieces from a book in that book’s locked folder.</p>'}
        <div class="row"><button class="primary" type="submit">${suggestion ? 'Suggest it' : 'Add to the library'}</button><button type="button" data-act="cancel">Cancel</button></div>
      </form></div>`;
  }

  private suggestHere(here: Folder | undefined) {
    if (this.pending) return this.pendingForm(here, true);
    return `<div class="card keeper"><h3>Share a piece</h3>
      <p class="muted">Got a free-to-share piece, such as an old folk tune or one you wrote? Suggest it ${here ? 'for this folder' : 'for the library'} and the keeper will add it.</p>
      <div class="row"><label class="button fileButton">Suggest a piece<input id="sharedFile" type="file"></label></div>
    </div>`;
  }

  private checkList() {
    const names = new Map((this.members ?? []).map((m) => [m.userId, m.name]));
    const items = this.checking!.map(({ piece: p, reports }) => {
      const where = folderTrail(this.folders, p.folderId).map((f) => f.name).join(' › ') || 'Library';
      const why = p.status === 'waiting'
        ? `Suggested by ${esc(names.get(p.addedBy ?? '') ?? 'a member')} for ${esc(where)}`
        : `Reported in ${esc(where)}${reports.length ? `: ${reports.map((r) => `“${esc(r.reason)}”`).join(', ')}` : ''}`;
      const have = this.mine.get(p.id);
      return `<li class="piece shared"><div><strong>${esc(p.title)}</strong><span class="muted">${why}</span></div>
        <div class="pieceActions">
          ${have ? `<button type="button" data-act="open" data-id="${esc(have.id)}">Try it</button>` : `<button type="button" data-act="get" data-id="${esc(p.id)}">Try it</button>`}
          <button type="button" class="primary" data-act="approve" data-id="${esc(p.id)}">${p.status === 'waiting' ? 'Put it in the library' : 'Keep it'}</button>
          <button type="button" data-act="deletePiece" data-id="${esc(p.id)}" data-label="Remove">Remove</button>
        </div></li>`;
    });
    return `<div class="card keeper"><div class="sheetTop"><h3>To check</h3><button type="button" data-act="closeCheck">Close</button></div>
      ${items.length ? `<ul class="sharedList">${items.join('')}</ul>` : '<p class="muted">All done.</p>'}</div>`;
  }

  private keeperHere(here: Folder | undefined) {
    if (this.pending) return this.pendingForm(here, false);
    return `<div class="card keeper"><h3>Keeper</h3>
      <form data-form="folder" class="inline"><input name="name" placeholder="New folder name" maxlength="80" required aria-label="New folder name"><button type="submit">Make folder ${here ? 'inside this one' : ''}</button></form>
      <div class="row"><label class="button fileButton">Add a piece here<input id="sharedFile" type="file"></label></div>
      <p class="muted small">To keep a book’s pieces for people who own it, make a folder for the book, then tap Lock with a password on it.</p>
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

const LOCK_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
const UNLOCKED_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5"/></svg>';
/** A small lock before a locked folder's name. */
const LOCK = `<span class="lockMark" aria-label="Locked">${LOCK_ICON}</span>`;
const FOLDER_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>';
