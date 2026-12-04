-- PianOMG shared library: the database (step 6.1: members, invite codes, folders, pieces, search;
-- step 6.2: password-locked book areas, pieces suggested by members, and reports).
--
-- To set up: open your Supabase project, go to SQL Editor, paste ALL of this file, and press Run.
-- It is safe to run again: it keeps everything already in the library and only updates the rules.
--
-- How it works, in short:
--   * Nobody sees anything without an account AND membership. Membership needs an invite code.
--   * The very first person to join needs no code and becomes the library's keeper.
--   * Keepers make folders, add and remove pieces, and make invite codes. Members browse and search.
--   * A keeper can lock a folder (a book) with its own password. Its name shows to every member,
--     but what's inside shows only to members who have typed that password, and to keepers.
--   * Members can suggest pieces for folders that aren't locked. A suggestion is seen only by
--     them and the keepers until a keeper approves it.
--   * Any member can report a piece. It's hidden at once until a keeper looks at it.
--   * Row level security (the policies below) enforces all of this on the server, so the app's
--     public code and public key don't open anything up.

-- ---- tables ------------------------------------------------------------------------------

create table if not exists public.library_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  keeper boolean not null default false,
  joined_at timestamptz not null default now()
);

create table if not exists public.library_invites (
  code text primary key check (char_length(code) between 6 and 40),
  note text not null default '' check (char_length(note) <= 200),
  uses_left int not null default 10 check (uses_left >= 0),
  made_by uuid references auth.users (id) on delete set null,
  made_at timestamptz not null default now()
);

