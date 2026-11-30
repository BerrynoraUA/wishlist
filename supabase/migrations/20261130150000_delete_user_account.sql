-- Web and native call delete_user_account() from Settings, but no migration ever defined it, so
-- account deletion failed with "function not found" wherever the database came from migrations.
--
-- Deleting the auth user cascades to almost every table. Secret Santa is the exception: an
-- event's owner, its participants and their matches reference auth.users without a cascade, so
-- they are cleared first. Events the user owns are deleted with their participants. In other
-- people's events the user leaves, and whoever was matched to them loses that match.

create or replace function public.delete_user_account()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  delete from public.secret_santa_participants
  where event_id in (select id from public.secret_santa where owner_id = v_user_id);
  delete from public.secret_santa where owner_id = v_user_id;

  update public.secret_santa_participants set receiver_id = null where receiver_id = v_user_id;
  delete from public.secret_santa_participants where user_id = v_user_id;

  delete from auth.users where id = v_user_id;
end;
$$;

revoke all on function public.delete_user_account() from public, anon;
grant execute on function public.delete_user_account() to authenticated;
