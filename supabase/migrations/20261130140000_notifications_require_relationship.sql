-- create_notification delivers a notification only when the sender really has the relationship
-- it reports: an invite they sent, a started event they own, an item they reserved or bought,
-- a friend request or friendship, a wishlist they shared, or a group they own. Otherwise any
-- signed-in user could push any text to any user. Each sender also gets at most one notification
-- per (receiver, type, entity) every 10 minutes, so a real relationship cannot become a flood.
--
-- A decline leaves no friend request behind, so clients now send friend_declined before they
-- call reject_friend_request, while the pending request still proves the link.
--
-- The rest of the body is the 20261130120000 version: spoiler gate, opt-outs, group and access
-- dedupe.

create or replace function public.create_notification(
  p_receiver_id uuid,
  p_type smallint,
  p_icon_type smallint,
  p_text text,
  p_entity_id uuid default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_sender_id uuid := auth.uid();
  v_notify boolean;
  v_friends boolean;
begin
  if v_sender_id is null then
    raise exception 'Not authenticated';
  end if;

  -- no self-notifications
  if p_receiver_id is null or p_receiver_id = v_sender_id then
    return;
  end if;

  if p_text is null or btrim(p_text) = '' then
    return;
  end if;

  v_friends := exists (
    select 1 from public.friends f
    where (f.user_f = v_sender_id and f.user_s = p_receiver_id)
       or (f.user_f = p_receiver_id and f.user_s = v_sender_id)
  );

  if not coalesce(case p_type
    when 0 then exists (
      select 1 from public.secret_santa_invites i
      where i.id = p_entity_id
        and i.sender_id = v_sender_id
        and i.receiver_id = p_receiver_id
    )
    when 9 then exists (
      select 1
      from public.secret_santa e
      join public.secret_santa_participants p on p.event_id = e.id
      where e.id = p_entity_id
        and e.owner_id = v_sender_id
        and e.is_started
        and p.user_id = p_receiver_id
    )
    when 1 then exists (
      select 1
      from public.wishlist w
      join public.item i on i.wishlist_id = w.id
      where w.id = p_entity_id
        and w.user_id = p_receiver_id
        and i.reserved_by = v_sender_id
        and i.status = 1
    )
    when 3 then exists (
      select 1
      from public.wishlist w
      join public.item i on i.wishlist_id = w.id
      where w.id = p_entity_id
        and w.user_id = p_receiver_id
        and i.reserved_by = v_sender_id
        and i.status = 2
    )
    -- request (entity = sender), accepted and declined (no entity)
    when 2 then (p_entity_id is null or p_entity_id = v_sender_id)
      and (v_friends or exists (
        select 1 from public.friend_requests r
        where r.status = 0
          and ((r.sender_id = v_sender_id and r.receiver_id = p_receiver_id)
            or (r.sender_id = p_receiver_id and r.receiver_id = v_sender_id))
      ))
    when 4 then v_friends and exists (
      select 1 from public.wishlist w
      where w.id = p_entity_id
        and w.user_id = v_sender_id
        and w.visibility_type in (0, 1)
    )
    when 6 then exists (
      select 1
      from public.friend_groups g
      join public.friend_group_members m on m.group_id = g.id
      where g.id = p_entity_id
        and g.user_id = v_sender_id
        and m.user_id = p_receiver_id
    )
    when 7 then exists (
      select 1
      from public.wishlist w
      join public.wishlist_access a on a.wishlist_id = w.id
      where w.id = p_entity_id
        and w.user_id = v_sender_id
        and a.granted_to_user_id = p_receiver_id
    )
    else false
  end, false) then
    return;
  end if;

  if p_type in (1, 3) and not exists (
    select 1
    from public.user_settings s
    join public.user_subscriptions sub on sub.user_id = s.user_id
    where s.user_id = p_receiver_id
      and s.show_own_reservations
      and sub.plan = 'pro'
      and sub.is_active
  ) then
    return;
  end if;

  -- per-type recipient opt-out (defaults to true when the row/column is absent)
  v_notify := coalesce((
    select case p_type
      when 0 then coalesce(notify_secret_santa, true)
      when 9 then coalesce(notify_secret_santa, true)
      when 1 then coalesce(notify_reservations, true)
      when 2 then coalesce(notify_friend_requests, true)
      when 3 then coalesce(notify_reservations, true)
      when 4 then coalesce(notify_new_wishlists, true)
      when 6 then coalesce(notify_group_added, true)
      when 7 then coalesce(notify_wishlist_access, true)
      else true
    end
    from public.user_settings
    where user_id = p_receiver_id
  ), true);

  if v_notify is not true then
    return;
  end if;

  -- group-added and wishlist-access: once per (recipient, entity) from anyone;
  -- every other type: once per sender every 10 minutes
  if exists (
    select 1 from public.notifications n
    where n.receiver_id = p_receiver_id
      and n.type = p_type
      and n.entity_id is not distinct from p_entity_id
      and (
        p_type in (6, 7)
        or (n.sender_id = v_sender_id and n.created_at > now() - interval '10 minutes')
      )
  ) then
    return;
  end if;

  begin
    insert into public.notifications (
      sender_id, receiver_id, text, icon_type, type, entity_id, is_read
    )
    values (
      v_sender_id, p_receiver_id, p_text, p_icon_type, p_type, p_entity_id, false
    );
  exception when others then
    null;
  end;
end;
$$;

grant execute on function public.create_notification(uuid, smallint, smallint, text, uuid)
  to authenticated;
