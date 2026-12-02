-- Exploit and app-flow cases for the RLS fixes. run.sh applies the migrations, then runs this.
-- Each case runs its statements as one signed-in user, probes the outcome as postgres, then
-- rolls everything back, so cases never see each other's writes.
\set QUIET on
\pset footer off
set client_min_messages = warning;

-- Users: A owns the list and the events; B and D view it, C edits it; E is a stranger whom A
-- has blocked; F is another friend of A.
insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000000' || u)::uuid, u || '@x', jsonb_build_object('nickname', u || u || u)
from unnest(array['a1', 'b1', 'c1', 'd1', 'e1', 'f1']) u
on conflict do nothing;

create temp table ids (k text primary key, v uuid);
insert into ids values
  ('A', '00000000-0000-0000-0000-0000000000a1'), ('B', '00000000-0000-0000-0000-0000000000b1'),
  ('C', '00000000-0000-0000-0000-0000000000c1'), ('D', '00000000-0000-0000-0000-0000000000d1'),
  ('E', '00000000-0000-0000-0000-0000000000e1'), ('F', '00000000-0000-0000-0000-0000000000f1'),
  ('WL', '11111111-0000-0000-0000-000000000001'), ('WL2', '11111111-0000-0000-0000-000000000002'),
  ('I1', '22222222-0000-0000-0000-000000000001'), ('IBOUGHT', '22222222-0000-0000-0000-000000000002'),
  ('REQ_BE', '33333333-0000-0000-0000-000000000001'), ('REQ_CE', '33333333-0000-0000-0000-000000000002'),
  ('SS_OPEN', '44444444-0000-0000-0000-000000000001'), ('SS_DONE', '44444444-0000-0000-0000-000000000002'),
  ('INV_C', '55555555-0000-0000-0000-000000000001');

-- WL is "selected friends" (visibility 3): B and D may view it, C may edit it.
insert into public.wishlist (id, user_id, title, visibility_type) values
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'Birthday', 3),
  ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'Other', 2);
insert into public.wishlist_access (wishlist_id, granted_to_user_id, granted_by_user_id, access_type) values
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 0),
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 1),
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 0);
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

-- Statements may use {A}..{INV_C}; the probe may also use {result}, the last statement's
-- first column as text. A probe returns true when the operation took effect.
create function pg_temp.fill(p_sql text, p_result text default null) returns text
language plpgsql as $$
declare r record;
begin
  for r in select k, v from ids loop
    p_sql := replace(p_sql, '{' || r.k || '}', quote_literal(r.v::text) || '::uuid');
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
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    set local role authenticated;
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
