-- Close row level security holes that let a signed-in user act on rows that are not theirs.
--
-- 1. Friend requests: the receiver could rewrite sender_id before accepting, and
--    accept_friend_request befriends whoever sender_id names, even a user who blocked them.
--    Every client accepts, rejects and cancels through RPCs or DELETE, so direct UPDATE goes.
-- 2. Items: any viewer could UPDATE every column (name, url, status, reserved_by). Only the
--    owner and editors (access_type 1) may update directly now; reserving and buying go
--    through the toggle RPCs, which are SECURITY DEFINER.
-- 3. Secret Santa participants: everyone could read every draw result and insert anyone into
--    any event with any receiver. Rows are now visible to their user and the event owner, and
--    users insert only themselves, unmatched, before the draw. Members still see the member
--    list through get_secret_santa_details and list_secret_santa_events, which now run as
--    definer and check membership themselves.
-- 4. toggle_item_reservation let anyone reserve an item someone else had bought.
-- 5. Items: any wishlist_access row allowed INSERT, viewers included. Editors only now.
-- 6. Wishlists: an editor could set user_id to themselves. The owner can no longer change.
-- 7. wishlist_access: every share grant was readable by everyone. Grantees see their own
--    grants and owners see their list's grants. can_view_wishlist_for_user is a definer, so
--    visibility checks still see every grant.
-- 8. get_unread_notifications_count trusted its p_user_id. It counts the caller's now; the
--    parameter stays so clients keep working.

-- 1. Friend requests -----------------------------------------------------------------------

drop policy if exists "Friend requests: update by receiver" on public.friend_requests;

alter function public.accept_friend_request(uuid) set search_path = public;
alter function public.reject_friend_request(uuid) set search_path = public;

-- 2 and 5. Item writes ----------------------------------------------------------------------

drop policy if exists "Users can reserve friends items" on public.item;
drop policy if exists "item_update_by_wishlist_owner_or_editor" on public.item;
create policy "item_update_by_wishlist_owner_or_editor"
on public.item
for update
to authenticated
using (
  exists (
    select 1
    from public.wishlist w
    where w.id = item.wishlist_id
      and (
        w.user_id = auth.uid()
        or exists (
          select 1
          from public.wishlist_access wa
          where wa.wishlist_id = w.id
            and wa.granted_to_user_id = auth.uid()
            and wa.access_type = 1
        )
      )
  )
)
with check (
  exists (
    select 1
    from public.wishlist w
    where w.id = item.wishlist_id
      and (
        w.user_id = auth.uid()
        or exists (
          select 1
          from public.wishlist_access wa
          where wa.wishlist_id = w.id
            and wa.granted_to_user_id = auth.uid()
            and wa.access_type = 1
        )
      )
  )
);

drop policy if exists "item_insert_by_wishlist_owner_or_access" on public.item;
drop policy if exists "item_insert_by_wishlist_owner_or_editor" on public.item;
create policy "item_insert_by_wishlist_owner_or_editor"
on public.item
for insert
to authenticated
with check (
  exists (
    select 1
    from public.wishlist w
    where w.id = item.wishlist_id
      and w.user_id = auth.uid()
  )
  or exists (
    select 1
    from public.wishlist_access wa
    where wa.wishlist_id = item.wishlist_id
      and wa.granted_to_user_id = auth.uid()
      and wa.access_type = 1
  )
);

-- 3. Secret Santa participants --------------------------------------------------------------

-- Policies on secret_santa_participants cannot query secret_santa under RLS: its SELECT
-- policy queries secret_santa_participants back, which Postgres rejects as recursion.
create or replace function private.secret_santa_owner(p_event_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select owner_id from public.secret_santa where id = p_event_id;
$$;

create or replace function private.secret_santa_is_open(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select not is_started from public.secret_santa where id = p_event_id), false);
$$;

revoke all on function private.secret_santa_owner(uuid) from public, anon;
revoke all on function private.secret_santa_is_open(uuid) from public, anon;
grant execute on function private.secret_santa_owner(uuid) to authenticated;
grant execute on function private.secret_santa_is_open(uuid) to authenticated;

drop policy if exists "ss_participants_select_all_authenticated" on public.secret_santa_participants;
drop policy if exists "ss_participants_select_self_or_event_owner" on public.secret_santa_participants;
create policy "ss_participants_select_self_or_event_owner"
on public.secret_santa_participants
for select
to authenticated
using (
  user_id = auth.uid()
  or private.secret_santa_owner(event_id) = auth.uid()
);

-- Joining by link inserts the caller's own row; the event id in the link is the secret.
drop policy if exists "ss_participants_insert_owner_only" on public.secret_santa_participants;
drop policy if exists "ss_participants_insert_self_before_draw" on public.secret_santa_participants;
create policy "ss_participants_insert_self_before_draw"
on public.secret_santa_participants
for insert
to authenticated
with check (
  user_id = auth.uid()
  and receiver_id is null
  and private.secret_santa_is_open(event_id)
);

