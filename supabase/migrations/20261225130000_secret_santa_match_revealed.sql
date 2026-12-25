-- Remember on the account, not the device, that a participant has watched the draw reveal
-- their match.
alter table public.secret_santa_participants add column revealed_at timestamptz;

create function public.reveal_secret_santa_match(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.secret_santa_participants
  set revealed_at = now()
  where event_id = p_event_id
    and user_id = auth.uid()
    and receiver_id is not null
    and revealed_at is null;
end;
$$;

revoke all on function public.reveal_secret_santa_match(uuid) from public, anon;
grant execute on function public.reveal_secret_santa_match(uuid) to authenticated;

-- Same as 20261202120000 plus `match_revealed`.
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
    ),
    'match_revealed',
    exists (
      select 1
      from public.secret_santa_participants ssp
      where ssp.event_id = ss.id
        and ssp.user_id = v_user_id
        and ssp.revealed_at is not null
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

notify pgrst, 'reload schema';
