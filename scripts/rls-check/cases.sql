-- Exploit and app-flow cases for the RLS fixes. run.sh applies the migrations, then runs this.
-- Each case runs its statements as one signed-in user, probes the outcome as postgres, then
-- rolls everything back, so cases never see each other's writes.
\set QUIET on
\pset footer off
set client_min_messages = warning;

-- Users: A owns the list and the events; B and D view it, C edits it; E is a stranger whom A
-- has blocked; F is another friend of A. Cases may also run as ANON, signed out.
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000000' || u)::uuid, u || '@x', jsonb_build_object('nickname', u || u || u)
from unnest(array['a1', 'b1', 'c1', 'd1', 'e1', 'f1']) u
on conflict do nothing;
-- A is on Pro: A already owns two Secret Santa events, past the free plan's limit.
update public.user_subscriptions set plan = 'pro', is_active = true
where user_id = '00000000-0000-0000-0000-0000000000a1';

create temp table ids (k text primary key, v uuid);
insert into ids values
  ('A', '00000000-0000-0000-0000-0000000000a1'), ('B', '00000000-0000-0000-0000-0000000000b1'),
  ('C', '00000000-0000-0000-0000-0000000000c1'), ('D', '00000000-0000-0000-0000-0000000000d1'),
  ('E', '00000000-0000-0000-0000-0000000000e1'), ('F', '00000000-0000-0000-0000-0000000000f1'),
  ('WL', '11111111-0000-0000-0000-000000000001'), ('WL2', '11111111-0000-0000-0000-000000000002'),
  ('I1', '22222222-0000-0000-0000-000000000001'), ('IBOUGHT', '22222222-0000-0000-0000-000000000002'),
  ('REQ_BE', '33333333-0000-0000-0000-000000000001'), ('REQ_CE', '33333333-0000-0000-0000-000000000002'),
  ('SS_OPEN', '44444444-0000-0000-0000-000000000001'), ('SS_DONE', '44444444-0000-0000-0000-000000000002'),
  ('INV_C', '55555555-0000-0000-0000-000000000001'),
  ('WL3', '11111111-0000-0000-0000-000000000003'),
  ('I_NOPRICE', '22222222-0000-0000-0000-000000000003'), ('I_PRICED', '22222222-0000-0000-0000-000000000004');

-- WL is "selected friends" (visibility 3): B and D may view it, C may edit it.
insert into public.wishlist (id, user_id, title, visibility_type) values
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Birthday', 3),
  ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'Other', 2);
insert into public.wishlist_access (wishlist_id, granted_to_user_id, granted_by_user_id, access_type) values
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 0),
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 1),
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 0);
-- WL3 is public, with an event in three days, so it is an upcoming event for A's friends.
insert into public.wishlist (id, user_id, title, visibility_type, event_date) values
  ('11111111-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', 'Party', 0, current_date + 3);
insert into public.item (id, wishlist_id, name, price) values
  ('22222222-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000003', 'Mystery', 'ask me'),
  ('22222222-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000003', 'Mug', '12.5');
insert into public.item (id, wishlist_id, name, status, reserved_by) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Lamp', 0, null),
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'Book', 2, '00000000-0000-0000-0000-0000000000b1');

insert into public.friends (user_f, user_s) values
  (least('00000000-0000-0000-0000-0000000000a1'::uuid, '00000000-0000-0000-0000-0000000000b1'::uuid),
   greatest('00000000-0000-0000-0000-0000000000a1'::uuid, '00000000-0000-0000-0000-0000000000b1'::uuid)),
  (least('00000000-0000-0000-0000-0000000000a1'::uuid, '00000000-0000-0000-0000-0000000000f1'::uuid),
   greatest('00000000-0000-0000-0000-0000000000a1'::uuid, '00000000-0000-0000-0000-0000000000f1'::uuid));
insert into public.user_blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1');
-- Pending requests to E from B and from C.
insert into public.friend_requests (id, sender_id, receiver_id, status) values
  ('33333333-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000e1', 0),
  ('33333333-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e1', 0);

-- SS_OPEN: A and B joined, C invited. SS_DONE: A, B, F drawn.
insert into public.secret_santa (id, name, event_date, budget, owner_id, is_started) values
  ('44444444-0000-0000-0000-000000000001', 'Open', '2026-12-24', 20, '00000000-0000-0000-0000-0000000000a1', false),
  ('44444444-0000-0000-0000-000000000002', 'Done', '2026-12-24', 20, '00000000-0000-0000-0000-0000000000a1', true);
insert into public.secret_santa_participants (event_id, user_id, receiver_id) values
  ('44444444-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', null),
  ('44444444-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', null),
  ('44444444-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1'),
  ('44444444-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000f1'),
  ('44444444-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1');
insert into public.secret_santa_invites (id, event_id, sender_id, receiver_id, status) values
  ('55555555-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 0);

insert into public.notifications (sender_id, receiver_id, text, icon_type, type, is_read) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'hi', 0, 2, false),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'hi again', 0, 2, false);

insert into auth.identities (user_id, provider, identity_data, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'email', '{"email": "a1@x"}', 'a1@x');

-- The live projects have item_vote although 20260501130000 drops it; before 20261202130000
-- recreates it, stand it up as 20260413120000 made it. B voted for the lamp.
\o /dev/null
select to_regclass('public.item_vote') is null as need_item_vote \gset
\if :need_item_vote
\ir ../../supabase/migrations/20260413120000_item_votes.sql
\endif
insert into public.item_vote (item_id, user_id) values
  ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1');

-- A share link for WL, minted by its owner.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1"}', false);
create temp table tokens (k text primary key, v text);
insert into tokens values ('TOKEN', public.create_wishlist_share_token('11111111-0000-0000-0000-000000000001'));
select set_config('request.jwt.claims', '', false);
\o

