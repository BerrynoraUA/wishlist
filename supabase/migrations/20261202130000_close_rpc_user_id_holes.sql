-- Close the holes left after 20261202120000: RPCs that trust a client-supplied user id,
-- functions anyone can call with only the public anon key, and a few owner-only rules.
--
--  1. get_friends_upcoming_wishlists trusted p_user_id, was callable by anon, and fell back
--     to the friend's email as friend_name. It reads the caller's friends now and names them
--     by display name or nickname.
--  2. get_incoming_friend_requests_with_details, get_outgoing_friend_requests_with_details
--     and get_friends trusted their user id parameter. They use the caller's id now; the
--     parameters stay so existing clients keep working.
--  3. get_wishlist_token_secret handed the share-token AES key to anyone, so anyone could
--     mint a token for any wishlist and read it signed out. The key now lives in a private
--     table, generated here, and only the token functions can read it. Links issued before
--     this migration stop working (they expire after three days anyway).
--  4. create_wishlist_share_token minted tokens for any wishlist id. Only the owner may share
--     a non-public list now; anyone who can see a public list may still share it.
--     get_wishlist_items_by_share_token no longer returns reserved_by; status still says
--     whether an item is taken.
--  5. profiles were readable by anon. Signed-in users only now; signed-out share pages read
--     the wishlist through the share-token RPCs, which never touch profiles.
--  6. search_profiles_by_nickname treated % and _ in the query as wildcards, so '%' listed
--     everyone. They match literally now.
--  7. Editors could change a wishlist's visibility_type. Only the owner may now.
--  8. item_vote rows were readable by every signed-in user and anyone could vote on any item.
--     Votes are visible and castable only on items the caller can see.
--  9. New profiles took their nickname and display name from the email's local part. They get
--     a generated nickname now. Existing profiles are untouched.
-- 10. The Discover feed reported missing or unparseable prices as 0. They are null now.
-- 11. Every public function was executable by anon. Only the share-token RPCs and
--     is_name_blocked are now, functions created later are not by default, and helpers only
--     cron or other definer functions call are no longer executable by signed-in users.

-- 1. Upcoming events ------------------------------------------------------------------------

-- p_user_id is ignored; it stays so existing clients keep calling the same signature.
create or replace function public.get_friends_upcoming_wishlists(p_user_id uuid)
returns table(friend_name text, wishlist_title text, event_date date, wishlist_id uuid, friend_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.nickname), ''), 'Friend') as friend_name,
    w.title as wishlist_title,
    w.event_date,
    w.id as wishlist_id,
    w.user_id as friend_id
  from public.wishlist w
  join public.friends f
    on (f.user_f = auth.uid() and f.user_s = w.user_id)
    or (f.user_s = auth.uid() and f.user_f = w.user_id)
  left join public.profiles p on p.id = w.user_id
  where w.event_date is not null
    and w.event_date >= current_date
    and w.visibility_type in (0, 1)
  order by w.event_date asc;
$$;

-- 2. Friend lists and requests --------------------------------------------------------------

