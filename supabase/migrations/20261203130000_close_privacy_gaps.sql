-- Direct profile reads are for discovery. Private details are scoped to the caller.
revoke select on public.profiles from public, anon, authenticated;
grant select (id, nickname, display_name, avatar_url) on public.profiles to authenticated;

create function public.get_profile_details(p_user_id uuid default auth.uid())
returns table (
  id uuid,
  display_name text,
  nickname text,
  bio text,
  height bigint,
  shoe_size bigint,
  avatar_url text,
  "userGuideStep" smallint,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.nickname, p.bio, p.height, p.shoe_size, p.avatar_url,
    case when p.id = auth.uid() then p."userGuideStep" end,
    case when p.id = auth.uid() then p.created_at end
  from public.profiles p
  where p.id = p_user_id
    and (
      p.id = auth.uid()
      or (
        public.is_friend_with_user(auth.uid(), p.id)
        and not public.is_user_blocked(auth.uid(), p.id)
      )
    );
$$;

revoke all on function public.get_profile_details(uuid) from public, anon;
grant execute on function public.get_profile_details(uuid) to authenticated;

drop policy "item_vote_select_visible_items" on public.item_vote;
create policy "item_vote_select_own" on public.item_vote
for select to authenticated
using (user_id = (select auth.uid()));

create function public.get_item_vote_summary(p_item_ids uuid[])
returns table (item_id uuid, vote_count integer, voted_by_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, count(v.user_id)::integer, coalesce(bool_or(v.user_id = auth.uid()), false)
  from public.item i
  join public.wishlist w on w.id = i.wishlist_id
  left join public.item_vote v on v.item_id = i.id
  where i.id = any(p_item_ids)
    and public.can_view_wishlist_for_user(w.id, w.user_id, w.visibility_type, auth.uid())
  group by i.id;
$$;

revoke all on function public.get_item_vote_summary(uuid[]) from public, anon;
grant execute on function public.get_item_vote_summary(uuid[]) to authenticated;

create or replace function public.report_item(p_item_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_user_id uuid := auth.uid();
  v_owner_id uuid;
begin
  if v_current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select w.user_id
    into v_owner_id
    from public.item i
    join public.wishlist w on w.id = i.wishlist_id
   where i.id = p_item_id
     and public.can_view_wishlist_for_user(w.id, w.user_id, w.visibility_type, v_current_user_id);

  if not found then
    raise exception 'Item not found';
  end if;

  if v_owner_id = v_current_user_id then
    raise exception 'Cannot report your own item';
  end if;

  insert into public.item_reports (item_id, reporter_id)
  values (p_item_id, v_current_user_id)
  on conflict do nothing;

  return found;
end;
$$;

revoke all on function public.report_item(uuid) from public, anon;
grant execute on function public.report_item(uuid) to authenticated;

drop policy "ss_participants_delete_owner_only" on public.secret_santa_participants;
create policy "ss_participants_delete_before_draw" on public.secret_santa_participants
for delete to authenticated
using (
  -- A concurrent draw changes this row, so the delete recheck sees the assignment.
  receiver_id is null
  and private.secret_santa_is_open(event_id)
  and (user_id = (select auth.uid()) or private.secret_santa_owner(event_id) = (select auth.uid()))
);

create function public.join_secret_santa_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_started boolean;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Use the same event lock as the draw so a new membership cannot arrive mid-draw.
  select is_started into v_is_started
  from public.secret_santa
  where id = p_event_id
  for update;

  if exists (
    select 1 from public.secret_santa_participants
    where event_id = p_event_id and user_id = v_user_id
  ) then
    return;
  end if;

  if v_is_started is distinct from false then
    raise exception 'Secret Santa event is not open';
  end if;

  insert into public.secret_santa_participants (event_id, user_id)
  values (p_event_id, v_user_id)
  on conflict (event_id, user_id) do nothing;
end;
$$;

revoke all on function public.join_secret_santa_event(uuid) from public, anon;
grant execute on function public.join_secret_santa_event(uuid) to authenticated;

notify pgrst, 'reload schema';
