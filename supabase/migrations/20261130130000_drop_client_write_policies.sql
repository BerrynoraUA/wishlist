-- Clients wrote rows the server must own.
--
-- notifications: any signed-in user could insert a row to any receiver with any type and text,
-- skipping create_notification's opt-outs and guards, and each row fired a push. Clients now
-- write only through create_notification(); every SQL writer is SECURITY DEFINER.
--
-- user_subscriptions: any signed-in user could set their own row to an active Pro plan. Only the
-- service role writes this table; clients read it.

drop policy if exists "Users can insert own notifications" on public.notifications;

drop policy if exists "Users can update own subscription" on public.user_subscriptions;