create table if not exists public.library_folders (
  id uuid primary key default gen_random_uuid(),
  -- null: a folder at the top of the library.
  parent_id uuid references public.library_folders (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  made_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create index if not exists library_folders_parent on public.library_folders (parent_id);

create table if not exists public.library_pieces (
  id uuid primary key default gen_random_uuid(),
  -- null: a piece at the top of the library.
  folder_id uuid references public.library_folders (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  composer text not null default '' check (char_length(composer) <= 200),
  tags text[] not null default '{}',
  file_name text not null check (char_length(file_name) between 1 and 200),
  format text not null check (format in ('musicxml', 'mxl', 'midi')),
  bars int not null default 0,
  size int not null default 0,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now()
);
-- Wrong invite codes, so that nobody can sit and guess them.
create table if not exists public.library_join_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists library_join_attempts_user on public.library_join_attempts (user_id, at);

create index if not exists library_pieces_folder on public.library_pieces (folder_id);

-- The files themselves, apart from the list so that browsing stays quick.
-- MusicXML is kept as text; .mxl and MIDI files as base64 text.
create table if not exists public.library_files (
  piece_id uuid primary key references public.library_pieces (id) on delete cascade,
  data text not null check (octet_length(data) <= 4000000)
);

-- ---- who is who ----------------------------------------------------------------------------

create or replace function public.library_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.library_members where user_id = auth.uid());
$$;

create or replace function public.library_is_keeper() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.library_members where user_id = auth.uid() and keeper);
$$;

-- ---- step 6.2: book areas, suggestions and reports ------------------------------------------

alter table public.library_folders add column if not exists locked boolean not null default false;

-- Each locked folder's password. Only keepers can read these, to give them out.
create table if not exists public.library_book_codes (
  folder_id uuid primary key references public.library_folders (id) on delete cascade,
  code text not null check (char_length(code) between 4 and 60)
);

-- Who has opened which locked folder with its password.
create table if not exists public.library_unlocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  folder_id uuid not null references public.library_folders (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (user_id, folder_id)
);

-- 'waiting': suggested by a member, seen only by them and keepers. 'shared': in the library.
alter table public.library_pieces add column if not exists status text not null default 'shared'
  check (status in ('waiting', 'shared'));
-- Reported and hidden until a keeper looks at it.
alter table public.library_pieces add column if not exists hidden boolean not null default false;
alter table public.library_pieces alter column added_by set default auth.uid();
-- Keepers' pieces go straight in; anyone else's wait to be checked.
alter table public.library_pieces alter column status set default
  (case when public.library_is_keeper() then 'shared' else 'waiting' end);

create table if not exists public.library_reports (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null references public.library_pieces (id) on delete cascade,
  reported_by uuid references auth.users (id) on delete set null,
  reason text not null default '' check (char_length(reason) <= 500),
  at timestamptz not null default now()
);

-- The folder and every folder above it, with whether each is locked.
create or replace function public.library_folder_and_above(folder uuid)
returns table (id uuid, locked boolean)
language sql stable security definer set search_path = '' as $$
  with recursive up (id, parent_id, locked) as (
    select f.id, f.parent_id, f.locked from public.library_folders f where f.id = folder
    union all
    select f.id, f.parent_id, f.locked from public.library_folders f join up on f.id = up.parent_id
  ) cycle id set looped using trail
  select up.id, up.locked from up where not looped;
$$;

-- Can I see what's inside this folder (null: the top of the library)?
create or replace function public.library_can_open(folder uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.library_is_member() and (
    folder is null or public.library_is_keeper() or not exists (
      select 1 from public.library_folder_and_above(folder) a
      where a.locked and not exists (
        select 1 from public.library_unlocks u where u.folder_id = a.id and u.user_id = auth.uid()
      )
    )
  );
$$;

-- Is this folder, or one above it, locked? Members can only suggest pieces outside locked folders.
create or replace function public.library_in_locked(folder uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select folder is not null and exists (select 1 from public.library_folder_and_above(folder) a where a.locked);
$$;

-- ---- access rules --------------------------------------------------------------------------

alter table public.library_members enable row level security;
alter table public.library_invites enable row level security;
alter table public.library_folders enable row level security;
alter table public.library_pieces enable row level security;
alter table public.library_files enable row level security;
alter table public.library_join_attempts enable row level security; -- no policies: only library_join uses it

drop policy if exists "see yourself, keepers see everyone" on public.library_members;
create policy "see yourself, keepers see everyone" on public.library_members
  for select to authenticated using (user_id = auth.uid() or public.library_is_keeper());
drop policy if exists "keepers can remove members" on public.library_members;
create policy "keepers can remove members" on public.library_members
  for delete to authenticated using (public.library_is_keeper() and user_id <> auth.uid());

drop policy if exists "keepers manage invites" on public.library_invites;
create policy "keepers manage invites" on public.library_invites
  for all to authenticated using (public.library_is_keeper()) with check (public.library_is_keeper());

alter table public.library_book_codes enable row level security;
alter table public.library_unlocks enable row level security;
alter table public.library_reports enable row level security;

-- Older versions of this script used one set of policies for all three tables.
do $$
declare t text;
begin
  foreach t in array array['library_folders', 'library_pieces', 'library_files'] loop
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('drop policy if exists "keepers add" on public.%I', t);
    execute format('drop policy if exists "keepers change" on public.%I', t);
    execute format('drop policy if exists "keepers remove" on public.%I', t);
  end loop;
end $$;

-- Folders: members see a folder if they can open the one it's in. So a locked book's name shows,
-- but not its subfolders. Only keepers make, change and delete folders.
drop policy if exists "folders: see" on public.library_folders;
create policy "folders: see" on public.library_folders
  for select to authenticated using (public.library_can_open(parent_id));
drop policy if exists "folders: keepers add" on public.library_folders;
create policy "folders: keepers add" on public.library_folders
  for insert to authenticated with check (public.library_is_keeper());
drop policy if exists "folders: keepers change" on public.library_folders;
create policy "folders: keepers change" on public.library_folders
  for update to authenticated using (public.library_is_keeper()) with check (public.library_is_keeper());
drop policy if exists "folders: keepers remove" on public.library_folders;
create policy "folders: keepers remove" on public.library_folders
  for delete to authenticated using (public.library_is_keeper());

-- Pieces: seen where the folder can be opened, if shared and not hidden. Your own suggestions,
-- and everything for keepers, are seen too.
drop policy if exists "pieces: see" on public.library_pieces;
create policy "pieces: see" on public.library_pieces
  for select to authenticated using (
    public.library_can_open(folder_id)
    and (public.library_is_keeper() or (status = 'shared' and not hidden) or added_by = auth.uid())
  );
drop policy if exists "pieces: add" on public.library_pieces;
create policy "pieces: add" on public.library_pieces
  for insert to authenticated with check (
    public.library_is_keeper()
    or (public.library_is_member() and status = 'waiting' and not hidden
        and added_by = auth.uid() and not public.library_in_locked(folder_id))
  );
drop policy if exists "pieces: keepers change" on public.library_pieces;
create policy "pieces: keepers change" on public.library_pieces
  for update to authenticated using (public.library_is_keeper()) with check (public.library_is_keeper());
drop policy if exists "pieces: remove" on public.library_pieces;
create policy "pieces: remove" on public.library_pieces
  for delete to authenticated using (
    public.library_is_keeper() or (added_by = auth.uid() and status = 'waiting')
  );

-- Files go with their piece: whoever can see the piece can download it.
drop policy if exists "files: see" on public.library_files;
create policy "files: see" on public.library_files
  for select to authenticated using (exists (select 1 from public.library_pieces p where p.id = piece_id));
drop policy if exists "files: add" on public.library_files;
create policy "files: add" on public.library_files
  for insert to authenticated with check (
    public.library_is_keeper()
    or exists (select 1 from public.library_pieces p where p.id = piece_id and p.added_by = auth.uid() and p.status = 'waiting')
  );
drop policy if exists "files: keepers change" on public.library_files;
create policy "files: keepers change" on public.library_files
  for update to authenticated using (public.library_is_keeper()) with check (public.library_is_keeper());
drop policy if exists "files: keepers remove" on public.library_files;
create policy "files: keepers remove" on public.library_files
  for delete to authenticated using (public.library_is_keeper());

drop policy if exists "book codes: keepers" on public.library_book_codes;
create policy "book codes: keepers" on public.library_book_codes
  for select to authenticated using (public.library_is_keeper());

drop policy if exists "unlocks: see your own" on public.library_unlocks;
create policy "unlocks: see your own" on public.library_unlocks
  for select to authenticated using (user_id = auth.uid() or public.library_is_keeper());

drop policy if exists "reports: keepers" on public.library_reports;
create policy "reports: keepers" on public.library_reports
  for select to authenticated using (public.library_is_keeper());

revoke all on public.library_join_attempts from anon, authenticated, public;
revoke all on public.library_members, public.library_invites, public.library_folders, public.library_pieces, public.library_files from anon, public;
grant select, delete on public.library_members to authenticated;
grant select, insert, update, delete on public.library_invites, public.library_folders, public.library_pieces, public.library_files to authenticated;
revoke all on public.library_book_codes, public.library_unlocks, public.library_reports from anon, public;
grant select on public.library_book_codes, public.library_unlocks, public.library_reports to authenticated;

-- ---- actions the app calls -----------------------------------------------------------------

-- Who am I here? { member, keeper, name, empty, toCheck } where empty means nobody has joined yet
-- and toCheck (keepers only, otherwise 0) counts suggested and reported pieces waiting for a look.
create or replace function public.library_status() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'member', m.user_id is not null,
    'keeper', coalesce(m.keeper, false),
    'name', m.name,
    'empty', not exists (select 1 from public.library_members),
    'toCheck', case when coalesce(m.keeper, false)
      then (select count(*) from public.library_pieces where status = 'waiting' or hidden) else 0 end
  )
  from (select 1) one
  left join public.library_members m on m.user_id = auth.uid();
$$;

-- Join with an invite code. The first person to join needs no code and becomes the keeper.
-- Returns the new status, or { "error": "bad_code" | "too_many_tries" } (a wrong try is kept,
-- so it isn't raised as an exception, which would undo it).
create or replace function public.library_join(invite_code text, display_name text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if exists (select 1 from public.library_members where user_id = me) then
    return public.library_status();
  end if;
  if coalesce(trim(display_name), '') = '' then
    raise exception 'Please give a name.' using errcode = '22023';
  end if;
  if (select count(*) from public.library_join_attempts where user_id = me and at > now() - interval '1 hour') >= 10 then
    return json_build_object('error', 'too_many_tries');
  end if;
  -- One join at a time, so two people can't both become the first keeper.
  lock table public.library_members in exclusive mode;
  if exists (select 1 from public.library_members) then
    update public.library_invites set uses_left = uses_left - 1
      where lower(code) = lower(trim(coalesce(invite_code, ''))) and uses_left > 0;
    if not found then
      insert into public.library_join_attempts (user_id) values (me);
      return json_build_object('error', 'bad_code');
    end if;
    insert into public.library_members (user_id, name) values (me, left(trim(display_name), 60));
  else
    insert into public.library_members (user_id, name, keeper) values (me, left(trim(display_name), 60), true);
  end if;
  delete from public.library_join_attempts where user_id = me;
  return public.library_status();
end $$;

-- Pieces whose title, composer, tags or folders contain every word searched for.
create or replace function public.library_search(words text) returns setof public.library_pieces
language sql stable security invoker set search_path = '' as $$
  with recursive paths (id, names) as (
    select id, name from public.library_folders where parent_id is null
    union all
    select f.id, paths.names || ' ' || f.name from public.library_folders f join paths on f.parent_id = paths.id
  )
  select p.* from public.library_pieces p
  left join paths on paths.id = p.folder_id
  where public.library_is_member()
    and coalesce(trim(words), '') <> ''
    and not exists (
      select 1 from unnest(regexp_split_to_array(lower(trim(words)), '\s+')) w
      where position(w in lower(p.title || ' ' || p.composer || ' ' || array_to_string(p.tags, ' ') || ' ' || coalesce(paths.names, ''))) = 0
    )
  order by lower(p.title)
  limit 200;
$$;

-- Delete my account and everything about me. If I'm the last keeper, the longest-standing
-- member takes over, so the library is never left without one.
create or replace function public.library_leave() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if exists (select 1 from public.library_members where user_id = me and keeper)
     and not exists (select 1 from public.library_members where keeper and user_id <> me) then
    update public.library_members set keeper = true
      where user_id = (select user_id from public.library_members where user_id <> me order by joined_at limit 1);
  end if;
  delete from auth.users where id = me;
end $$;

-- Open a locked folder with its password. Returns { "ok": true } or { "error": "bad_code" |
-- "too_many_tries" }. Wrong passwords count with wrong invite codes: 10 an hour.
create or replace function public.library_unlock(folder uuid, password text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not public.library_is_member() then
    raise exception 'Join the library first.' using errcode = '42501';
  end if;
  if (select count(*) from public.library_join_attempts where user_id = me and at > now() - interval '1 hour') >= 10 then
    return json_build_object('error', 'too_many_tries');
  end if;
  if not exists (
    select 1 from public.library_book_codes c join public.library_folders f on f.id = c.folder_id
    where c.folder_id = folder and f.locked and lower(c.code) = lower(trim(coalesce(password, '')))
  ) then
    insert into public.library_join_attempts (user_id) values (me);
    return json_build_object('error', 'bad_code');
  end if;
  insert into public.library_unlocks (user_id, folder_id) values (me, folder) on conflict do nothing;
  return json_build_object('ok', true);
end $$;

-- Keepers: lock a folder with a password, change its password, or (password null) unlock it for everyone.
create or replace function public.library_set_password(folder uuid, password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.library_is_keeper() then
    raise exception 'Only the library''s keeper can do that.' using errcode = '42501';
  end if;
  if password is null or trim(password) = '' then
    update public.library_folders set locked = false where id = folder;
    delete from public.library_book_codes where folder_id = folder;
    delete from public.library_unlocks where folder_id = folder;
    return;
  end if;
  if char_length(trim(password)) < 4 then
    raise exception 'Please use at least 4 characters for the password.' using errcode = '22023';
  end if;
  update public.library_folders set locked = true where id = folder;
  if not found then
    raise exception 'That folder has gone.' using errcode = '22023';
  end if;
  insert into public.library_book_codes (folder_id, code) values (folder, trim(password))
    on conflict (folder_id) do update set code = excluded.code;
end $$;

-- Report a piece. It's hidden from members at once, until a keeper looks at it.
create or replace function public.library_report(piece uuid, reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.library_pieces p
    where p.id = piece and p.status = 'shared' and public.library_can_open(p.folder_id)
  ) then
    raise exception 'That piece can''t be reported.' using errcode = '22023';
  end if;
  insert into public.library_reports (piece_id, reported_by, reason) values (piece, auth.uid(), left(coalesce(trim(reason), ''), 500));
  update public.library_pieces set hidden = true where id = piece;
end $$;

-- Keepers: put a suggested or reported piece into the library, clearing its reports.
create or replace function public.library_approve(piece uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.library_is_keeper() then
    raise exception 'Only the library''s keeper can do that.' using errcode = '42501';
  end if;
  update public.library_pieces set status = 'shared', hidden = false where id = piece;
  delete from public.library_reports where piece_id = piece;
end $$;

revoke all on function public.library_is_member(), public.library_is_keeper(), public.library_status(),
  public.library_join(text, text), public.library_search(text), public.library_leave(),
  public.library_folder_and_above(uuid), public.library_can_open(uuid), public.library_in_locked(uuid),
  public.library_unlock(uuid, text), public.library_set_password(uuid, text), public.library_report(uuid, text),
  public.library_approve(uuid) from anon, public;
grant execute on function public.library_is_member(), public.library_is_keeper(), public.library_status(),
  public.library_join(text, text), public.library_search(text), public.library_leave(),
  public.library_folder_and_above(uuid), public.library_can_open(uuid), public.library_in_locked(uuid),
  public.library_unlock(uuid, text), public.library_set_password(uuid, text), public.library_report(uuid, text),
  public.library_approve(uuid) to authenticated;
