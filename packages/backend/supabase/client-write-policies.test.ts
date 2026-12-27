import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { databaseSnapshot } from "../pglite-snapshot";

const migration = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../supabase/migrations/${name}`, import.meta.url)),
    "utf8",
  );

// The policies exactly as production got them, so the test starts from the real holes.
const SHIPPED_POLICIES = migration("20260411192408_remote_schema.sql")
  .split("\n")
  .filter((line) =>
    /^CREATE POLICY .* ON "public"\."(notifications|user_subscriptions)"/.test(line),
  )
  .join("\n");

const USER = "00000000-0000-0000-0000-00000000000a";
const VICTIM = "00000000-0000-0000-0000-00000000000b";

// Tables are owned by the superuser and RLS-enabled; `set role authenticated` makes every
// statement run under the policies, as a supabase-js client does.
const SCHEMA = `
  create role authenticated;
  create schema auth;
  grant usage on schema auth to authenticated;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.user_settings (
    user_id uuid primary key,
    notify_secret_santa boolean,
    notify_reservations boolean,
    notify_friend_requests boolean,
    notify_new_wishlists boolean,
    notify_group_added boolean,
    notify_wishlist_access boolean
  );
  create table public.notifications (
    id uuid primary key default gen_random_uuid(),
    sender_id uuid not null,
    text text not null,
    icon_type smallint not null,
    created_at timestamptz default now(),
    receiver_id uuid not null,
    is_read boolean not null default false,
    entity_id uuid,
    type smallint
  );
  create table public.user_subscriptions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    plan text not null default 'free' check (plan in ('free', 'pro')),
    is_active boolean not null default false
  );
  alter table public.notifications enable row level security;
  alter table public.user_subscriptions enable row level security;
  grant all on public.notifications, public.user_subscriptions to authenticated;
`;

let db: PGlite;

const freshDatabase = databaseSnapshot(async (db) => {
  await db.exec(SCHEMA);
  await db.exec(SHIPPED_POLICIES);
  await db.exec(migration("20261002120000_secret_santa_started_notifications.sql"));
  await db.exec(migration("20261130130000_drop_client_write_policies.sql"));
  await db.query("insert into public.user_subscriptions (user_id) values ($1)", [USER]);
  await db.query("insert into public.user_settings (user_id) values ($1)", [VICTIM]);
});

beforeEach(async () => {
  db = await freshDatabase();
  await db.query("select set_config('test.uid', $1, false)", [USER]);
  await db.exec("set role authenticated");
});

async function asSuperuser<T>(run: () => Promise<T>): Promise<T> {
  await db.exec("reset role");
  try {
    return await run();
  } finally {
    await db.exec("set role authenticated");
  }
}

const victimNotificationTypes = () =>
  asSuperuser(async () => {
    const { rows } = await db.query<{ type: number }>(
      "select type from public.notifications where receiver_id = $1",
      [VICTIM],
    );
    return rows.map((row) => row.type);
  });

describe("client writes to notifications", () => {
  it("rejects a direct insert to another user", async () => {
    await expect(
      db.query(
        `insert into public.notifications (sender_id, receiver_id, text, icon_type, type)
         values ($1, $2, 'reserved your item', 5, 1)`,
        [USER, VICTIM],
      ),
    ).rejects.toThrow(/row-level security/);
    expect(await victimNotificationTypes()).toEqual([]);
  });

  it("still delivers through create_notification", async () => {
    await db.query(
      "select public.create_notification($1, 0::smallint, 0::smallint, 'You have been invited', null)",
      [VICTIM],
    );
    expect(await victimNotificationTypes()).toEqual([0]);
  });
});

describe("client writes to user_subscriptions", () => {
  const ownSubscription = () =>
    asSuperuser(async () => {
      const { rows } = await db.query<{ plan: string; is_active: boolean }>(
        "select plan, is_active from public.user_subscriptions where user_id = $1",
        [USER],
      );
      return rows;
    });

  it("cannot upgrade its own row to Pro", async () => {
    await db.query(
      "update public.user_subscriptions set plan = 'pro', is_active = true where user_id = $1",
      [USER],
    );
    expect(await ownSubscription()).toEqual([{ plan: "free", is_active: false }]);
  });

  it("cannot insert a Pro row", async () => {
    await expect(
      db.query(
        "insert into public.user_subscriptions (user_id, plan, is_active) values ($1, 'pro', true)",
        [USER],
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("can still read its own row", async () => {
    const { rows } = await db.query<{ plan: string }>("select plan from public.user_subscriptions");
    expect(rows).toEqual([{ plan: "free" }]);
  });
});
