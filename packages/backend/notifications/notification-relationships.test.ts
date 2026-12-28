import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { databaseSnapshot } from "../pglite-snapshot";

const MIGRATION = fileURLToPath(
  new URL(
    "../../../supabase/migrations/20261130140000_notifications_require_relationship.sql",
    import.meta.url,
  ),
);

const SENDER = "00000000-0000-0000-0000-00000000000a";
const RECEIVER = "00000000-0000-0000-0000-00000000000b";
const ENTITY = "00000000-0000-0000-0000-0000000000e1";

const STUBS = `
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.user_settings (
    user_id uuid primary key,
    show_own_reservations boolean not null default false,
    notify_reservations boolean,
    notify_secret_santa boolean,
    notify_friend_requests boolean,
    notify_new_wishlists boolean,
    notify_group_added boolean,
    notify_wishlist_access boolean
  );
  create table public.user_subscriptions (user_id uuid, plan text, is_active boolean);
  create table public.notifications (
    id uuid primary key default gen_random_uuid(),
    sender_id uuid not null,
    receiver_id uuid not null,
    text text not null,
    icon_type smallint not null,
    type smallint,
    entity_id uuid,
    is_read boolean not null default false,
    created_at timestamptz default now()
  );
  create table public.friends (user_f uuid, user_s uuid);
  create table public.friend_requests (sender_id uuid, receiver_id uuid, status smallint);
  create table public.secret_santa (id uuid, owner_id uuid, is_started boolean);
  create table public.secret_santa_participants (event_id uuid, user_id uuid);
  create table public.secret_santa_invites (
    id uuid, event_id uuid, sender_id uuid, receiver_id uuid
  );
  create table public.wishlist (id uuid, user_id uuid, visibility_type integer);
  create table public.item (wishlist_id uuid, status smallint, reserved_by uuid);
  create table public.friend_groups (id uuid, user_id uuid);
  create table public.friend_group_members (group_id uuid, user_id uuid);
  create table public.wishlist_access (wishlist_id uuid, granted_to_user_id uuid);
`;

const RELATIONSHIPS = {
  "secret santa invite": {
    type: 0,
    entity: ENTITY,
    seed: `insert into secret_santa_invites values ('${ENTITY}', gen_random_uuid(), '${SENDER}', '${RECEIVER}')`,
  },
  "secret santa started": {
    type: 9,
    entity: ENTITY,
    seed: `insert into secret_santa values ('${ENTITY}', '${SENDER}', true);
           insert into secret_santa_participants values ('${ENTITY}', '${RECEIVER}')`,
  },
  "item reserved": {
    type: 1,
    entity: ENTITY,
    seed: `insert into wishlist values ('${ENTITY}', '${RECEIVER}', 0);
           insert into item values ('${ENTITY}', 1, '${SENDER}')`,
  },
  "item bought": {
    type: 3,
    entity: ENTITY,
    seed: `insert into wishlist values ('${ENTITY}', '${RECEIVER}', 0);
           insert into item values ('${ENTITY}', 2, '${SENDER}')`,
  },
  "friend request": {
    type: 2,
    entity: SENDER,
    seed: `insert into friend_requests values ('${SENDER}', '${RECEIVER}', 0)`,
  },
  "friend accepted": {
    type: 2,
    entity: null,
    seed: `insert into friends values ('${RECEIVER}', '${SENDER}')`,
  },
  "friend declined before the request is deleted": {
    type: 2,
    entity: null,
    seed: `insert into friend_requests values ('${RECEIVER}', '${SENDER}', 0)`,
  },
  "new wishlist": {
    type: 4,
    entity: ENTITY,
    seed: `insert into wishlist values ('${ENTITY}', '${SENDER}', 1);
           insert into friends values ('${SENDER}', '${RECEIVER}')`,
  },
  "group added": {
    type: 6,
    entity: ENTITY,
    seed: `insert into friend_groups values ('${ENTITY}', '${SENDER}');
           insert into friend_group_members values ('${ENTITY}', '${RECEIVER}')`,
  },
  "wishlist access": {
    type: 7,
    entity: ENTITY,
    seed: `insert into wishlist values ('${ENTITY}', '${SENDER}', 2);
           insert into wishlist_access values ('${ENTITY}', '${RECEIVER}')`,
  },
};

let db: PGlite;

const freshDatabase = databaseSnapshot(async (db) => {
  await db.exec(STUBS);
  await db.exec(readFileSync(MIGRATION, "utf8"));
  // Reservation types also need the receiver's spoilers on and an active Pro plan.
  await db.query(
    "insert into public.user_settings (user_id, show_own_reservations) values ($1, true)",
    [RECEIVER],
  );
  await db.query("insert into public.user_subscriptions values ($1, 'pro', true)", [RECEIVER]);
});

beforeEach(async () => {
  db = await freshDatabase();
  await db.query("select set_config('test.uid', $1, false)", [SENDER]);
});

async function notify(type: number, entity: string | null) {
  await db.query(
    "select public.create_notification($1, $2::smallint, 0::smallint, 'hello', $3::uuid)",
    [RECEIVER, type, entity],
  );
}

async function deliveredTypes() {
  const { rows } = await db.query<{ type: number }>(
    "select type from public.notifications where receiver_id = $1",
    [RECEIVER],
  );
  return rows.map((row) => row.type);
}

describe("create_notification relationships", () => {
  it.each(Object.entries(RELATIONSHIPS))(
    "delivers %s only when the relationship exists",
    async (_, { type, entity, seed }) => {
      await notify(type, entity);
      expect(await deliveredTypes()).toEqual([]);

      await db.exec(seed);
      await notify(type, entity);
      expect(await deliveredTypes()).toEqual([type]);
    },
  );

  it("rejects a friend notification about another entity", async () => {
    await db.exec(RELATIONSHIPS["friend accepted"].seed);
    await notify(2, ENTITY);
    expect(await deliveredTypes()).toEqual([]);
  });

  it("drops types it does not know", async () => {
    await db.exec(RELATIONSHIPS["friend accepted"].seed);
    await notify(5, null);
    expect(await deliveredTypes()).toEqual([]);
  });

  it("sends one notification per sender, type and entity every 10 minutes", async () => {
    const { type, entity, seed } = RELATIONSHIPS["secret santa invite"];
    await db.exec(seed);
    await notify(type, entity);
    await notify(type, entity);
    expect(await deliveredTypes()).toEqual([0]);

    await db.exec("update public.notifications set created_at = now() - interval '11 minutes'");
    await notify(type, entity);
    expect(await deliveredTypes()).toEqual([0, 0]);
  });

  it("still hides reservations from an owner without Pro", async () => {
    const { type, entity, seed } = RELATIONSHIPS["item reserved"];
    await db.exec(seed);
    await db.exec("delete from public.user_subscriptions");
    await notify(type, entity);
    expect(await deliveredTypes()).toEqual([]);
  });
});
