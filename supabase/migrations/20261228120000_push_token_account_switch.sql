-- A device keeps its Expo push token when another account signs in on it. Row level security
-- hides the previous account's row, so the app's upsert failed: the new account got no pushes
-- and the previous account's pushes kept arriving on the device. Drop the old row first.
create or replace function public.release_push_token_from_other_accounts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notification_push_tokens
  where expo_push_token = new.expo_push_token
    and user_id <> new.user_id;
  return new;
end;
$$;

revoke all on function public.release_push_token_from_other_accounts() from public, anon, authenticated;

drop trigger if exists trg_release_push_token on public.notification_push_tokens;
create trigger trg_release_push_token
  before insert on public.notification_push_tokens
  for each row
  execute function public.release_push_token_from_other_accounts();