-- Statements may use {A}..{I_PRICED} and {TOKEN}; the probe may also use {result}, the last statement's
-- first column as text. A probe returns true when the operation took effect.
create function pg_temp.fill(p_sql text, p_result text default null) returns text
language plpgsql as $$
declare r record;
begin
  for r in select k, v from ids loop
    p_sql := replace(p_sql, '{' || r.k || '}', quote_literal(r.v::text) || '::uuid');
  end loop;
  for r in select k, v from tokens loop
    p_sql := replace(p_sql, '{' || r.k || '}', quote_literal(r.v));
  end loop;
  return replace(p_sql, '{result}', coalesce(quote_literal(p_result), 'null'));
end;
$$;

create temp table results (n serial, kind text, label text, expect boolean, took_effect boolean, detail text);

create function pg_temp.run(p_kind text, p_label text, p_user text, p_steps text[], p_probe text)
returns void language plpgsql as $$
declare
  v_user uuid := (select v from ids where k = p_user);
  v_step text;
  v_result text;
  v_err text;
  v_effect boolean;
  v_filled text[] := array(select pg_temp.fill(x) from unnest(p_steps) x);
begin
  begin
    if p_user = 'ANON' then
      perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
      set local role anon;
    else
      perform set_config('request.jwt.claims',
        json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
      set local role authenticated;
    end if;
    begin
      foreach v_step in array v_filled loop
        if v_step ~* '^\s*(select|with)' then
          execute v_step into v_result;
        else
          execute v_step;
          get diagnostics v_result = row_count;
        end if;
      end loop;
    exception when others then
      v_err := sqlerrm;
    end;
    reset role;
    execute pg_temp.fill(p_probe, v_result) into v_effect;
    raise exception using errcode = 'RBACK';
  exception when sqlstate 'RBACK' then null;
  end;
  insert into results (kind, label, expect, took_effect, detail)
  values (p_kind, p_label, p_kind = 'flow', coalesce(v_effect, false),
          coalesce('error: ' || v_err, 'returned: ' || coalesce(v_result, 'null')));
end;
$$;

\o /dev/null
-- C1: receiver rewrites sender_id, then accepts, befriending A who blocked E.
select pg_temp.run('exploit', 'C1 receiver rewrites sender_id and befriends a blocker', 'E',
  array['update public.friend_requests set sender_id = {A} where id = {REQ_BE}',
        'select public.accept_friend_request({REQ_BE})'],
  'select exists (select 1 from public.friends where least(user_f, user_s) = least({A}, {E}) and greatest(user_f, user_s) = greatest({A}, {E}))');
select pg_temp.run('flow', 'C1 receiver accepts a request', 'E',
  array['select public.accept_friend_request({REQ_BE})'],
  'select exists (select 1 from public.friends where least(user_f, user_s) = least({B}, {E}) and greatest(user_f, user_s) = greatest({B}, {E}))');
select pg_temp.run('flow', 'C1 receiver rejects a request', 'E',
  array['select public.reject_friend_request({REQ_CE})'],
  'select not exists (select 1 from public.friend_requests where id = {REQ_CE})');
select pg_temp.run('flow', 'C1 sender cancels own request', 'B',
  array['with d as (delete from public.friend_requests where id = {REQ_BE} and sender_id = {B} returning 1) select count(*) from d'],
  'select not exists (select 1 from public.friend_requests where id = {REQ_BE})');

-- C2: a viewer rewrites item fields directly.
select pg_temp.run('exploit', 'C2 viewer renames an item', 'B',
  array['update public.item set name = ''pwned'', url = ''https://evil'' where id = {I1}'],
  'select name = ''pwned'' from public.item where id = {I1}');
select pg_temp.run('exploit', 'C2 viewer sets reserved_by to someone else', 'B',
  array['update public.item set status = 1, reserved_by = {D} where id = {I1}'],
  'select reserved_by = {D} from public.item where id = {I1}');
select pg_temp.run('exploit', 'C2 viewer clears a bought item', 'D',
  array['update public.item set status = 0, reserved_by = null where id = {IBOUGHT}'],
  'select status = 0 from public.item where id = {IBOUGHT}');
select pg_temp.run('flow', 'C2 owner edits item', 'A',
  array['update public.item set name = ''Desk lamp'' where id = {I1}'],
  'select name = ''Desk lamp'' from public.item where id = {I1}');
select pg_temp.run('flow', 'C2 editor edits item', 'C',
  array['update public.item set name = ''Desk lamp'', price = ''10'' where id = {I1}'],
  'select name = ''Desk lamp'' from public.item where id = {I1}');
select pg_temp.run('flow', 'C2 owner moves item to another own list', 'A',
  array['update public.item set wishlist_id = {WL2} where id = {I1}'],
  'select wishlist_id = {WL2} from public.item where id = {I1}');
select pg_temp.run('exploit', 'C2 editor moves item to a list they cannot edit', 'C',
  array['update public.item set wishlist_id = {WL2} where id = {I1}'],
  'select wishlist_id = {WL2} from public.item where id = {I1}');
select pg_temp.run('flow', 'C2 friend reserves via RPC', 'B',
  array['select public.toggle_item_reservation({I1})'],
  'select status = 1 and reserved_by = {B} from public.item where id = {I1}');
select pg_temp.run('flow', 'C2 friend unreserves via RPC', 'B',
  array['select public.toggle_item_reservation({I1})', 'select public.toggle_item_reservation({I1})'],
  'select status = 0 and reserved_by is null from public.item where id = {I1}');
select pg_temp.run('flow', 'C2 friend buys via RPC', 'B',
  array['select public.toggle_item_bought({I1})'],
  'select status = 2 and reserved_by = {B} from public.item where id = {I1}');
select pg_temp.run('flow', 'C2 assistant marks a gift bought', 'D',
  array['select public.mcp_set_gift_status({I1}, 2)'],
  'select status = 2 and reserved_by = {D} from public.item where id = {I1}');

-- C6: reserving an item someone else bought.
select pg_temp.run('exploit', 'C6 viewer reserves an item bought by another', 'D',
  array['select public.toggle_item_reservation({IBOUGHT})'],
  'select status = 1 and reserved_by = {D} from public.item where id = {IBOUGHT}');
select pg_temp.run('flow', 'C6 buyer toggles reservation on own bought item (back to reserved)', 'B',
  array['select public.toggle_item_reservation({IBOUGHT})'],
  'select status = 1 and reserved_by = {B} from public.item where id = {IBOUGHT}');
select pg_temp.run('flow', 'C6 buyer un-buys via bought toggle', 'B',
  array['select public.toggle_item_bought({IBOUGHT})'],
  'select status = 1 and reserved_by = {B} from public.item where id = {IBOUGHT}');

-- C7: a viewer adds items.
select pg_temp.run('exploit', 'C7 viewer inserts an item', 'D',
  array['insert into public.item (wishlist_id, name) values ({WL}, ''spam'')'],
  'select exists (select 1 from public.item where name = ''spam'')');
select pg_temp.run('flow', 'C7 editor inserts an item', 'C',
  array['insert into public.item (wishlist_id, name) values ({WL}, ''new'')'],
  'select exists (select 1 from public.item where name = ''new'')');
select pg_temp.run('flow', 'C7 owner inserts an item', 'A',
  array['insert into public.item (wishlist_id, name) values ({WL}, ''new'')'],
  'select exists (select 1 from public.item where name = ''new'')');

-- C8: an editor takes over the wishlist.
select pg_temp.run('exploit', 'C8 editor sets wishlist user_id to self', 'C',
  array['update public.wishlist set user_id = {C} where id = {WL}'],
  'select user_id = {C} from public.wishlist where id = {WL}');
select pg_temp.run('flow', 'C8 editor edits wishlist fields', 'C',
  array['update public.wishlist set title = ''Bday'', description = ''x'' where id = {WL}'],
  'select title = ''Bday'' from public.wishlist where id = {WL}');
select pg_temp.run('flow', 'C8 owner edits wishlist', 'A',
  array['update public.wishlist set title = ''Bday'', is_pinned = true, visibility_type = 1 where id = {WL}'],
  'select title = ''Bday'' and visibility_type = 1 from public.wishlist where id = {WL}');

-- C9: share grants visible to everyone.
select pg_temp.run('exploit', 'C9 stranger reads share grants', 'E',
  array['select count(*) from public.wishlist_access'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C9 grantee reads other people''s grants', 'D',
  array['select count(*) from public.wishlist_access where granted_to_user_id <> {D}'],
  'select {result}::int > 0');
select pg_temp.run('flow', 'C9 grantee sees own grant', 'D',
  array['select count(*) from public.wishlist_access where granted_to_user_id = {D}'],
  'select {result}::int = 1');
select pg_temp.run('flow', 'C9 owner sees every grant on own list', 'A',
  array['select count(*) from public.wishlist_access where wishlist_id = {WL}'],
  'select {result}::int = 3');
select pg_temp.run('flow', 'C9 grantee still sees the list and its items', 'D',
  array['select (select count(*) from public.wishlist where id = {WL}) + (select count(*) from public.item where wishlist_id = {WL})'],
  'select {result}::int = 3');
select pg_temp.run('flow', 'C9 editor gets can_edit from get_wishlist_by_id', 'C',
  array['select (public.get_wishlist_by_id({WL}) ->> ''can_edit'')'],
  'select {result} = ''true''');
select pg_temp.run('flow', 'C9 owner lists friends without access', 'A',
  array['select count(*) from public.get_friends_without_wishlist_access({WL}, null::text, 0, 20)'],
  'select {result}::int = 1');
select pg_temp.run('flow', 'C9 owner reads access list', 'A',
  array['select count(*) from public.get_wishlist_access_list({WL})'],
  'select {result}::int = 3');

-- C3: Secret Santa draw results and joins.
select pg_temp.run('exploit', 'C3 stranger reads every draw result', 'E',
  array['select count(*) from public.secret_santa_participants where receiver_id is not null'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C3 participant reads others'' draw results', 'B',
  array['select count(*) from public.secret_santa_participants where receiver_id is not null and user_id <> {B}'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C3 stranger inserts another user with a chosen receiver', 'E',
  array['insert into public.secret_santa_participants (event_id, user_id, receiver_id) values ({SS_OPEN}, {D}, {A})'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {D})');
select pg_temp.run('exploit', 'C3 user joins with a receiver already set', 'E',
  array['insert into public.secret_santa_participants (event_id, user_id, receiver_id) values ({SS_OPEN}, {E}, {A})'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {E})');
select pg_temp.run('exploit', 'C3 user joins an already drawn event', 'E',
  array['insert into public.secret_santa_participants (event_id, user_id) values ({SS_DONE}, {E})'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {SS_DONE} and user_id = {E})');
select pg_temp.run('flow', 'C3 owner creates an event', 'A',
  array['select (public.create_secret_santa_event(''New'', now(), 10, null, jsonb_build_array({C}), ''EUR'')).id'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {result}::uuid and user_id = {A})');
select pg_temp.run('flow', 'C3 user joins by link (client upsert)', 'E',
  array['insert into public.secret_santa_participants (event_id, user_id) values ({SS_OPEN}, {E}) on conflict (event_id, user_id) do update set event_id = excluded.event_id, user_id = excluded.user_id'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {E})');
select pg_temp.run('flow', 'C3 owner rejoins own event (client upsert)', 'A',
  array['insert into public.secret_santa_participants (event_id, user_id) values ({SS_OPEN}, {A}) on conflict (event_id, user_id) do update set event_id = excluded.event_id, user_id = excluded.user_id'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {A})');
select pg_temp.run('flow', 'C3 invitee accepts invite', 'C',
  array['select public.accept_secret_santa_invite({INV_C})'],
  'select exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {C})');
select pg_temp.run('flow', 'C3 owner reads participants and launches the draw', 'A',
  array['select count(*) from public.secret_santa_participants where event_id = {SS_OPEN}',
        'select public.launch_secret_santa({SS_OPEN}, jsonb_build_array(jsonb_build_object(''user_id'', {A}, ''receiver_id'', {B}), jsonb_build_object(''user_id'', {B}, ''receiver_id'', {A})))'],
  'select (select is_started from public.secret_santa where id = {SS_OPEN}) and (select receiver_id = {B} from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {A})');
select pg_temp.run('flow', 'C3 participant sees own assignment', 'B',
  array['select public.get_secret_santa_details({SS_DONE}) -> ''my_receiver'' ->> ''id'''],
  'select {result} = {F}::text');
select pg_temp.run('flow', 'C3 match stays covered until its participant reveals it', 'B',
  array['select public.get_secret_santa_details({SS_DONE}) ->> ''match_revealed'''],
  'select {result} = ''false''');
select pg_temp.run('flow', 'C3 participant reveals only their own match', 'B',
  array['select public.reveal_secret_santa_match({SS_DONE})',
        'select public.get_secret_santa_details({SS_DONE}) ->> ''match_revealed'''],
  'select {result} = ''true'' and (select count(*) from public.secret_santa_participants where revealed_at is not null) = 1');
select pg_temp.run('flow', 'C3 revealing before the draw does not uncover the later match', 'B',
  array['select public.reveal_secret_santa_match({SS_OPEN})',
        'select public.get_secret_santa_details({SS_OPEN}) ->> ''match_revealed'''],
  'select {result} = ''false''');
select pg_temp.run('exploit', 'C3 anon calls the reveal', 'ANON',
  array['select public.reveal_secret_santa_match({SS_DONE})'],
  'select {result} is not null');
select pg_temp.run('flow', 'C3 participant sees the member list', 'B',
  array['select jsonb_array_length(public.get_secret_santa_details({SS_DONE}) -> ''participants'')'],
  'select {result}::int = 3');
select pg_temp.run('flow', 'C3 participant sees member count in event list', 'B',
  array['select public.list_secret_santa_events(null, 10, 0) #>> ''{items,0,participants_count}'''],
  'select {result}::int = 3');
select pg_temp.run('flow', 'C3 owner sees pending invites', 'A',
  array['select jsonb_array_length(public.get_secret_santa_details({SS_OPEN}) -> ''pending_invites'')'],
  'select {result}::int = 1');
select pg_temp.run('exploit', 'C3 stranger reads event details', 'E',
  array['select public.get_secret_santa_details({SS_DONE})::text'],
  'select {result} is not null');
select pg_temp.run('exploit', 'C3 participant reads pending invites of others', 'B',
  array['select jsonb_array_length(public.get_secret_santa_details({SS_OPEN}) -> ''pending_invites'')'],
  'select {result}::int > 0');

-- C10: unread count for another user.
select pg_temp.run('exploit', 'C10 stranger reads another user''s unread count', 'E',
  array['select public.get_unread_notifications_count({A})'],
  'select {result}::int > 0');
select pg_temp.run('flow', 'C10 user reads own unread count', 'A',
  array['select public.get_unread_notifications_count({A})'],
  'select {result}::int = 2');

-- C11: upcoming events trusted p_user_id, were open to anon, and named friends by email.
select pg_temp.run('exploit', 'C11 anon reads a user''s friends'' upcoming events', 'ANON',
  array['select wishlist_title from public.get_friends_upcoming_wishlists({B})'],
  'select {result} is not null');
select pg_temp.run('exploit', 'C11 stranger reads another user''s upcoming events', 'E',
  array['select wishlist_title from public.get_friends_upcoming_wishlists({B})'],
  'select {result} is not null');
select pg_temp.run('exploit', 'C11 upcoming events name a friend by email', 'B',
  array['select friend_name from public.get_friends_upcoming_wishlists({B})'],
  'select {result} like ''%@%''');
select pg_temp.run('flow', 'C11 friend sees upcoming event with nickname', 'B',
  array['select friend_name || '' '' || wishlist_title from public.get_friends_upcoming_wishlists({B})'],
  'select {result} = ''a1a1a1 Party''');

-- C12: friend lists and requests trusted their user id.
select pg_temp.run('exploit', 'C12 anon reads incoming friend requests', 'ANON',
  array['select count(*) from public.get_incoming_friend_requests_with_details({E})'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C12 stranger reads another user''s incoming requests', 'D',
  array['select count(*) from public.get_incoming_friend_requests_with_details({E})'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C12 stranger reads another user''s outgoing requests', 'D',
  array['select count(*) from public.get_outgoing_friend_requests_with_details({B})'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C12 anon lists a user''s friends', 'ANON',
  array['select count(*) from public.get_friends(0, 10, {A})'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C12 stranger lists another user''s friends', 'E',
  array['select count(*) from public.get_friends(0, 10, {A})'],
  'select {result}::int > 0');
select pg_temp.run('flow', 'C12 user reads own incoming requests', 'E',
  array['select count(*) from public.get_incoming_friend_requests_with_details({E})'],
  'select {result}::int = 2');
select pg_temp.run('flow', 'C12 user reads own outgoing requests', 'B',
  array['select count(*) from public.get_outgoing_friend_requests_with_details({B})'],
  'select {result}::int = 1');
select pg_temp.run('flow', 'C12 user lists own friends', 'A',
  array['select count(*) from public.get_friends(0, 10)'],
  'select {result}::int = 2');

-- C13: the share-token key was public, and anyone could mint a token for any list.
select pg_temp.run('exploit', 'C13 anon reads the share-token key', 'ANON',
  array['select public.get_wishlist_token_secret()'],
  'select {result} is not null');
select pg_temp.run('exploit', 'C13 anon forges a token and reads a private list', 'ANON',
  array['with k as (select public.get_wishlist_token_secret() k, extensions.gen_random_bytes(16) iv) '
        'select public.get_wishlist_by_share_token(public.base64url_encode(iv || extensions.encrypt_iv('
        'convert_to(jsonb_build_object(''wid'', {WL2}::text, ''exp'', now() + interval ''1 day'')::text, ''utf8''), '
        'convert_to(k, ''utf8''), iv, ''aes''))) ->> ''title'' from k'],
  'select {result} = ''Other''');
select pg_temp.run('exploit', 'C13 stranger mints a token for a private list', 'E',
  array['select public.create_wishlist_share_token({WL2})'],
  'select {result} is not null');
select pg_temp.run('exploit', 'C13 viewer mints a token for a selected-friends list', 'B',
  array['select public.create_wishlist_share_token({WL})'],
  'select {result} is not null');
select pg_temp.run('exploit', 'C13 anon reads reserved_by through a share link', 'ANON',
  array['select count(reserved_by) from public.get_wishlist_items_by_share_token({TOKEN})'],
  'select {result}::int > 0');
select pg_temp.run('flow', 'C13 anon opens a share link', 'ANON',
  array['select (public.get_wishlist_by_share_token({TOKEN}) ->> ''title'') || '' '' || '
        '(select count(*) from public.get_wishlist_items_by_share_token({TOKEN}) where status = 2)'],
  'select {result} = ''Birthday 1''');
select pg_temp.run('flow', 'C13 owner shares a private list and the link works', 'A',
  array['select count(*) from public.get_wishlist_items_by_share_token(public.create_wishlist_share_token({WL2}))'],
  'select {result}::int = 0');
select pg_temp.run('flow', 'C13 friend shares a public list', 'B',
  array['select count(*) from public.get_wishlist_items_by_share_token(public.create_wishlist_share_token({WL3}))'],
  'select {result}::int = 2');

-- C14: anon read every profile; search matched LIKE wildcards.
select pg_temp.run('exploit', 'C14 anon reads profiles', 'ANON',
  array['select count(*) from public.profiles'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C14 search for % lists everyone', 'E',
  array['select count(*) from public.search_profiles_by_nickname(''%'')'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C14 search treats _ as a wildcard', 'E',
  array['select count(*) from public.search_profiles_by_nickname(''d_'')'],
  'select {result}::int > 0');
select pg_temp.run('flow', 'C14 signed-in user reads a profile', 'B',
  array['select id from public.profiles where id = {A}'],
  'select {result} = {A}::text');
select pg_temp.run('flow', 'C14 search by nickname prefix', 'E',
  array['select id from public.search_profiles_by_nickname(''d1'')'],
  'select {result} = {D}::text');

-- C15: an editor changes who can see the list.
select pg_temp.run('exploit', 'C15 editor makes a list public', 'C',
  array['update public.wishlist set visibility_type = 0 where id = {WL}'],
  'select visibility_type = 0 from public.wishlist where id = {WL}');
select pg_temp.run('flow', 'C15 editor saves the full form with visibility unchanged', 'C',
  array['update public.wishlist set title = ''Bday'', visibility_type = 3 where id = {WL}'],
  'select title = ''Bday'' from public.wishlist where id = {WL}');

-- C16: item votes were readable and castable on any item.
select pg_temp.run('exploit', 'C16 stranger reads votes on a list they cannot see', 'E',
  array['select count(*) from public.item_vote'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C16 stranger votes on an item they cannot see', 'E',
  array['insert into public.item_vote (item_id, user_id) values ({I1}, {E})'],
  'select exists (select 1 from public.item_vote where user_id = {E})');
-- The count moved from table reads to an RPC. Keep the same flow check on older schemas.
select case when to_regprocedure('public.get_item_vote_summary(uuid[])') is null
  then 'select count(*) from public.item_vote where item_id = {I1}'
  else 'select vote_count from public.get_item_vote_summary(array[{I1}])'
end as vote_count_sql \gset
select pg_temp.run('flow', 'C16 viewer sees the vote count', 'D',
  array[:'vote_count_sql'], 'select {result}::int = 1');
select pg_temp.run('flow', 'C16 owner sees the vote count', 'A',
  array[:'vote_count_sql'], 'select {result}::int = 1');
select pg_temp.run('flow', 'C16 viewer votes', 'D',
  array['insert into public.item_vote (item_id, user_id) values ({I1}, {D})'],
  'select exists (select 1 from public.item_vote where item_id = {I1} and user_id = {D})');
select pg_temp.run('flow', 'C16 voter removes own vote', 'B',
  array['delete from public.item_vote where item_id = {I1} and user_id = {B}'],
  'select not exists (select 1 from public.item_vote where user_id = {B})');

-- C17: anon or anyone triggers notifications and probes accounts.
select pg_temp.run('exploit', 'C17 anon sends upcoming-event notifications', 'ANON',
  array['select public.check_upcoming_events()'],
  'select exists (select 1 from public.notifications where type = 5)');
select pg_temp.run('exploit', 'C17 stranger announces a private list to its owner''s friends', 'E',
  array['select public.notify_friends_about_upcoming_event({WL2}, ''today'')'],
  'select exists (select 1 from public.notifications where entity_id = {WL2})');
select pg_temp.run('exploit', 'C17 anon checks whether an email has an account', 'ANON',
  array['select public.is_email_password_user(''a1@x'')::text'],
  'select {result} = ''true''');

-- C18: Discover showed a missing price as 0.
select pg_temp.run('exploit', 'C18 discover reports an unparseable price as 0', 'B',
  array['select it ->> ''price'' from public.get_friends_wishlists_discover(0, 20) d, jsonb_array_elements(d.items) it where it ->> ''id'' = {I_NOPRICE}::text'],
  'select {result} = ''0''');
select pg_temp.run('flow', 'C18 discover keeps a real price', 'B',
  array['select it ->> ''price'' from public.get_friends_wishlists_discover_all(0, 20) d, jsonb_array_elements(d.items) it where it ->> ''id'' = {I_PRICED}::text'],
  'select {result} = ''12.5''');
select pg_temp.run('flow', 'C18 discover shows no price when missing', 'B',
  array['select coalesce(it ->> ''price'', ''none'') from public.get_friends_wishlists_discover(0, 20) d, jsonb_array_elements(d.items) it where it ->> ''id'' = {I_NOPRICE}::text'],
  'select {result} = ''none''');

-- C19: new profiles took their names from the email. Runs as the auth service would.
insert into auth.users (id, email, raw_user_meta_data) values
  ('66666666-0000-0000-0000-000000000001', 'jane.secret+wl@example.com', '{}'),
  ('66666666-0000-0000-0000-000000000002', 'roe@example.com', '{"full_name": "Jane Roe"}');
insert into results (kind, label, expect, took_effect, detail)
select 'exploit', 'C19 signup nickname or name reveals the email', false,
  nickname ilike '%secret%' or display_name ilike '%secret%', 'returned: ' || nickname || ' / ' || display_name
from public.profiles where id = '66666666-0000-0000-0000-000000000001';
insert into results (kind, label, expect, took_effect, detail)
select 'flow', 'C19 signup nickname is allowed and display name kept from OAuth', true,
  nickname ~ '^[a-z0-9]{3,}$' and not public.is_name_blocked(nickname) and display_name = 'Jane Roe',
  'returned: ' || nickname || ' / ' || display_name
from public.profiles where id = '66666666-0000-0000-0000-000000000002';
delete from auth.users where id::text like '66666666-%';

-- C20 (20261203130000): personal profile fields, who voted, reporting hidden wishes, and
-- Secret Santa leave and join around the draw.
update public.profiles set bio = 'Gift ideas', height = 172, shoe_size = 39.5, "userGuideStep" = 5
where id = (select v from ids where k = 'A');

select pg_temp.run('exploit', 'C20 stranger reads personal profile columns', 'D',
  array['select bio from public.profiles where id = {A}'],
  'select {result} is not null');
select pg_temp.run('flow', 'C20 stranger reads public profile fields', 'D',
  array['select id from (select id, nickname, display_name, avatar_url from public.profiles where id = {A}) p'],
  'select {result}::uuid = {A}');
select pg_temp.run('flow', 'C20 stranger cannot get personal details through the profile RPC', 'D',
  array['select count(*) from public.get_profile_details({A})'],
  'select {result} = ''0''');
select pg_temp.run('flow', 'C20 friend sees sizes and bio with settings metadata hidden', 'B',
  array['select (height = 172 and shoe_size = 39.5 and bio = ''Gift ideas'' and "userGuideStep" is null and created_at is null)::text from public.get_profile_details({A})'],
  'select {result} = ''true''');
select pg_temp.run('flow', 'C20 owner updates and reads their own profile', 'A',
  array['update public.profiles set shoe_size = 40 where id = {A}',
        'select (shoe_size = 40 and "userGuideStep" = 5 and created_at is not null)::text from public.get_profile_details()'],
  'select {result} = ''true''');
select pg_temp.run('flow', 'C20 nickname search still finds public profiles', 'D',
  array['select id from public.search_profiles_by_nickname(''a1a1a1'')'],
  'select {result}::uuid = {A}');

select pg_temp.run('exploit', 'C20 eligible viewer can identify another voter', 'D',
  array['select user_id from public.item_vote where item_id = {I1}'],
  'select {result}::uuid = {B}');
select pg_temp.run('flow', 'C20 viewer sees the total and their own vote status', 'D',
  array['select (vote_count = 1 and not voted_by_me)::text from public.get_item_vote_summary(array[{I1}])'],
  'select {result} = ''true''');
select pg_temp.run('flow', 'C20 hidden wishes have no vote summary', 'E',
  array['select count(*) from public.get_item_vote_summary(array[{I1}])'],
  'select {result} = ''0''');
select pg_temp.run('flow', 'C20 voting updates the total and the caller vote', 'D',
  array['insert into public.item_vote (item_id, user_id) values ({I1}, {D})',
        'select (vote_count = 2 and voted_by_me)::text from public.get_item_vote_summary(array[{I1}])'],
  'select {result} = ''true''');
select pg_temp.run('flow', 'C20 removing a vote restores the total', 'D',
  array['insert into public.item_vote (item_id, user_id) values ({I1}, {D})',
        'delete from public.item_vote where item_id = {I1} and user_id = {D}',
        'select (vote_count = 1 and not voted_by_me)::text from public.get_item_vote_summary(array[{I1}])'],
  'select {result} = ''true''');

select pg_temp.run('exploit', 'C20 stranger reports a hidden wish', 'E',
  array['select public.report_item({I1})::text'],
  'select {result} = ''true''');
select pg_temp.run('flow', 'C20 viewer can report once and receives false on a repeat', 'D',
  array['select public.report_item({I1})',
        'select public.report_item({I1})::text'],
  'select {result} = ''false'' and exists (select 1 from public.item_reports where item_id = {I1} and reporter_id = {D})');

select pg_temp.run('flow', 'C20 participant leaves before the draw', 'B',
  array['delete from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {B}'],
  'select not exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {B})');
select pg_temp.run('flow', 'C20 organizer removes a participant before the draw', 'A',
  array['delete from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {B}'],
  'select not exists (select 1 from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {B})');
select pg_temp.run('exploit', 'C20 participant removes another member', 'B',
  array['delete from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {A}'],
  'select {result} = ''1''');
select pg_temp.run('exploit', 'C20 participant leaves after the draw', 'B',
  array['delete from public.secret_santa_participants where event_id = {SS_DONE} and user_id = {B}'],
  'select {result} = ''1''');
select pg_temp.run('exploit', 'C20 organizer removes a participant after the draw', 'A',
  array['delete from public.secret_santa_participants where event_id = {SS_DONE} and user_id = {B}'],
  'select {result} = ''1''');
select pg_temp.run('flow', 'C20 joining an open event twice creates one membership', 'D',
  array['select public.join_secret_santa_event({SS_OPEN})',
        'select public.join_secret_santa_event({SS_OPEN})',
        'select count(*) from public.secret_santa_participants where event_id = {SS_OPEN} and user_id = {D}'],
  'select {result} = ''1''');
select pg_temp.run('flow', 'C20 a member can reopen a join link after the draw', 'B',
  array['select public.join_secret_santa_event({SS_DONE})', 'select true::text'],
  'select {result} = ''true'' and (select receiver_id = {F} from public.secret_santa_participants where event_id = {SS_DONE} and user_id = {B})');
select pg_temp.run('flow', 'C20 a new member cannot join after the draw', 'D',
  array['select public.join_secret_santa_event({SS_DONE})',
        'select true::text'],
  'select to_regprocedure(''public.join_secret_santa_event(uuid)'') is not null and nullif({result}, '''') is null and not exists (select 1 from public.secret_santa_participants where event_id = {SS_DONE} and user_id = {D})');

-- C21: free plan limits and the owner's gift surprise were enforced only by the apps.
-- G is free with five wishlists, a full GL1 (ten wishes, one reserved by B) and a nearly empty
-- GL2; P is Pro with five wishlists and a full PL1; H is free and owns one Secret Santa event.
-- Inserted as postgres, with no signed-in user, as trusted server code would: no limits apply.
insert into auth.users (id, email) values
  ('77777777-0000-0000-0000-000000000001', 'g@x'), ('77777777-0000-0000-0000-000000000002', 'p@x'),
  ('77777777-0000-0000-0000-000000000003', 'h@x');
update public.user_subscriptions set plan = 'pro', is_active = true
where user_id = '77777777-0000-0000-0000-000000000002';
insert into ids values
  ('G', '77777777-0000-0000-0000-000000000001'), ('P', '77777777-0000-0000-0000-000000000002'),
  ('H', '77777777-0000-0000-0000-000000000003'),
  ('GL1', '88888888-0000-0000-0000-000000000001'), ('GL2', '88888888-0000-0000-0000-000000000002'),
  ('GL3', '88888888-0000-0000-0000-000000000003'), ('PL1', '88888888-0000-0000-0000-000000000011'),
  ('GI_RES', '99999999-0000-0000-0000-000000000001');
insert into public.wishlist (id, user_id, title, visibility_type)
select ('88888888-0000-0000-0000-0000000000' || o || n)::uuid, u, 'L' || n, 0
from (values ('0', '77777777-0000-0000-0000-000000000001'::uuid),
             ('1', '77777777-0000-0000-0000-000000000002'::uuid)) owner(o, u),
     generate_series(1, 5) n;
insert into public.item (wishlist_id, name, external_id)
select w, 'wish ' || n, 'src:' || n
from unnest(array['88888888-0000-0000-0000-000000000001', '88888888-0000-0000-0000-000000000011']::uuid[]) w,
     generate_series(1, 9) n;
insert into public.item (id, wishlist_id, name, status, reserved_by) values
  ('99999999-0000-0000-0000-000000000001', '88888888-0000-0000-0000-000000000001', 'Reserved', 1, '00000000-0000-0000-0000-0000000000b1'),
  (gen_random_uuid(), '88888888-0000-0000-0000-000000000011', 'wish 10', 0, null),
  (gen_random_uuid(), '88888888-0000-0000-0000-000000000002', 'Movable', 0, null);
insert into public.secret_santa (name, event_date, budget, owner_id)
values ('H''s', '2026-12-24', 20, '77777777-0000-0000-0000-000000000003');

select pg_temp.run('exploit', 'C21 free user creates a sixth wishlist', 'G',
  array['insert into public.wishlist (user_id, title) values ({G}, ''Sixth'')'],
  'select count(*) = 6 from public.wishlist where user_id = {G}');
select pg_temp.run('exploit', 'C21 free user adds an eleventh wish', 'G',
  array['insert into public.item (wishlist_id, name) values ({GL1}, ''Eleventh'')'],
  'select count(*) = 11 from public.item where wishlist_id = {GL1}');
select pg_temp.run('exploit', 'C21 free user adds eleven wishes in one insert', 'G',
  array['insert into public.item (wishlist_id, name) select {GL3}, ''w'' || n from generate_series(1, 11) n'],
  'select count(*) = 11 from public.item where wishlist_id = {GL3}');
select pg_temp.run('exploit', 'C21 free user moves a wish into a full wishlist', 'G',
  array['update public.item set wishlist_id = {GL1} where wishlist_id = {GL2}'],
  'select count(*) = 11 from public.item where wishlist_id = {GL1}');
select pg_temp.run('exploit', 'C21 free user creates a second Secret Santa event', 'H',
  array['select (public.create_secret_santa_event(''Again'', now(), 10, null, ''[]''::jsonb, ''EUR'')).id'],
  'select count(*) = 2 from public.secret_santa where owner_id = {H}');
select pg_temp.run('flow', 'C21 Pro user creates a sixth wishlist', 'P',
  array['insert into public.wishlist (user_id, title) values ({P}, ''Sixth'')'],
  'select count(*) = 6 from public.wishlist where user_id = {P}');
select pg_temp.run('flow', 'C21 Pro user adds an eleventh wish', 'P',
  array['insert into public.item (wishlist_id, name) values ({PL1}, ''Eleventh'')'],
  'select count(*) = 11 from public.item where wishlist_id = {PL1}');
select pg_temp.run('flow', 'C21 free user adds a wish under the limit', 'G',
  array['insert into public.item (wishlist_id, name) values ({GL2}, ''Second'')'],
  'select count(*) = 2 from public.item where wishlist_id = {GL2}');
select pg_temp.run('flow', 'C21 import retry skips a wish already on a full wishlist', 'G',
  array['insert into public.item (wishlist_id, name, external_id) values ({GL1}, ''again'', ''src:1'') on conflict (wishlist_id, external_id) do nothing'],
  'select {result} = ''0''');
select pg_temp.run('flow', 'C21 free user creates a first Secret Santa event', 'D',
  array['select (public.create_secret_santa_event(''Mine'', now(), 10, null, ''[]''::jsonb, ''EUR'')).id'],
  'select exists (select 1 from public.secret_santa where owner_id = {D})');

-- A has Pro but keeps the surprise (show_own_reservations off). B bought IBOUGHT on WL.
select pg_temp.run('exploit', 'C21 owner reads reserved_by from the item table', 'A',
  array['select reserved_by from public.item where id = {IBOUGHT}'],
  'select {result} = {B}::text');
select pg_temp.run('exploit', 'C21 owner filters the item table by status', 'A',
  array['select count(*) from public.item where wishlist_id = {WL} and status = 2'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C21 owner reads reserved_by through get_wishlist_items', 'A',
  array['select reserved_by from public.get_wishlist_items({WL}) where id = {IBOUGHT}'],
  'select {result} = {B}::text');
select pg_temp.run('exploit', 'C21 owner filters get_wishlist_items by status', 'A',
  array['select count(*) from public.get_wishlist_items({WL}, p_statuses => array[2])'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C21 owner counts bought gifts in statistics', 'A',
  array['select purchased_items_count from public.get_user_statistics()'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C21 owner reads gift status through own share link', 'A',
  array['select count(*) from public.get_wishlist_items_by_share_token({TOKEN}) where status = 2'],
  'select {result}::int > 0');
select pg_temp.run('exploit', 'C21 owner probes a hidden gift by marking it bought', 'A',
  array['select public.toggle_item_bought({I1})'],
  'select status = 2 from public.item where id = {I1}');
select pg_temp.run('exploit', 'C21 owner probes a hidden gift through the assistant', 'A',
  array['select public.mcp_set_gift_status({I1}, 1)'],
  'select status = 1 from public.item where id = {I1}');
select pg_temp.run('exploit', 'C21 owner opts in without Pro and reads reserved_by', 'G',
  array['update public.user_settings set show_own_reservations = true where user_id = {G}',
        'select reserved_by from public.get_wishlist_items({GL1}) where id = {GI_RES}'],
  'select {result} = {B}::text');
select pg_temp.run('flow', 'C21 owner sees a hidden gift as available', 'A',
  array['select status from public.get_wishlist_items({WL}) where id = {IBOUGHT}'],
  'select {result} = ''0''');
select pg_temp.run('flow', 'C21 opted-in Pro owner sees who bought a gift', 'A',
  array['update public.user_settings set show_own_reservations = true where user_id = {A}',
        'select reserved_by from public.get_wishlist_items({WL}) where id = {IBOUGHT}'],
  'select {result} = {B}::text');
select pg_temp.run('flow', 'C21 opted-in Pro owner reads item_details and statistics', 'A',
  array['update public.user_settings set show_own_reservations = true where user_id = {A}',
        'select (select reserved_by::text from public.item_details where id = {IBOUGHT}) || '' '' || (select purchased_items_count from public.get_user_statistics())'],
  'select {result} = {B}::text || '' 1''');
select pg_temp.run('flow', 'C21 opted-in Pro owner marks own gift bought', 'A',
  array['update public.user_settings set show_own_reservations = true where user_id = {A}',
        'select public.toggle_item_bought({I1})'],
  'select status = 2 and reserved_by = {A} from public.item where id = {I1}');
select pg_temp.run('flow', 'C21 friend sees who bought a gift', 'D',
  array['select status || '' '' || reserved_by from public.item_details where id = {IBOUGHT}'],
  'select {result} = ''2 '' || {B}::text');
select pg_temp.run('flow', 'C21 editor sees gift status', 'C',
  array['select status from public.get_wishlist_items({WL}) where id = {IBOUGHT}'],
  'select {result} = ''2''');
select pg_temp.run('flow', 'C21 buyer sees own reservation', 'B',
  array['select reserved_by from public.item_details where id = {IBOUGHT}'],
  'select {result} = {B}::text');
select pg_temp.run('exploit', 'C21 stranger reads item_details of a list they cannot see', 'E',
  array['select count(*) from public.item_details where wishlist_id = {WL}'],
  'select {result}::int > 0');
select pg_temp.run('flow', 'C21 owner inserts a wish and reads back its id', 'A',
  array['with x as (insert into public.item (wishlist_id, name, status) values ({WL}, ''n'', 0) returning id) select count(*) from x'],
  'select {result}::int = 1');

delete from public.secret_santa where owner_id::text like '77777777-%';
delete from auth.users where id::text like '77777777-%';

\o
select n, case
    when kind = 'exploit' and took_effect then 'EXPLOIT WORKS'
    when kind = 'exploit' then 'blocked'
    when took_effect then 'ok'
    else 'FLOW BROKEN' end as outcome,
  label, left(detail, 90) as detail
from results order by n;

select count(*) filter (where took_effect <> expect) as failures, count(*) as cases from results;

do $$
begin
  if exists (select 1 from results where took_effect <> expect) then
    raise exception 'RLS check failed';
  end if;
end $$;
