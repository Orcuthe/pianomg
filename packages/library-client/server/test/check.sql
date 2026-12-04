-- Runs setup.sql's rules through the cases that matter. Any failed check stops with an error.
\set ON_ERROR_STOP on
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a', 'sam@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'gran@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'stranger@example.com'),
  ('00000000-0000-0000-0000-00000000000d', 'ben@example.com');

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
  insert into library_pieces (title, file_name, format, status) values ('Mine', 'x.mid', 'midi', 'shared');
  raise exception 'FAILED: Gran added a piece straight into the library';
exception when insufficient_privilege then raise notice 'ok: Gran cannot add a piece straight into the library';
end $$;

-- The code had one use, so the stranger still can't use it.
select pg_temp.act('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(library_join('maple-piano-42', 'Stranger')->>'error' = 'bad_code', 'a used-up code is refused');
select library_join('guess-' || n, 'Stranger') from generate_series(3, 10) n;
select pg_temp.expect(library_join('guess-11', 'Stranger')->>'error' = 'too_many_tries', 'after 10 wrong codes in an hour, no more tries');
reset role;
select pg_temp.expect((select count(*) from library_join_attempts) = 10, 'wrong tries are kept');
set role authenticated;

-- ---- step 6.2 --------------------------------------------------------------------------------

-- Sam makes a book folder with a subfolder and a piece, locks it with a password, and invites Ben.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
insert into library_folders (id, name) values ('10000000-0000-0000-0000-000000000003', 'Piano Book 1');
insert into library_folders (id, parent_id, name) values ('10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', 'Unit 1');
insert into library_pieces (id, folder_id, title, file_name, format)
  values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000004', 'Jumping Jacks', 'jj.musicxml', 'musicxml');
insert into library_files values ('20000000-0000-0000-0000-000000000002', '<book-piece/>');
select pg_temp.expect((select status from library_pieces where title = 'Jumping Jacks') = 'shared', 'a keeper''s piece goes straight in');
select library_set_password('10000000-0000-0000-0000-000000000003', ' Treble42 ');
select pg_temp.expect((select code from library_book_codes) = 'Treble42', 'the keeper can read the book''s password');
insert into library_invites (code, uses_left) values ('ben-code-123', 1);

select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect((library_join('ben-code-123', 'Ben')->>'member')::boolean, 'Ben joins');

-- Gran sees the locked book's name, but nothing inside it.
select pg_temp.act('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(exists (select 1 from library_folders where name = 'Piano Book 1' and locked), 'Gran sees the locked book, marked locked');
select pg_temp.expect(not exists (select 1 from library_folders where name = 'Unit 1'), 'Gran cannot see folders inside it');
select pg_temp.expect(not exists (select 1 from library_pieces where title = 'Jumping Jacks'), 'Gran cannot see pieces inside it');
select pg_temp.expect(not exists (select 1 from library_files where data = '<book-piece/>'), 'Gran cannot download pieces inside it');
select pg_temp.expect((select count(*) from library_search('jumping')) = 0, 'search does not find them');
select pg_temp.expect((select count(*) from library_book_codes) = 0, 'Gran cannot read passwords');
do $$ begin
  perform library_set_password('10000000-0000-0000-0000-000000000003', null);
  raise exception 'FAILED: Gran unlocked the book for everyone';
exception when insufficient_privilege then raise notice 'ok: Gran cannot change a book''s password';
end $$;
do $$ begin
  insert into library_pieces (folder_id, title, file_name, format) values ('10000000-0000-0000-0000-000000000003', 'Sneaky', 'x.mid', 'midi');
  raise exception 'FAILED: Gran suggested a piece for a locked book';
exception when insufficient_privilege then raise notice 'ok: Gran cannot suggest pieces for a locked book';
end $$;

-- A wrong password, then the right one in any capitals.
select pg_temp.expect(library_unlock('10000000-0000-0000-0000-000000000003', 'treble41')->>'error' = 'bad_code', 'a wrong password is refused');
select pg_temp.expect((library_unlock('10000000-0000-0000-0000-000000000003', 'TREBLE42')->>'ok')::boolean, 'the right password opens the book');
select pg_temp.expect(exists (select 1 from library_folders where name = 'Unit 1'), 'Gran now sees the folders inside');
select pg_temp.expect((select data from library_files f join library_pieces p on p.id = f.piece_id where p.title = 'Jumping Jacks') = '<book-piece/>', 'and can download its pieces');
select pg_temp.expect((select count(*) from library_search('jumping unit')) = 1, 'and search finds them');

-- Ben hasn't typed the password, so he still sees nothing inside.
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect(not exists (select 1 from library_pieces where title = 'Jumping Jacks'), 'Ben still cannot see inside the book');

-- Gran suggests a free-to-share piece. Only she and the keeper see it until it's approved.
select pg_temp.act('00000000-0000-0000-0000-00000000000b');
insert into library_pieces (id, folder_id, title, file_name, format)
  values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Jingle Bells', 'jingle.musicxml', 'musicxml');
insert into library_files values ('20000000-0000-0000-0000-000000000003', '<jingle/>');
select pg_temp.expect((select status from library_pieces where title = 'Jingle Bells') = 'waiting', 'a member''s piece waits to be checked');
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect(not exists (select 1 from library_pieces where title = 'Jingle Bells'), 'other members do not see it yet');
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((library_status()->>'toCheck')::int = 1, 'the keeper is told there is one to check');
select library_approve('20000000-0000-0000-0000-000000000003');
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect(exists (select 1 from library_pieces where title = 'Jingle Bells'), 'once approved, everyone sees it');

-- Ben reports it: it's hidden from members until the keeper looks.
select library_report('20000000-0000-0000-0000-000000000003', 'Wrong notes in bar 3');
select pg_temp.expect(not exists (select 1 from library_pieces where title = 'Jingle Bells'), 'a reported piece is hidden at once');
select pg_temp.expect((select count(*) from library_reports) = 0, 'members cannot read reports');
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select reason from library_reports) = 'Wrong notes in bar 3', 'the keeper reads the report');
select pg_temp.expect((library_status()->>'toCheck')::int = 1, 'and is told there is one to check');
select library_approve('20000000-0000-0000-0000-000000000003');
select pg_temp.expect((select count(*) from library_reports) = 0, 'keeping it clears the report');
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect(exists (select 1 from library_pieces where title = 'Jingle Bells'), 'and it is back for everyone');

