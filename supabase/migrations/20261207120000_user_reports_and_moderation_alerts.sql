-- App Review 1.2: users can report a person (their nickname, avatar and lists), not
-- only a single item, and every new report reaches the team so it can act within 24 hours.
--
-- Reporting a person also blocks them: someone who reports abuse should stop seeing the
-- abuser at once, and it keeps the app to one "Report and block" action.

create table if not exists public.user_reports (
  reported_id uuid not null references auth.users (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reported_id, reporter_id),
  constraint chk_user_reports_not_self check (reported_id <> reporter_id)
);

create index if not exists idx_user_reports_reporter on public.user_reports (reporter_id);

alter table public.user_reports enable row level security;

-- Same rules as item_reports: reporters see only their own rows, and a report is a
-- record of what happened, so nothing is updatable or deletable from the client.
drop policy if exists "Users read their own user reports" on public.user_reports;
create policy "Users read their own user reports" on public.user_reports
  for select using (reporter_id = auth.uid());

grant select on public.user_reports to authenticated;

-- Returns true when this call recorded the report, false when the caller had already
-- reported this person. Either way the person ends up blocked.
create or replace function public.report_user(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_user_id uuid := auth.uid();
  v_rows integer;
begin
  if v_current_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_user_id is null or p_user_id = v_current_user_id then
    raise exception 'Cannot report yourself';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'User not found';
  end if;

  insert into public.user_reports (reported_id, reporter_id)
  values (p_user_id, v_current_user_id)
  on conflict do nothing;

  get diagnostics v_rows = row_count;

  perform public.block_user(p_user_id);

  return v_rows > 0;
end;
$$;

alter function public.report_user(uuid) owner to postgres;
revoke all on function public.report_user(uuid) from public, anon;
grant execute on function public.report_user(uuid) to authenticated;

-- Alerts follow the push-notification webhook: the database posts each new report to
-- the web app, which emails the team. Configure app.settings.moderation_webhook_url and
-- app.settings.moderation_webhook_secret in the target database; until then nothing is sent.
create or replace function public.invoke_moderation_webhook()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text := current_setting('app.settings.moderation_webhook_url', true);
  v_secret text := current_setting('app.settings.moderation_webhook_secret', true);
begin
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return new;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-moderation-webhook-secret', v_secret
    ),
    body := jsonb_build_object('table', tg_table_name, 'record', to_jsonb(new))
  );

  return new;
end;
$$;

alter function public.invoke_moderation_webhook() owner to postgres;

drop trigger if exists trg_item_reports_moderation_alert on public.item_reports;
create trigger trg_item_reports_moderation_alert
  after insert on public.item_reports
  for each row execute function public.invoke_moderation_webhook();

drop trigger if exists trg_user_reports_moderation_alert on public.user_reports;
create trigger trg_user_reports_moderation_alert
  after insert on public.user_reports
  for each row execute function public.invoke_moderation_webhook();
