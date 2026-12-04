-- Enforce the free plan's quotas and the owner's gift surprise in the database. Both were only
-- applied by the apps, so a direct REST call could exceed a quota or read who reserved a gift.

-- Plan quotas. These mirror FREE_LIMITS in packages/backend/types/subscription.ts and count what
-- the apps count: the acting user's own wishlists, the wishes already on the target wishlist, and
-- the Secret Santa events the user owns or has joined. A quota applies to a signed-in user who
-- is not Pro; trusted server code (service_role, migrations) has no user and is not limited.
-- Every refusal carries hint 'plan_limit' so the apps can open the paywall.

create function private.is_pro(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_subscriptions
    where user_id = p_user_id and plan = 'pro' and is_active
  );
$$;

create function private.check_wishlist_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.is_pro(auth.uid()) then return new; end if;
  -- Serialize this user's creates so two parallel inserts cannot both pass the count.
  perform pg_advisory_xact_lock(hashtext('wishlist_limit'), hashtext(auth.uid()::text));
  if (select count(*) from public.wishlist where user_id = auth.uid()) >= 5 then
    raise exception 'The free plan allows up to 5 wishlists. Upgrade to Wishlane Pro for more.'
      using hint = 'plan_limit';
  end if;
  return new;
end;
$$;

create trigger check_wishlist_limit before insert on public.wishlist
  for each row execute function private.check_wishlist_limit();

create function private.check_item_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.wishlist_id = old.wishlist_id then return new; end if;
  if auth.uid() is null or private.is_pro(auth.uid()) then return new; end if;
  -- The same wishlist lock as the star limit.
  perform 1 from public.wishlist where id = new.wishlist_id for update;
  -- An import retry skips rows it already brought over (on conflict do nothing), so a row
  -- that is already there must not count as a new wish.
  if tg_op = 'INSERT' and exists (
    select 1 from public.item where wishlist_id = new.wishlist_id and external_id = new.external_id
  ) then
    return new;
  end if;
  if (select count(*) from public.item where wishlist_id = new.wishlist_id) >= 10 then
    raise exception 'The free plan allows up to 10 wishes per wishlist. Upgrade to Wishlane Pro for more.'
      using hint = 'plan_limit';
  end if;
  return new;
end;
$$;

create trigger check_item_limit before insert or update of wishlist_id on public.item
  for each row execute function private.check_item_limit();

create function private.check_secret_santa_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.is_pro(auth.uid()) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('secret_santa_limit'), hashtext(auth.uid()::text));
  if exists (select 1 from public.secret_santa where owner_id = auth.uid())
    or exists (select 1 from public.secret_santa_participants where user_id = auth.uid())
  then
    raise exception 'The free plan includes 1 Secret Santa event, and you already have one. Upgrade to Wishlane Pro for more.'
      using hint = 'plan_limit';
  end if;
  return new;
end;
$$;

create trigger check_secret_santa_limit before insert on public.secret_santa
  for each row execute function private.check_secret_santa_limit();

