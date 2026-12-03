-- PianOMG shared library: the database for step 6.1 (members, invite codes, folders, pieces, search).
--
-- To set up: open your Supabase project, go to SQL Editor, paste ALL of this file, and press Run.
-- It is safe to run again: it keeps everything already in the library and only updates the rules.
--
-- How it works, in short:
--   * Nobody sees anything without an account AND membership. Membership needs an invite code.
--   * The very first person to join needs no code and becomes the library's keeper.
--   * Keepers make folders, add and remove pieces, and make invite codes. Members browse and search.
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

do $$
declare t text;
begin
  foreach t in array array['library_folders', 'library_pieces', 'library_files'] loop
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.library_is_member())', t);
    execute format('drop policy if exists "keepers add" on public.%I', t);
    execute format('create policy "keepers add" on public.%I for insert to authenticated with check (public.library_is_keeper())', t);
    execute format('drop policy if exists "keepers change" on public.%I', t);
    execute format('create policy "keepers change" on public.%I for update to authenticated using (public.library_is_keeper()) with check (public.library_is_keeper())', t);
    execute format('drop policy if exists "keepers remove" on public.%I', t);
    execute format('create policy "keepers remove" on public.%I for delete to authenticated using (public.library_is_keeper())', t);
  end loop;
end $$;

revoke all on public.library_join_attempts from anon, authenticated, public;
revoke all on public.library_members, public.library_invites, public.library_folders, public.library_pieces, public.library_files from anon, public;
grant select, delete on public.library_members to authenticated;
grant select, insert, update, delete on public.library_invites, public.library_folders, public.library_pieces, public.library_files to authenticated;

-- ---- actions the app calls -----------------------------------------------------------------

-- Who am I here? { member, keeper, name, empty } where empty means nobody has joined yet.
create or replace function public.library_status() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'member', m.user_id is not null,
    'keeper', coalesce(m.keeper, false),
    'name', m.name,
    'empty', not exists (select 1 from public.library_members)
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

revoke all on function public.library_is_member(), public.library_is_keeper(), public.library_status(),
  public.library_join(text, text), public.library_search(text), public.library_leave() from anon, public;
grant execute on function public.library_is_member(), public.library_is_keeper(), public.library_status(),
  public.library_join(text, text), public.library_search(text), public.library_leave() to authenticated;