-- Same result as before for the owner and members: every member's profile, pending invites
-- the caller may see (all for the owner, their own otherwise), and only the caller's match.
create or replace function public.get_secret_santa_details(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  select jsonb_build_object(
    'id', ss.id,
    'name', ss.name,
    'event_date', ss.event_date,
    'budget', ss.budget,
    'currency', ss.currency,
    'image_url', ss.image_url,
    'owner_id', ss.owner_id,
    'is_started', ss.is_started,
    'participants',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'nickname', p.nickname,
            'display_name', p.display_name,
            'avatar_url', p.avatar_url
          )
          order by p.display_name, p.nickname
        )
        from public.secret_santa_participants ssp
        join public.profiles p on p.id = ssp.user_id
        where ssp.event_id = ss.id
      ),
      '[]'::jsonb
    ),
    'pending_invites',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'invite_id', ssi.id,
            'id', p.id,
            'nickname', p.nickname,
            'display_name', p.display_name,
            'avatar_url', p.avatar_url
          )
          order by p.display_name, p.nickname
        )
        from public.secret_santa_invites ssi
        join public.profiles p on p.id = ssi.receiver_id
        where ssi.event_id = ss.id
          and ssi.status = 0
          and (ss.owner_id = v_user_id or ssi.receiver_id = v_user_id)
      ),
      '[]'::jsonb
    ),
    'my_receiver',
    (
      select jsonb_build_object(
        'id', p.id,
        'nickname', p.nickname,
        'display_name', p.display_name,
        'avatar_url', p.avatar_url
      )
      from public.secret_santa_participants ssp
      join public.profiles p on p.id = ssp.receiver_id
      where ssp.event_id = ss.id
        and ssp.user_id = v_user_id
        and ssp.receiver_id is not null
      limit 1
    )
  )
  into v_result
  from public.secret_santa ss
  where ss.id = p_event_id
    and (
      ss.owner_id = v_user_id
      or exists (
        select 1
        from public.secret_santa_participants ssp
        where ssp.event_id = ss.id
          and ssp.user_id = v_user_id
      )
    );

  if v_result is null then
    raise exception 'Secret Santa event not found';
  end if;

  return v_result;
end;
$$;

-- Its WHERE already limits events to ones the caller owns or joined; as definer it counts
-- every member instead of only the rows the caller can read.
alter function public.list_secret_santa_events(text, integer, integer)
  security definer
  set search_path = public;

-- 4. Reserving a bought item ----------------------------------------------------------------

-- Same as 20260823180000 except the status 2 branch: only the buyer may move a bought item,
-- and for them toggling reservation still turns it back into their reservation.
create or replace function public.toggle_item_reservation_for_current_user(
  p_item_id uuid,
  p_notify_owner boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_current_user_id uuid;
  v_item_owner_id uuid;
  v_current_status smallint;
  v_reserved_by uuid;
  v_wishlist_id uuid;
  v_visibility_type integer;
  v_result jsonb;
begin
  v_current_user_id := auth.uid();

  if v_current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select
    i.status,
    i.reserved_by,
    w.id,
    w.user_id,
    w.visibility_type
  into
    v_current_status,
    v_reserved_by,
    v_wishlist_id,
    v_item_owner_id,
    v_visibility_type
  from public.item i
  inner join public.wishlist w on w.id = i.wishlist_id
  where i.id = p_item_id;

  if v_item_owner_id is null then
    raise exception 'Item not found';
  end if;

  if not public.can_view_wishlist_for_user(
    v_wishlist_id,
    v_item_owner_id,
    v_visibility_type,
    v_current_user_id
  ) then
    if v_visibility_type = 2 then
      raise exception 'Cannot access private wishlist';
    elsif v_visibility_type = 1 then
      raise exception 'Not friends with item owner';
    else
      raise exception 'Cannot access wishlist';
    end if;
  end if;

  if v_current_status = 1 and v_reserved_by = v_current_user_id then
    update public.item
    set status = 0,
        reserved_by = null
    where id = p_item_id;
  elsif v_current_status = 1 then
    raise exception 'Item already reserved by another user';
  elsif v_current_status = 2 and v_reserved_by is distinct from v_current_user_id then
    raise exception 'Item already marked as bought by another user';
  else
    update public.item
    set status = 1,
        reserved_by = v_current_user_id
    where id = p_item_id;
    -- Notification is created by the client (localized) via create_notification().
  end if;

  select jsonb_build_object(
    'id', i.id,
    'name', i.name,
    'description', i.description,
    'price', i.price,
    'priority_id', i.priority_id,
    'priority_name', ip.name,
    'url', i.url,
    'status', i.status,
    'reserved_by', i.reserved_by,
    'image_url', i.image_url,
    'wishlist_id', i.wishlist_id,
    'owner_id', v_item_owner_id,
    'created_at', i.created_at,
    'is_reserved', i.status = 1,
    'is_reserved_by_me', i.reserved_by = v_current_user_id
  )
  into v_result
  from public.item i
  left join public.item_priorities ip on ip.id = i.priority_id
  where i.id = p_item_id;

  return v_result;
end;
$$;

-- 6. Wishlist owner -------------------------------------------------------------------------

create or replace function private.keep_wishlist_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'A wishlist''s owner cannot be changed';
  end if;
  return new;
end;
$$;

revoke all on function private.keep_wishlist_owner() from public, anon, authenticated;

drop trigger if exists keep_wishlist_owner on public.wishlist;
create trigger keep_wishlist_owner
  before update of user_id on public.wishlist
  for each row execute function private.keep_wishlist_owner();

-- 7. Share grants ---------------------------------------------------------------------------

drop policy if exists "wishlist_access_select_all_authenticated" on public.wishlist_access;
drop policy if exists "wishlist_access_select_grantee_or_owner" on public.wishlist_access;
create policy "wishlist_access_select_grantee_or_owner"
on public.wishlist_access
for select
to authenticated
using (
  granted_to_user_id = auth.uid()
  or exists (
    select 1
    from public.wishlist w
    where w.id = wishlist_access.wishlist_id
      and w.user_id = auth.uid()
  )
);

-- 8. Unread count ---------------------------------------------------------------------------

-- p_user_id is ignored; it stays so existing clients keep calling the same signature.
create or replace function public.get_unread_notifications_count(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.notifications
  where receiver_id = auth.uid()
    and is_read = false;
$$;