-- p_user_id is ignored; it stays so existing clients keep calling the same signature.
create or replace function public.get_incoming_friend_requests_with_details(
  p_user_id uuid,
  p_skip integer default 0,
  p_take integer default 10
)
returns table(id uuid, sender_id uuid, receiver_id uuid, status smallint, created_at timestamptz,
  display_name text, nickname text, avatar_url text, mutual_friends_count bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  return query
  with incoming_requests as (
    select fr.id, fr.sender_id, fr.receiver_id, fr.status, fr.created_at
    from public.friend_requests fr
    where fr.receiver_id = v_user_id
      and fr.status = 0
    order by fr.created_at desc
    offset p_skip
    limit p_take
  ),
  my_all_friends as (
    select case when f.user_f = v_user_id then f.user_s else f.user_f end as friend_id
    from public.friends f
    where f.user_f = v_user_id or f.user_s = v_user_id
  ),
  mutual_friends as (
    select
      ir.sender_id,
      count(distinct case
        when f2.user_f = ir.sender_id then f2.user_s
        when f2.user_s = ir.sender_id then f2.user_f
      end) filter (
        where (f2.user_f = ir.sender_id and f2.user_s in (select maf.friend_id from my_all_friends maf))
           or (f2.user_s = ir.sender_id and f2.user_f in (select maf.friend_id from my_all_friends maf))
      ) as mutual_count
    from incoming_requests ir
    left join public.friends f2 on f2.user_f = ir.sender_id or f2.user_s = ir.sender_id
    group by ir.sender_id
  )
  select
    ir.id,
    ir.sender_id,
    ir.receiver_id,
    ir.status,
    ir.created_at,
    coalesce(p.display_name, 'Unknown') as display_name,
    p.nickname,
    p.avatar_url,
    coalesce(muf.mutual_count, 0) as mutual_friends_count
  from incoming_requests ir
  left join public.profiles p on p.id = ir.sender_id
  left join mutual_friends muf on muf.sender_id = ir.sender_id
  order by ir.created_at desc;
end;
$$;

-- p_user_id is ignored; it stays so existing clients keep calling the same signature.
create or replace function public.get_outgoing_friend_requests_with_details(
  p_user_id uuid,
  p_skip integer default 0,
  p_take integer default 10
)
returns table(id uuid, sender_id uuid, receiver_id uuid, status smallint, created_at timestamptz,
  display_name text, nickname text, avatar_url text, mutual_friends_count bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  return query
  with outgoing_requests as (
    select fr.id, fr.sender_id, fr.receiver_id, fr.status, fr.created_at
    from public.friend_requests fr
    where fr.sender_id = v_user_id
      and fr.status = 0
    order by fr.created_at desc
    offset p_skip
    limit p_take
  ),
  my_all_friends as (
    select case when f.user_f = v_user_id then f.user_s else f.user_f end as friend_id
    from public.friends f
    where f.user_f = v_user_id or f.user_s = v_user_id
  ),
  mutual_friends as (
    select
      orq.receiver_id,
      count(distinct case
        when f2.user_f = orq.receiver_id then f2.user_s
        when f2.user_s = orq.receiver_id then f2.user_f
      end) filter (
        where (f2.user_f = orq.receiver_id and f2.user_s in (select maf.friend_id from my_all_friends maf))
           or (f2.user_s = orq.receiver_id and f2.user_f in (select maf.friend_id from my_all_friends maf))
      ) as mutual_count
    from outgoing_requests orq
    left join public.friends f2 on f2.user_f = orq.receiver_id or f2.user_s = orq.receiver_id
    group by orq.receiver_id
  )
  select
    orq.id,
    orq.sender_id,
    orq.receiver_id,
    orq.status,
    orq.created_at,
    coalesce(p.display_name, 'Unknown') as display_name,
    p.nickname,
    p.avatar_url,
    coalesce(muf.mutual_count, 0) as mutual_friends_count
  from outgoing_requests orq
  left join public.profiles p on p.id = orq.receiver_id
  left join mutual_friends muf on muf.receiver_id = orq.receiver_id
  order by orq.created_at desc;
end;
$$;

-- p_user_id is ignored; no client passes it.
create or replace function public.get_friends(
  p_skip integer default 0,
  p_take integer default 10,
  p_user_id uuid default null,
  p_search text default null
)
returns table(id uuid, user_f uuid, user_s uuid, created_at timestamptz, friend_id uuid,
  display_name text, nickname text, avatar_url text, wishlists_count bigint,
  mutual_friends_count bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  return query
  with my_all_friends as (
    select case when f.user_f = v_user_id then f.user_s else f.user_f end as friend_id
    from public.friends f
    where f.user_f = v_user_id or f.user_s = v_user_id
  ),
  filtered_friends as (
    select
      f.id,
      f.user_f,
      f.user_s,
      f.created_at,
      case when f.user_f = v_user_id then f.user_s else f.user_f end as friend_id
    from public.friends f
    join public.profiles p
      on p.id = case when f.user_f = v_user_id then f.user_s else f.user_f end
    where (f.user_f = v_user_id or f.user_s = v_user_id)
      and (
        p_search is null
        or btrim(p_search) = ''
        or p.nickname ilike '%' || btrim(p_search) || '%'
      )
    order by f.created_at desc
    offset p_skip
    limit p_take
  ),
  friend_wishlists as (
    select w.user_id, count(*)::bigint as wishlists_count
    from public.wishlist w
    where w.user_id in (select ff.friend_id from filtered_friends ff)
    group by w.user_id
  ),
  mutual_friends as (
    select
      ff.friend_id,
      count(distinct case
        when f2.user_f = ff.friend_id then f2.user_s
        when f2.user_s = ff.friend_id then f2.user_f
      end) filter (
        where (f2.user_f = ff.friend_id and f2.user_s in (select maf.friend_id from my_all_friends maf))
           or (f2.user_s = ff.friend_id and f2.user_f in (select maf.friend_id from my_all_friends maf))
      )::bigint as mutual_count
    from filtered_friends ff
    left join public.friends f2 on f2.user_f = ff.friend_id or f2.user_s = ff.friend_id
    group by ff.friend_id
  )
  select
    ff.id,
    ff.user_f,
    ff.user_s,
    ff.created_at,
    ff.friend_id,
    coalesce(p.display_name, 'Unknown') as display_name,
    coalesce(p.nickname, '') as nickname,
    coalesce(p.avatar_url, '') as avatar_url,
    coalesce(fw.wishlists_count, 0)::bigint as wishlists_count,
    coalesce(mf.mutual_count, 0)::bigint as mutual_friends_count
  from filtered_friends ff
  left join public.profiles p on p.id = ff.friend_id
  left join friend_wishlists fw on fw.user_id = ff.friend_id
  left join mutual_friends mf on mf.friend_id = ff.friend_id
  order by ff.created_at desc;
end;
$$;

-- 3. Share-token key ------------------------------------------------------------------------

create table if not exists private.wishlist_share_secret (
  secret text not null
);
alter table private.wishlist_share_secret enable row level security;
revoke all on table private.wishlist_share_secret from public, anon, authenticated, service_role;

insert into private.wishlist_share_secret (secret)
select encode(extensions.gen_random_bytes(16), 'hex')
where not exists (select 1 from private.wishlist_share_secret);

create or replace function public.get_wishlist_token_secret()
returns text
language sql
stable
set search_path = ''
as $$
  select secret from private.wishlist_share_secret limit 1;
$$;

-- Only the token functions, which run as the owner, call it.
revoke all on function public.get_wishlist_token_secret() from public, anon, authenticated, service_role;

-- 4. Creating and reading share tokens ------------------------------------------------------

-- A token shows the list to anyone holding it, so sharing a non-public list is the owner's call,
-- like changing its visibility.
create or replace function public.create_wishlist_share_token(p_wishlist_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_visibility_type integer;
  v_iv bytea;
  v_payload jsonb;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select w.user_id, w.visibility_type
  into v_owner_id, v_visibility_type
  from public.wishlist w
  where w.id = p_wishlist_id;

  if v_owner_id is null
    or not public.can_view_wishlist_for_user(p_wishlist_id, v_owner_id, v_visibility_type, v_user_id)
  then
    raise exception 'Wishlist not found';
  end if;

  if v_owner_id <> v_user_id and v_visibility_type <> 0 then
    raise exception 'Only the owner can share this wishlist';
  end if;

  v_iv := gen_random_bytes(16);
  v_payload := jsonb_build_object('wid', p_wishlist_id::text, 'exp', now() + interval '3 days');

  return public.base64url_encode(
    v_iv || encrypt_iv(
      convert_to(v_payload::text, 'utf8'),
      convert_to(public.get_wishlist_token_secret(), 'utf8'),
      v_iv,
      'aes'
    )
  );
end;
$$;

-- It ran with its caller's search_path, so pgcrypto went missing under any caller that pins one.
alter function public.verify_wishlist_share_token(text) set search_path = public, extensions;

-- Same as before except reserved_by, which is always null: anyone holding the link may read
-- this, and status already says whether an item is reserved or bought.
create or replace function public.get_wishlist_items_by_share_token(
  p_token text,
  p_skip integer default 0,
  p_take integer default 50
)
returns table(id uuid, wishlist_id uuid, name text, description text, price text, url text,
  created_at timestamptz, status smallint, reserved_by uuid, image_url text,
  discount_price text, has_discount boolean, discount_end_date text, currency text,
  additional_links jsonb, priority_id uuid, priority_name text, color_index smallint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_wishlist_id uuid := public.verify_wishlist_share_token(p_token);
begin
  if v_wishlist_id is null then
    raise exception 'Invalid or expired token';
  end if;

  return query
  select
    i.id, i.wishlist_id, i.name, i.description, i.price, i.url,
    i.created_at, i.status, null::uuid, i.image_url,
    i.discount_price, i.has_discount, i.discount_end_date, i.currency,
    i.additional_links, i.priority_id, ip.name as priority_name, i.color_index
  from public.item i
  left join public.item_priorities ip on ip.id = i.priority_id
  where i.wishlist_id = v_wishlist_id
  order by
    case
      when i.status = 2 then 3
      when i.status = 1 then 2
      when i.priority_id is null then 1
      else 0
    end asc,
    ip.sort_order desc nulls last,
    i.created_at desc
  offset p_skip
  limit p_take;
end;
$$;

-- 5. Profiles -------------------------------------------------------------------------------

drop policy if exists "Profiles are viewable by everyone" on public.profiles;
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
on public.profiles
for select
to authenticated
using (true);

-- Signed-out callers never read wishlists or items directly; the share page goes through the
-- share-token RPCs. Scoping these to authenticated lets anon lose can_view_wishlist_for_user.
alter policy "wishlist_select_accessible_v3" on public.wishlist to authenticated;
alter policy "Item: select if wishlist accessible" on public.item to authenticated;

-- 6. Nickname search ------------------------------------------------------------------------

create or replace function public.search_profiles_by_nickname(
  p_query text,
  p_skip integer default 0,
  p_take integer default 20
)
returns table(id uuid, nickname text, display_name text, avatar_url text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_current_user_id uuid := auth.uid();
  -- The query is a literal prefix: escape LIKE's own wildcards and its escape character.
  v_prefix text := replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_');
begin
  if v_current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if v_prefix is null or v_prefix = '' then
    return;
  end if;

  return query
  select p.id, p.nickname, p.display_name, p.avatar_url
  from public.profiles p
  where p.nickname ilike v_prefix || '%'
    and p.id <> v_current_user_id
    and not public.is_user_blocked(v_current_user_id, p.id)
    and not exists (
      select 1 from public.friends f
      where (f.user_f = v_current_user_id and f.user_s = p.id)
         or (f.user_f = p.id and f.user_s = v_current_user_id)
    )
    and p.id not in (
      select fr.receiver_id from public.friend_requests fr where fr.sender_id = v_current_user_id
      union
      select fr.sender_id from public.friend_requests fr where fr.receiver_id = v_current_user_id
    )
  order by p.nickname
  offset p_skip
  limit p_take;
end;
$$;

-- 7. Wishlist visibility --------------------------------------------------------------------

-- Editors may update a list's other fields. auth.uid() is null for service role and cron.
create or replace function private.keep_wishlist_visibility()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.visibility_type is distinct from old.visibility_type
    and auth.uid() is distinct from old.user_id
    and auth.uid() is not null
  then
    raise exception 'Only the owner can change a wishlist''s visibility';
  end if;
  return new;
end;
$$;

revoke all on function private.keep_wishlist_visibility() from public, anon, authenticated;

drop trigger if exists keep_wishlist_visibility on public.wishlist;
create trigger keep_wishlist_visibility
  before update of visibility_type on public.wishlist
  for each row execute function private.keep_wishlist_visibility();

-- 8. Item votes -----------------------------------------------------------------------------

-- 20260501130000 dropped this table, but the apps and MCP read and write it and it exists on
-- the live projects. Same shape as 20260413120000.
create table if not exists public.item_vote (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.item(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint item_vote_item_id_user_id_key unique (item_id, user_id)
);
create index if not exists idx_item_vote_item on public.item_vote using btree (item_id);
create index if not exists idx_item_vote_user on public.item_vote using btree (user_id);
alter table public.item_vote enable row level security;
revoke all on table public.item_vote from anon;
grant select, insert, delete on table public.item_vote to authenticated;

-- The item subqueries run under item's own SELECT policy, so they match only items the caller
-- can see. The apps count every vote on those items and mark the caller's own.
drop policy if exists "Anyone authenticated can read votes" on public.item_vote;
drop policy if exists "item_vote_select_visible_items" on public.item_vote;
create policy "item_vote_select_visible_items"
on public.item_vote
for select
to authenticated
using (exists (select 1 from public.item i where i.id = item_vote.item_id));

drop policy if exists "Users can insert own vote" on public.item_vote;
drop policy if exists "item_vote_insert_own_on_visible_items" on public.item_vote;
create policy "item_vote_insert_own_on_visible_items"
on public.item_vote
for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (select 1 from public.item i where i.id = item_vote.item_id)
);

drop policy if exists "Users can delete own vote" on public.item_vote;
drop policy if exists "item_vote_delete_own" on public.item_vote;
create policy "item_vote_delete_own"
on public.item_vote
for delete
to authenticated
using (user_id = auth.uid());

-- 9. Default nickname -----------------------------------------------------------------------

-- A nickname from signup metadata wins when it is allowed and free; otherwise 'user' plus
-- eight random hex digits, retried until it is allowed and free.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requested text := nullif(btrim(new.raw_user_meta_data->>'nickname'), '');
  v_nickname text;
  v_display_name text;
begin
  if v_requested is not null
    and length(v_requested) >= 3
    and not public.is_name_blocked(v_requested)
    and not exists (select 1 from public.profiles where nickname = v_requested)
  then
    v_nickname := v_requested;
  end if;

  loop
    if v_nickname is null then
      v_nickname := 'user' || substr(md5(gen_random_uuid()::text), 1, 8);
      continue when public.is_name_blocked(v_nickname);
    end if;

    v_display_name := coalesce(
      nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      v_nickname
    );
    if public.is_name_blocked(v_display_name) then
      v_display_name := v_nickname;
    end if;

    begin
      insert into public.profiles (id, display_name, nickname)
      values (new.id, v_display_name, v_nickname);
      return new;
    exception
      when unique_violation then
        if not exists (select 1 from public.profiles where nickname = v_nickname) then
          raise;
        end if;
        v_nickname := null;
    end;
  end loop;
end;
$$;

-- 10. Discover prices -----------------------------------------------------------------------

-- Same as 20260823190000 except that price and discount_price are null when missing or not a
-- plain number, so the apps show no price instead of 0.

create or replace function public.get_friends_wishlists_discover(
  p_skip integer default 0,
  p_take integer default 20,
  p_search text default null::text,
  p_sort text default 'default'::text,
  p_priorities uuid[] default null::uuid[],
  p_price_min numeric default null::numeric,
  p_price_max numeric default null::numeric,
  p_display_currency text default 'USD'::text
) returns table(
  id uuid,
  owner text,
  username text,
  avatar_url text,
  wishlist text,
  wishlist_id uuid,
  friend_id uuid,
  items jsonb
)
language plpgsql
security definer
set search_path to 'public'
as $_$
declare
  v_current_user_id uuid;
  v_search text;
  v_display_rate numeric;
begin
  v_current_user_id := auth.uid();

  if v_current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  v_search := nullif(btrim(p_search), '');

  select coalesce(er.rate, 1) into v_display_rate
  from public.exchange_rates er
  where er.base_currency = 'USD'
    and er.target_currency = upper(coalesce(p_display_currency, 'USD'))
  limit 1;

  if v_display_rate is null then
    v_display_rate := 1;
  end if;

  return query
  with user_friends as (
    select case when f.user_f = v_current_user_id then f.user_s else f.user_f end as friend_id
    from public.friends f
    where f.user_f = v_current_user_id or f.user_s = v_current_user_id
  ),
  wishlist_items as (
    select
      i.wishlist_id,
      jsonb_agg(
        jsonb_build_object(
          'id', i.id::text,
          'title', i.name,
          'description', i.description,
          'color_index', i.color_index,
          'price', case when i.price is not null and i.price ~ '^[0-9]+\.?[0-9]*$' then i.price::numeric else null end,
          'discount_price', case when i.discount_price is not null and i.discount_price ~ '^[0-9]+\.?[0-9]*$' then i.discount_price::numeric else null end,
          'url', coalesce(i.url, ''),
          'store', case
            when i.url is not null and i.url != '' then coalesce(nullif(regexp_replace(regexp_replace(i.url, '^https?://(www\.)?', '', 'i'), '/.*$', ''), ''), 'Store')
            else 'Store'
          end,
          'image', coalesce(i.image_url, ''),
          'currency', coalesce(i.currency, null),
          'priority', ip.name,
          'priority_id', i.priority_id,
          'additional_links', i.additional_links,
          'status', i.status,
          'reservedBy', i.reserved_by,
          'reservedByName', case
            when i.reserved_by is null then null
            else coalesce(rp.display_name, rp.nickname, 'Unknown user')
          end
        )
        order by
          case when coalesce(p_sort, 'default') in ('default', 'newest') and i.priority_id = '11111111-0000-0000-0000-000000000011'::uuid then 0 else 1 end,
          i.created_at desc
      ) filter (where i.id is not null) as items
    from public.item i
    left join public.item_priorities ip on ip.id = i.priority_id
    left join public.profiles rp on rp.id = i.reserved_by
    left join public.exchange_rates er_item
      on er_item.base_currency = 'USD'
     and er_item.target_currency = upper(coalesce(i.currency, 'USD'))
    where i.status = 0
      and (p_priorities is null or i.priority_id = any(p_priorities))
      and (p_price_min is null or (i.price is not null and i.price ~ '^[0-9]+\.?[0-9]*$' and i.price::numeric / coalesce(er_item.rate, 1) * v_display_rate >= p_price_min))
      and (p_price_max is null or (i.price is not null and i.price ~ '^[0-9]+\.?[0-9]*$' and i.price::numeric / coalesce(er_item.rate, 1) * v_display_rate <= p_price_max))
    group by i.wishlist_id
  )
  select
    w.id,
    coalesce(p.display_name, p.nickname, 'Unknown User') as owner,
    coalesce(p.nickname, '') as username,
    coalesce(p.avatar_url, '') as avatar_url,
    w.title as wishlist,
    w.id as wishlist_id,
    uf.friend_id,
    coalesce(wi.items, '[]'::jsonb) as items
  from public.wishlist w
  inner join user_friends uf on uf.friend_id = w.user_id
  inner join public.profiles p on p.id = w.user_id
  left join wishlist_items wi on wi.wishlist_id = w.id
  where public.can_view_wishlist_for_user(w.id, w.user_id, w.visibility_type, v_current_user_id)
    and wi.items is not null
    and (v_search is null or w.title ilike '%' || v_search || '%')
  order by
    case p_sort when 'owner-asc' then coalesce(p.display_name, p.nickname, '') else null end asc nulls last,
    case p_sort when 'owner-desc' then coalesce(p.display_name, p.nickname, '') else null end desc nulls last,
    case when p_sort not in ('owner-asc', 'owner-desc') then w.created_at else null end desc nulls last
  offset p_skip
  limit p_take;
end;
$_$;

create or replace function public.get_friends_wishlists_discover_all(
  p_skip integer default 0,
  p_take integer default 20,
  p_search text default null::text,
  p_sort text default 'default'::text,
  p_priorities uuid[] default null::uuid[],
  p_price_min numeric default null::numeric,
  p_price_max numeric default null::numeric,
  p_display_currency text default 'USD'::text
) returns table(
  id uuid,
  owner text,
  username text,
  avatar_url text,
  wishlist text,
  wishlist_id uuid,
  friend_id uuid,
  items jsonb
)
language plpgsql
security definer
set search_path to 'public'
as $_$
declare
  v_current_user_id uuid;
  v_search text;
  v_display_rate numeric;
begin
  v_current_user_id := auth.uid();

  if v_current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  v_search := nullif(btrim(p_search), '');

  select coalesce(er.rate, 1) into v_display_rate
  from public.exchange_rates er
  where er.base_currency = 'USD'
    and er.target_currency = upper(coalesce(p_display_currency, 'USD'))
  limit 1;

  if v_display_rate is null then
    v_display_rate := 1;
  end if;

  return query
  with user_friends as (
    select case when f.user_f = v_current_user_id then f.user_s else f.user_f end as friend_id
    from public.friends f
    where f.user_f = v_current_user_id or f.user_s = v_current_user_id
  ),
  wishlist_items as (
    select
      i.wishlist_id,
      jsonb_agg(
        jsonb_build_object(
          'id', i.id::text,
          'title', i.name,
          'description', i.description,
          'color_index', i.color_index,
          'price', case when i.price is not null and i.price ~ '^[0-9]+\.?[0-9]*$' then i.price::numeric else null end,
          'discount_price', case when i.discount_price is not null and i.discount_price ~ '^[0-9]+\.?[0-9]*$' then i.discount_price::numeric else null end,
          'url', coalesce(i.url, ''),
          'store', case
            when i.url is not null and i.url != '' then coalesce(nullif(regexp_replace(regexp_replace(i.url, '^https?://(www\.)?', '', 'i'), '/.*$', ''), ''), 'Store')
            else 'Store'
          end,
          'image', coalesce(i.image_url, ''),
          'currency', i.currency,
          'priority', ip.name,
          'priority_id', i.priority_id,
          'additional_links', i.additional_links,
          'status', i.status,
          'reservedBy', i.reserved_by,
          'reservedByName', case
            when i.reserved_by is null then null
            else coalesce(rp.display_name, rp.nickname, 'Unknown user')
          end
        )
        order by
          case when coalesce(p_sort, 'default') in ('default', 'newest') and i.priority_id = '11111111-0000-0000-0000-000000000011'::uuid then 0 else 1 end,
          i.created_at desc
      ) filter (where i.id is not null) as items
    from public.item i
    left join public.item_priorities ip on ip.id = i.priority_id
    left join public.profiles rp on rp.id = i.reserved_by
    left join public.exchange_rates er_item
      on er_item.base_currency = 'USD'
     and er_item.target_currency = upper(coalesce(i.currency, 'USD'))
    where (p_priorities is null or i.priority_id = any(p_priorities))
      and (p_price_min is null or (i.price is not null and i.price ~ '^[0-9]+\.?[0-9]*$' and i.price::numeric / coalesce(er_item.rate, 1) * v_display_rate >= p_price_min))
      and (p_price_max is null or (i.price is not null and i.price ~ '^[0-9]+\.?[0-9]*$' and i.price::numeric / coalesce(er_item.rate, 1) * v_display_rate <= p_price_max))
    group by i.wishlist_id
  )
  select
    w.id,
    coalesce(p.display_name, p.nickname, 'Unknown User') as owner,
    coalesce(p.nickname, '') as username,
    coalesce(p.avatar_url, '') as avatar_url,
    w.title as wishlist,
    w.id as wishlist_id,
    uf.friend_id,
    coalesce(wi.items, '[]'::jsonb) as items
  from public.wishlist w
  inner join user_friends uf on uf.friend_id = w.user_id
  inner join public.profiles p on p.id = w.user_id
  left join wishlist_items wi on wi.wishlist_id = w.id
  where public.can_view_wishlist_for_user(w.id, w.user_id, w.visibility_type, v_current_user_id)
    and wi.items is not null
    and (v_search is null or w.title ilike '%' || v_search || '%')
  order by
    case p_sort when 'owner-asc' then coalesce(p.display_name, p.nickname, '') else null end asc nulls last,
    case p_sort when 'owner-desc' then coalesce(p.display_name, p.nickname, '') else null end desc nulls last,
    case when p_sort not in ('owner-asc', 'owner-desc') then w.created_at else null end desc nulls last
  offset p_skip
  limit p_take;
end;
$_$;


-- 11. Who may execute what ------------------------------------------------------------------

-- Cron and other definer functions call these; nobody else needs them. is_email_password_user
-- has no caller and answers whether an email has an account.
revoke all on function public.check_upcoming_events() from public, anon, authenticated;
revoke all on function public.notify_friends_about_upcoming_event(uuid, text) from public, anon, authenticated;
revoke all on function public.notify_friends_about_new_wishlist(uuid) from public, anon, authenticated;
revoke all on function public.validate_friend_group_members(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.is_email_password_user(text) from public, anon, authenticated;

-- Signed-out visitors only open share links. Every other function loses anon (and the PUBLIC
-- grant anon inherits); signed-in users and the service role keep what they had.
do $$
declare
  r record;
begin
  for r in
    select
      p.oid::regprocedure as fn,
      has_function_privilege('authenticated', p.oid, 'execute') as for_authenticated,
      has_function_privilege('service_role', p.oid, 'execute') as for_service_role
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in (
        'verify_wishlist_share_token',
        'get_wishlist_by_share_token',
        'get_wishlist_items_by_share_token',
        'is_name_blocked'
      )
      -- pg_trgm and other extension functions.
      and not exists (
        select 1 from pg_depend d
        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
  loop
    execute format('revoke execute on function %s from public, anon', r.fn);
    if r.for_authenticated then
      execute format('grant execute on function %s to authenticated', r.fn);
    end if;
    if r.for_service_role then
      execute format('grant execute on function %s to service_role', r.fn);
    end if;
  end loop;
end $$;

-- Functions created in public after this need an explicit grant to be callable signed out.
-- Limited to public: private.* helpers that RLS policies call rely on the PUBLIC default.
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public revoke execute on functions from public;