-- Sam unlocks the book for everyone.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select library_set_password('10000000-0000-0000-0000-000000000003', null);
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect(exists (select 1 from library_pieces where title = 'Jumping Jacks'), 'an unlocked book is open to all members');

-- ---- step 6.3 --------------------------------------------------------------------------------

-- Ben rates, likes and thanks Gran for her piece; Sam rates it too.
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select library_rate('20000000-0000-0000-0000-000000000003', 4);
select library_like('20000000-0000-0000-0000-000000000003', true);
select library_like('20000000-0000-0000-0000-000000000003', true);
select library_thank('20000000-0000-0000-0000-000000000003', ' Lovely! ');
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select library_rate('20000000-0000-0000-0000-000000000003', 5);
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
select pg_temp.expect((select (rating, ratings, likes, thanks, my_stars, my_like, my_thanks)::text from library_scores(array['20000000-0000-0000-0000-000000000003']::uuid[]))
  = '(4.5,2,1,1,4,t,t)', 'totals add up, and show what Ben gave');
do $$ begin
  perform library_rate('20000000-0000-0000-0000-000000000003', 6);
  raise exception 'FAILED: 6 stars accepted';
exception when sqlstate '22023' then raise notice 'ok: stars go from 1 to 5';
end $$;
do $$ begin
  perform count(*) from library_ratings;
  raise exception 'FAILED: Ben read the ratings table';
exception when insufficient_privilege then raise notice 'ok: nobody reads who rated what';
end $$;
select library_like('20000000-0000-0000-0000-000000000003', false);
select library_rate('20000000-0000-0000-0000-000000000003', 0);
select pg_temp.expect((select (rating, ratings, likes, my_stars, my_like)::text from library_scores(array['20000000-0000-0000-0000-000000000003']::uuid[]))
  = '(5.0,1,0,,f)', 'a like and a rating can be taken back');
select pg_temp.expect((select count(*) from library_thanks_received()) = 0, 'Ben has no thanks of his own');

-- Gran sees who thanked her, and can't thank herself.
select pg_temp.act('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect((select from_name || ': ' || note || ' for ' || title from library_thanks_received()) = 'Ben: Lovely! for Jingle Bells', 'Gran sees Ben''s thank-you note');
do $$ begin
  perform library_thank('20000000-0000-0000-0000-000000000003', 'Me!');
  raise exception 'FAILED: Gran thanked herself';
exception when sqlstate '22023' then raise notice 'ok: nobody thanks themselves';
end $$;

-- Pieces in a book Ben hasn't opened can't be rated, and give no totals.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select library_set_password('10000000-0000-0000-0000-000000000003', 'Treble42');
select pg_temp.act('00000000-0000-0000-0000-00000000000d');
do $$ begin
  perform library_rate('20000000-0000-0000-0000-000000000002', 5);
  raise exception 'FAILED: Ben rated a piece in a locked book';
exception when sqlstate '22023' then raise notice 'ok: pieces in an unopened book cannot be rated';
end $$;
select pg_temp.expect((select count(*) from library_scores(array['20000000-0000-0000-0000-000000000002']::uuid[])) = 0, 'and give no totals');

-- Someone who isn't a member can't rate anything.
select pg_temp.act('00000000-0000-0000-0000-00000000000c');
do $$ begin
  perform library_rate('20000000-0000-0000-0000-000000000003', 5);
  raise exception 'FAILED: a stranger rated a piece';
exception when sqlstate '22023' then raise notice 'ok: strangers cannot rate';
end $$;

-- Sam sees everyone, and the code is used up.
select pg_temp.act('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from library_members) = 3, 'keeper sees all members');
select pg_temp.expect((select uses_left from library_invites where code = 'maple-piano-42') = 0, 'the code is used up');

-- Sam deletes his account: Gran becomes keeper, and Sam's account is gone.
select library_leave();
reset role;
select pg_temp.expect(not exists (select 1 from auth.users where email = 'sam@example.com'), 'leaving deletes the account');
select pg_temp.expect((select keeper from library_members where name = 'Gran'), 'the longest-standing member takes over as keeper');
select pg_temp.expect((select count(*) from library_pieces) = 3, 'the library keeps its pieces');

-- Not signed in at all: nothing.
set role anon;
do $$ begin
  perform count(*) from library_pieces;
  raise exception 'FAILED: anon read pieces';
exception when insufficient_privilege then raise notice 'ok: no access without signing in';
end $$;
reset role;
\echo ALL CHECKS PASSED
