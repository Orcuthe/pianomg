-- Runs setup.sql's rules through the cases that matter. Any failed check stops with an error.
\set ON_ERROR_STOP on
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'sam@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'gran@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'stranger@example.com');

create or replace function pg_temp.act(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', who, false);
end $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', what; end if;
  raise notice 'ok: %', what;
end $$;

set role authenticated;

-- Sam, the first to join, becomes keeper with no code.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((library_status()->>'empty')::boolean, 'an empty library says so');
select pg_temp.expect((library_join('', 'Sam')->>'keeper')::boolean, 'first to join is keeper');
select pg_temp.expect((library_join('', 'Sam')->>'member')::boolean, 'joining twice is harmless');

-- Sam makes folders, a piece and an invite code.
insert into library_folders (id, name) values ('10000000-0000-0000-0000-000000000001', 'Christmas');
insert into library_folders (id, parent_id, name) values ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Carols');
insert into library_pieces (id, folder_id, title, composer, tags, file_name, format, bars)
  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'Silent Night', 'Franz Gruber', '{Grade 1}', 'silent-night.musicxml', 'musicxml', 24);
insert into library_files values ('20000000-0000-0000-0000-000000000001', '<score-partwise/>');
insert into library_invites (code, note, uses_left) values ('maple-piano-42', 'Gran', 1);

-- A stranger with an account but no code sees nothing and can't join with a wrong code.
select pg_temp.act('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(not (library_status()->>'member')::boolean, 'stranger is not a member');
select pg_temp.expect((select count(*) from library_folders) = 0, 'stranger sees no folders');
select pg_temp.expect((select count(*) from library_pieces) = 0, 'stranger sees no pieces');
select pg_temp.expect((select count(*) from library_files) = 0, 'stranger sees no files');
select pg_temp.expect((select count(*) from library_invites) = 0, 'stranger sees no invite codes');
select pg_temp.expect((select count(*) from library_search('silent')) = 0, 'stranger finds nothing');
select pg_temp.expect(library_join('wrong-code', 'Stranger')->>'error' = 'bad_code', 'a wrong code is refused');
select pg_temp.expect(not (library_status()->>'member')::boolean, 'a wrong code does not make a member');
do $$ begin
  insert into library_folders (name) values ('Hack');
  raise exception 'FAILED: a stranger added a folder';
exception when insufficient_privilege then raise notice 'ok: a stranger cannot add folders';
end $$;

-- Gran joins with the code (any capitals), and can browse and search but not change anything.
select pg_temp.act('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect((library_join(' Maple-Piano-42 ', 'Gran')->>'member')::boolean, 'Gran joins with the code');
select pg_temp.expect(not (library_status()->>'keeper')::boolean, 'Gran is not a keeper');
select pg_temp.expect((select count(*) from library_folders) = 2, 'Gran sees the folders');
select pg_temp.expect((select data from library_files) = '<score-partwise/>', 'Gran can download a piece');
select pg_temp.expect((select count(*) from library_search('christmas silent')) = 1, 'search matches words across folder and title');
select pg_temp.expect((select count(*) from library_search('carols GRADE')) = 1, 'search matches tags and subfolders, any case');
select pg_temp.expect((select count(*) from library_search('silent easter')) = 0, 'every word must match');
select pg_temp.expect((select count(*) from library_members) = 1, 'Gran sees only herself in the member list');
select pg_temp.expect((select count(*) from library_invites) = 0, 'Gran cannot see invite codes');
do $$ begin
  delete from library_pieces;
  if (select count(*) from library_pieces) <> 1 then raise exception 'FAILED: Gran deleted a piece'; end if;
  raise notice 'ok: Gran cannot delete pieces';
end $$;
do $$ begin
  insert into library_pieces (title, file_name, format) values ('Mine', 'x.mid', 'midi');
  raise exception 'FAILED: Gran added a piece';
exception when insufficient_privilege then raise notice 'ok: Gran cannot add pieces';
end $$;

-- The code had one use, so the stranger still can't use it.
select pg_temp.act('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(library_join('maple-piano-42', 'Stranger')->>'error' = 'bad_code', 'a used-up code is refused');
select library_join('guess-' || n, 'Stranger') from generate_series(3, 10) n;
select pg_temp.expect(library_join('guess-11', 'Stranger')->>'error' = 'too_many_tries', 'after 10 wrong codes in an hour, no more tries');
reset role;
select pg_temp.expect((select count(*) from library_join_attempts) = 10, 'wrong tries are kept');
set role authenticated;

-- Sam sees everyone, and the code is used up.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from library_members) = 2, 'keeper sees all members');
select pg_temp.expect((select uses_left from library_invites) = 0, 'the code is used up');

-- Sam deletes his account: Gran becomes keeper, and Sam's account is gone.
select library_leave();
reset role;
select pg_temp.expect(not exists (select 1 from auth.users where email = 'sam@example.com'), 'leaving deletes the account');
select pg_temp.expect((select keeper from library_members where name = 'Gran'), 'the longest-standing member takes over as keeper');
select pg_temp.expect((select count(*) from library_pieces) = 1, 'the library keeps its pieces');

-- Not signed in at all: nothing.
set role anon;
do $$ begin
  perform count(*) from library_pieces;
  raise exception 'FAILED: anon read pieces';
exception when insufficient_privilege then raise notice 'ok: no access without signing in';
end $$;
reset role;
\echo ALL CHECKS PASSED
