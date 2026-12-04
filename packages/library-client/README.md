# @pianomg/library-client

A private, invite-only shared music library for piano apps. People sign in, join with an invite code, then browse folders and subfolders of MusicXML and MIDI pieces, search them, and download them. Keepers make folders, add pieces, lock books with a password and give out invite codes. Members can suggest free-to-share pieces for a keeper to approve, report pieces, rate them (1 to 5 stars), like them and thank whoever shared them.

Part of [PianOMG](https://github.com/Orcuthe/pianomg#readme), where it powers the app's **Shared** screen. It runs on a free [Supabase](https://supabase.com) project, set up with one SQL script, and talks to it over plain `fetch`, with no other dependencies. MIT licensed.

## How it stays private

- Nothing can be read without an account **and** membership, and membership needs an invite code.
- The first person to join needs no code and becomes the **keeper**.
- Keepers make folders, add, rename and remove pieces, make invite codes (each for a set number of people) and remove members. Members browse, search and download.
- A keeper can **lock a folder with a password**, for a book that only its owners should get. Every member sees the folder's name; only members who type its password (and keepers) see what's inside, subfolders and search results included. Members who typed it keep access if the password changes.
- Members can **suggest pieces** for folders that aren't locked. A suggestion is seen only by its member and the keepers until a keeper approves it.
- Any member can **report** a piece. It's hidden from members at once until a keeper keeps or removes it.
- **Ratings, likes and thank-yous**: everyone sees each piece's totals; nobody sees who rated or liked what. Only the person who shared a piece sees who thanked them, with their note. Pieces in a book you haven't opened can't be rated.
- Each account gets 10 wrong invite codes or book passwords an hour, so neither can be guessed.
- All of this is enforced by the database's row level security in [`server/setup.sql`](server/setup.sql), not by the app. That's why the project's URL and publishable key can sit in open-source code.
- Anyone can delete their own account. If the last keeper leaves, the longest-standing member takes over.

## Set up a library (about 10 minutes, free)

1. Make a free account at [supabase.com](https://supabase.com) and a new project.
2. In **SQL Editor**, paste all of [`server/setup.sql`](server/setup.sql) and press **Run**. Running it again later is safe: it keeps the library and updates the rules. Run it again after updating this package, before people get the new app.
3. In **Authentication > Sign In / Providers > Email**, switch off **Confirm email**, unless your app can handle the confirmation link.
4. From **Project Settings > API Keys**, copy the **Project URL** and the **publishable key** into your app. Never put the secret key in an app.
5. Open the app, make an account and join. You're the keeper. Make folders, add pieces and invite people.

On the free plan, a project with no use at all for a week is paused. Supabase emails first, and one click in the dashboard wakes it, with everything kept.

## Use

```ts
import { LibraryClient, childFolders, folderTrail, makeInviteCode } from '@pianomg/library-client';

const library = new LibraryClient({ url: 'https://abcd.supabase.co', key: 'sb_publishable_…', sessions: mySessionStore });

await library.signIn(email, password);          // or signUp
const status = await library.status();          // { member, keeper, name, empty }
if (!status.member) await library.join('maple-oboe-river-42', 'Gran');

const folders = await library.folders();        // every folder, as { id, parentId, name }
childFolders(folders, null);                    // the top level, sorted "Book 2" before "Book 10"
folderTrail(folders, someFolderId);             // the path down to a folder, for breadcrumbs
const pieces = await library.pieces(someFolderId);
const found = await library.search('grade 1 minuet'); // every word must match a title, composer, tag or folder
const file = await library.download(found[0]);  // { fileName, data }: MusicXML as text, .mxl and MIDI as bytes

await library.unlock(bookFolderId, 'Treble42');   // open a locked book for good
await library.report(pieceId, 'Wrong notes in bar 3');
await library.addPiece({ folderId, title, fileName, data }); // from a member: a suggestion for a keeper

await library.rate(pieceId, 4);                    // 0 takes the rating away
await library.like(pieceId);                       // like(pieceId, false) to unlike
await library.thank(pieceId, 'My son loves this!');
const scores = await library.scores(pieceIds);     // Map of { rating, ratings, likes, thanks, myStars, myLike, myThanks }
const thanks = await library.thanksReceived();     // for pieces this person shared

// Keepers only (the server refuses anyone else):
await library.setPassword(bookFolderId, 'Treble42'); // null opens it to everyone again
const toCheck = await library.toCheck();          // suggestions and reported pieces, with the reports
await library.approve(toCheck[0].piece.id);
const folder = await library.makeFolder('Christmas', null);
await library.addPiece({ folderId: folder.id, title: 'Silent Night', tags: ['Carols'], fileName, data });
await library.makeInvite(makeInviteCode(), 'Gran', 1);
```

Errors are `LibraryError`s with a `code` (such as `bad_login`, `bad_code`, `not_allowed`, `network`, `signed_out`) and a message written for learners and parents, ready to show.

`sessions` is where the sign-in is kept between visits: anything with `load()` and `save(session | null)`. Without it the client keeps the session in memory only.

## What the server keeps

The member's email address and password (as a hash, by Supabase Auth), the name they joined with, which locked books they've opened, their ratings, likes, thank-yous and reports, and the pieces, folders, book passwords and invite codes. Pieces are kept in the database itself (MusicXML as text, .mxl and MIDI as base64), up to 2.5 MB each, which the free plan's 500 MB holds thousands of.

## Testing the rules

`server/test/run.sh` runs `setup.sql` on a plain PostgreSQL 16, with a stand-in for Supabase's auth, and checks every rule above (70 checks): strangers see nothing, wrong and used-up codes are refused, locked books stay shut until their password is typed, suggestions stay private until approved, reported pieces hide at once, ratings are private and add up, guessing is limited, leaving deletes the account. CI runs it on every pull request.

```sh
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres packages/library-client/server/test/run.sh
```
