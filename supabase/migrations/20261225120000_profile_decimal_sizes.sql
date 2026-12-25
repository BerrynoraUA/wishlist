-- Half shoe sizes such as 42.5 were rejected by the bigint columns.
alter table public.profiles
  alter column height type numeric,
  alter column shoe_size type numeric;

-- A function's return type cannot be replaced in place. Only height and shoe_size change.
drop function public.get_profile_details(uuid);

create function public.get_profile_details(p_user_id uuid default auth.uid())
returns table (
  id uuid,
  display_name text,
  nickname text,
  bio text,
  height numeric,
  shoe_size numeric,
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

notify pgrst, 'reload schema';