-- Gift surprise. Shoppers, editors included, see whether a wish is taken and by whom, as the
-- apps show them. The owner sees it only for their own reservation, or with the Pro opt-in
-- that reservation notifications already require (20261130120000). Signed out there is no
-- owner to hide from, so share links keep showing availability.
create function private.can_see_gift_status(p_owner_id uuid, p_giver_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is distinct from p_owner_id
    or p_giver_id is not distinct from p_owner_id
    or (
      private.is_pro(p_owner_id)
      and exists (
        select 1 from public.user_settings
        where user_id = p_owner_id and show_own_reservations
      )
    );
$$;

revoke all on function private.is_pro(uuid), private.can_see_gift_status(uuid, uuid),
  private.check_wishlist_limit(), private.check_item_limit(), private.check_secret_santa_limit()
  from public, anon, authenticated;
-- A view checks EXECUTE on its functions as the querying user. The answer only concerns them.
grant execute on function private.can_see_gift_status(uuid, uuid) to authenticated;

-- Items as the signed-in user may read them: the item SELECT policy's access check, with the
-- gift status masked. It runs as its owner, so the barrier keeps caller filters from seeing
-- rows before the access check.
create view public.item_details with (security_barrier = true) as
select
  i.id, i.wishlist_id, i.name, i.description, i.price, i.url, i.created_at,
  case when gift.visible then i.status else 0::smallint end as status,
  case when gift.visible then i.reserved_by end as reserved_by,
  i.image_url, i.discount_price, i.has_discount, i.discount_end_date, i.currency,
  i.additional_links, i.priority_id, i.external_id, i.color_index
from public.item i
join public.wishlist w on w.id = i.wishlist_id
cross join lateral (select private.can_see_gift_status(w.user_id, i.reserved_by) as visible) gift
where public.can_view_wishlist_for_user(w.id, w.user_id, w.visibility_type, auth.uid());

revoke all on public.item_details from public, anon, authenticated;
grant select on public.item_details to authenticated, service_role;

-- The table no longer hands out gift status. Reads go through item_details or the RPCs below,
-- and only the reservation RPCs change it. Inserts keep table-wide access: the apps send
-- status 0 for a new wish.
revoke select, update on public.item from anon, authenticated;
grant select (
  id, wishlist_id, name, description, price, url, created_at, image_url, discount_price,
  has_discount, discount_end_date, currency, additional_links, priority_id, external_id, color_index
), update (
  id, wishlist_id, name, description, price, url, created_at, image_url, discount_price,
  has_discount, discount_end_date, currency, additional_links, priority_id, external_id, color_index
) on public.item to anon, authenticated;

-- RPCs that hand item status to its owner now mask it, before any filter, sort or count. The
-- reservation RPCs refuse an owner who cannot see the status, since success or failure would
-- reveal it.

CREATE OR REPLACE FUNCTION public.get_wishlist_items(p_wishlist_id uuid, p_skip integer DEFAULT 0, p_take integer DEFAULT 50, p_search text DEFAULT NULL::text, p_sort text DEFAULT 'newest'::text, p_statuses integer[] DEFAULT NULL::integer[], p_priorities uuid[] DEFAULT NULL::uuid[], p_price_min numeric DEFAULT NULL::numeric, p_price_max numeric DEFAULT NULL::numeric)
 RETURNS TABLE(id uuid, wishlist_id uuid, name text, description text, price text, url text, created_at timestamp with time zone, status smallint, reserved_by uuid, image_url text, discount_price text, has_discount boolean, discount_end_date text, currency text, additional_links jsonb, priority_id uuid, priority_name text, color_index smallint)
 LANGUAGE sql
 STABLE
AS $function$
  select
    i.id,
    i.wishlist_id,
    i.name,
    i.description,
    i.price,
    i.url,
    i.created_at,
    i.status,
    i.reserved_by,
    i.image_url,
    i.discount_price,
    i.has_discount,
    i.discount_end_date,
    i.currency,
    i.additional_links,
    i.priority_id,
    ip.name as priority_name,
    i.color_index
  from public.item_details i
  left join public.item_priorities ip on ip.id = i.priority_id
  where
    i.wishlist_id = p_wishlist_id
    and (
      p_search is null
      or p_search = ''
      or i.name ilike '%' || p_search || '%'
      or i.description ilike '%' || p_search || '%'
    )
    and (
      array_length(p_statuses, 1) is null
      or i.status = any(p_statuses)
    )
    and (
      array_length(p_priorities, 1) is null
      or i.priority_id = any(p_priorities)
    )
    and (
      p_price_min is null
      or coalesce(
        nullif(regexp_replace(coalesce(i.discount_price, i.price, '0'), '[^0-9.\-]', '', 'g'), ''),
        '0'
      )::numeric >= p_price_min
    )
    and (
      p_price_max is null
      or coalesce(
        nullif(regexp_replace(coalesce(i.discount_price, i.price, '0'), '[^0-9.\-]', '', 'g'), ''),
        '0'
      )::numeric <= p_price_max
    )
  order by
    case when coalesce(p_sort, 'newest') in ('default', 'newest') then
      case
        when i.status = 2 then 3
        when i.status = 1 then 2
        when i.priority_id is null then 1
        else 0
      end
    end asc nulls last,
    case when coalesce(p_sort, 'newest') in ('default', 'newest') then ip.sort_order end
      desc nulls last,
    case when p_sort = 'oldest'        then extract(epoch from i.created_at) end asc,
    case when p_sort = 'name-asc'      then i.name end asc,
    case when p_sort = 'name-desc'     then i.name end desc,
    case when p_sort = 'price-high'    then coalesce(
      nullif(regexp_replace(coalesce(i.discount_price, i.price, '0'), '[^0-9.\-]', '', 'g'), ''),
      '0'
    )::numeric end desc nulls last,
    case when p_sort = 'price-low'     then coalesce(
      nullif(regexp_replace(coalesce(i.discount_price, i.price, '0'), '[^0-9.\-]', '', 'g'), ''),
      '0'
    )::numeric end asc nulls last,
    case when p_sort = 'priority-high' then ip.sort_order end desc nulls last,
    case when p_sort = 'priority-low'  then ip.sort_order end asc nulls last,
    i.created_at desc
  offset p_skip
  limit p_take;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_visible_items_by_max_price(p_user_id uuid, p_max_price numeric, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_result jsonb;
begin
  if p_user_id is null then
    raise exception 'User id is required';
  end if;

  if p_max_price is null then
    raise exception 'Max price is required';
  end if;

  if p_limit is null or p_limit <= 0 then
    raise exception 'Limit must be greater than 0';
  end if;

  if p_offset is null or p_offset < 0 then
    raise exception 'Offset must be greater than or equal to 0';
  end if;

  with filtered_items as (
    select
      i.id,
      i.wishlist_id,
      i.name,
      i.description,
      i.price,
      i.discount_price,
      i.has_discount,
      i.discount_end_date,
      i.currency,
      i.priority_id,
      ip.name as priority_name,
      i.url,
      i.image_url,
      i.status,
      i.reserved_by,
      i.created_at,
      w.title as wishlist_title,
      w.image_url as wishlist_image_url,
      w.user_id,
      w.visibility_type,
      case
        when i.has_discount = true
          and i.discount_price is not null
          and btrim(i.discount_price) <> ''
          and i.discount_price ~ '^\d+(\.\d+)?$'
        then i.discount_price::numeric
        when i.price is not null
          and btrim(i.price) <> ''
          and i.price ~ '^\d+(\.\d+)?$'
        then i.price::numeric
        else null
      end as effective_price
    from public.item_details i
    join public.wishlist w on w.id = i.wishlist_id
    left join public.item_priorities ip on ip.id = i.priority_id
    where w.user_id = p_user_id
      and w.visibility_type in (0, 1)
  ),
  matched_items as (
    select *
    from filtered_items
    where effective_price is not null
      and effective_price <= p_max_price
  ),
  total_count as (
    select count(*) as total
    from matched_items
  ),
  paginated as (
    select *
    from matched_items
    order by created_at desc, id desc
    limit p_limit
    offset p_offset
  )
  select jsonb_build_object(
    'items',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'wishlist_id', p.wishlist_id,
            'wishlist_title', p.wishlist_title,
            'wishlist_image_url', p.wishlist_image_url,
            'name', p.name,
            'description', p.description,
            'price', p.price,
            'discount_price', p.discount_price,
            'has_discount', p.has_discount,
            'effective_price', p.effective_price,
            'discount_end_date', p.discount_end_date,
            'currency', p.currency,
            'priority_id', p.priority_id,
            'priority_name', p.priority_name,
            'url', p.url,
            'image_url', p.image_url,
            'status', p.status,
            'reserved_by', p.reserved_by,
            'created_at', p.created_at
          )
          order by p.created_at desc, p.id desc
        )
        from paginated p
      ),
      '[]'::jsonb
    ),
    'total',
    (select total from total_count),
    'limit',
    p_limit,
    'offset',
    p_offset
  )
  into v_result;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_stats()
 RETURNS TABLE(wishlists_count bigint, total_items_count bigint, reserved_items_count bigint, purchased_items_count bigint)
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  WITH user_wishlists AS (
    SELECT w.id
    FROM public.wishlist w
    WHERE w.user_id = v_user_id
  ),
  own_items AS (
    SELECT i.*
    FROM public.item_details i
    WHERE i.wishlist_id IN (SELECT id FROM user_wishlists)
  ),
  acted_items AS (
    SELECT i.*
    FROM public.item_details i
    WHERE i.reserved_by = v_user_id
  )
  SELECT
    (SELECT COUNT(*) FROM user_wishlists)::bigint AS wishlists_count,
    (SELECT COUNT(*) FROM own_items)::bigint AS total_items_count,
    (SELECT COUNT(*) FROM acted_items WHERE status = 1)::bigint AS reserved_items_count,
    (SELECT COUNT(*) FROM acted_items WHERE status = 2)::bigint AS purchased_items_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_statistics()
 RETURNS TABLE(wishlists_count bigint, total_items_count bigint, reserved_items_count bigint, purchased_items_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  -- Отримати ID поточного користувача
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  RETURN QUERY
  WITH user_wishlists AS (
    SELECT id
    FROM wishlist
    WHERE user_id = v_user_id
  ),
  user_items AS (
    SELECT i.status
    FROM public.item_details i
    WHERE i.wishlist_id IN (SELECT id FROM user_wishlists)
  )
  SELECT 
    (SELECT COUNT(*) FROM user_wishlists)::bigint AS wishlists_count,
    (SELECT COUNT(*) FROM user_items)::bigint AS total_items_count,
    (SELECT COUNT(*) FROM user_items WHERE status = 1)::bigint AS reserved_items_count,
    (SELECT COUNT(*) FROM user_items WHERE status = 2)::bigint AS purchased_items_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.toggle_item_reservation_for_current_user(p_item_id uuid, p_notify_owner boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  if not private.can_see_gift_status(v_item_owner_id, v_reserved_by) then
    raise exception 'Gifts on your own wishes are hidden. Turn on showing reservations to mark them.';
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
$function$;

CREATE OR REPLACE FUNCTION public.toggle_item_bought_for_current_user(p_item_id uuid, p_notify_owner boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  if not private.can_see_gift_status(v_item_owner_id, v_reserved_by) then
    raise exception 'Gifts on your own wishes are hidden. Turn on showing reservations to mark them.';
  end if;

  if v_current_status = 2 then
    if v_reserved_by = v_current_user_id then
      update public.item
      set status = 1,
          reserved_by = v_current_user_id
      where id = p_item_id;
    else
      raise exception 'Item already marked as bought by another user';
    end if;
  elsif v_current_status = 1 then
    if v_reserved_by = v_current_user_id then
      update public.item
      set status = 2,
          reserved_by = v_current_user_id
      where id = p_item_id;
    else
      raise exception 'Item is reserved by another user';
    end if;
  else
    update public.item
    set status = 2,
        reserved_by = v_current_user_id
    where id = p_item_id;
  end if;
  -- Notification is created by the client (localized) via create_notification().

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
    'is_bought', i.status = 2,
    'is_reserved_by_me', i.status = 1 and i.reserved_by = v_current_user_id,
    'is_bought_by_me', i.status = 2 and i.reserved_by = v_current_user_id
  )
  into v_result
  from public.item i
  left join public.item_priorities ip on ip.id = i.priority_id
  where i.id = p_item_id;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION private.mcp_set_gift_status(p_item_id uuid, p_status integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  caller uuid := auth.uid();
  item_row public.item%rowtype;
  list_row public.wishlist%rowtype;
  changed boolean;
begin
  if caller is null then raise exception 'Not authenticated'; end if;
  if p_status is null or p_status not in (0, 1, 2) then raise exception 'Invalid gift status'; end if;
  select * into item_row from public.item where id = p_item_id for update;
  if not found then raise exception 'Wish unavailable'; end if;
  select * into list_row from public.wishlist where id = item_row.wishlist_id;
  if not public.can_view_wishlist_for_user(list_row.id, list_row.user_id, list_row.visibility_type, caller) then
    raise exception 'Wish unavailable';
  end if;
  if not private.can_see_gift_status(list_row.user_id, item_row.reserved_by) then
    raise exception 'Gifts on your own wishes are hidden. Turn on showing reservations to mark them.';
  end if;
  if item_row.status <> 0 and item_row.reserved_by is distinct from caller then
    raise exception 'Gift is held by another user';
  end if;
  changed := item_row.status is distinct from p_status;
  if changed then
    update public.item set status = p_status,
      reserved_by = case when p_status = 0 then null else caller end
    where id = p_item_id;
  end if;
  return jsonb_build_object('changed', changed, 'owner_id', list_row.user_id, 'wishlist_id', list_row.id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_wishlist_items_by_share_token(p_token text, p_skip integer DEFAULT 0, p_take integer DEFAULT 50)
 RETURNS TABLE(id uuid, wishlist_id uuid, name text, description text, price text, url text, created_at timestamp with time zone, status smallint, reserved_by uuid, image_url text, discount_price text, has_discount boolean, discount_end_date text, currency text, additional_links jsonb, priority_id uuid, priority_name text, color_index smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_wishlist_id uuid := public.verify_wishlist_share_token(p_token);
  v_owner_id uuid := (select w.user_id from public.wishlist w where w.id = v_wishlist_id);
begin
  if v_wishlist_id is null then
    raise exception 'Invalid or expired token';
  end if;

  return query
  select
    i.id, i.wishlist_id, i.name, i.description, i.price, i.url,
    i.created_at, gift.status, null::uuid, i.image_url,
    i.discount_price, i.has_discount, i.discount_end_date, i.currency,
    i.additional_links, i.priority_id, ip.name as priority_name, i.color_index
  from public.item i
  cross join lateral (
    select case when private.can_see_gift_status(v_owner_id, i.reserved_by)
      then i.status else 0::smallint end as status
  ) gift
  left join public.item_priorities ip on ip.id = i.priority_id
  where i.wishlist_id = v_wishlist_id
  order by
    case
      when gift.status = 2 then 3
      when gift.status = 1 then 2
      when i.priority_id is null then 1
      else 0
    end asc,
    ip.sort_order desc nulls last,
    i.created_at desc
  offset p_skip
  limit p_take;
end;
$function$;

notify pgrst, 'reload schema';
