import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { databaseSnapshot } from "../pglite-snapshot";

const MIGRATION = fileURLToPath(
  new URL(
    "../../../supabase/migrations/20261130120000_reservation_notifications_respect_spoilers.sql",
    import.meta.url,
  ),
);

const OWNER = "00000000-0000-0000-0000-00000000000a";
const RESERVER = "00000000-0000-0000-0000-00000000000b";

const STUBS = `
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.user_settings (
    user_id uuid primary key,
    show_own_reservations boolean not null default false,
    notify_reservations boolean not null default true,
    notify_secret_santa boolean not null default true,
    notify_friend_requests boolean not null default true,
    notify_new_wishlists boolean not null default true,
    notify_group_added boolean not null default true,
    notify_wishlist_access boolean not null default true
  );
  create table public.user_subscriptions (
    user_id uuid not null,
    plan text not null,
    is_active boolean not null
  );
  create table public.notifications (
    id bigint generated always as identity primary key,
    sender_id uuid,
    receiver_id uuid not null,
    text text not null,
    icon_type smallint,
    type smallint not null,
    entity_id uuid,
    is_read boolean not null default false
  );
`;

type Owner = { spoilers: boolean; pro: "active" | "lapsed" | "none"; notifyReservations: boolean };

let db: PGlite;

const freshDatabase = databaseSnapshot(async (db) => {
  await db.exec(STUBS);
  await db.exec(readFileSync(MIGRATION, "utf8"));
});

beforeEach(async () => {
  db = await freshDatabase();
});

async function setOwner({ spoilers, pro, notifyReservations }: Owner) {
  await db.query(
    "insert into public.user_settings (user_id, show_own_reservations, notify_reservations) values ($1, $2, $3)",
    [OWNER, spoilers, notifyReservations],
  );
  if (pro !== "none") {
    await db.query(
      "insert into public.user_subscriptions (user_id, plan, is_active) values ($1, 'pro', $2)",
      [OWNER, pro === "active"],
    );
  }
}

async function notifyOwnerAsReserver(type: number) {
  await db.query("select set_config('test.uid', $1, false)", [RESERVER]);
  await db.query(
    "select public.create_notification($1, $2::smallint, 5::smallint, 'x reserved your item', null)",
    [OWNER, type],
  );
}

async function deliveredTypes() {
  const { rows } = await db.query<{ type: number }>(
    "select type from public.notifications where receiver_id = $1 order by type",
    [OWNER],
  );
  return rows.map((row) => row.type);
}

async function sendReservedAndBought(owner: Owner) {
  await setOwner(owner);
  await notifyOwnerAsReserver(1);
  await notifyOwnerAsReserver(3);
  return deliveredTypes();
}

describe("create_notification reservation spoilers", () => {
  it("hides reserved and bought from an owner with spoilers off", async () => {
    expect(
      await sendReservedAndBought({ spoilers: false, pro: "active", notifyReservations: true }),
    ).toEqual([]);
  });

  it("delivers reserved and bought to a Pro owner with spoilers on", async () => {
    expect(
      await sendReservedAndBought({ spoilers: true, pro: "active", notifyReservations: true }),
    ).toEqual([1, 3]);
  });

  it("hides them when the owner's Pro has lapsed", async () => {
    expect(
      await sendReservedAndBought({ spoilers: true, pro: "lapsed", notifyReservations: true }),
    ).toEqual([]);
  });

  it("hides them when the owner turned reservation notifications off", async () => {
    expect(
      await sendReservedAndBought({ spoilers: true, pro: "active", notifyReservations: false }),
    ).toEqual([]);
  });

  it("still delivers other types with spoilers off", async () => {
    await setOwner({ spoilers: false, pro: "none", notifyReservations: true });
    await notifyOwnerAsReserver(2);
    expect(await deliveredTypes()).toEqual([2]);
  });

  it("uses the defaults for an owner with no settings row", async () => {
    for (const type of [1, 2, 3]) await notifyOwnerAsReserver(type);
    expect(await deliveredTypes()).toEqual([2]);
  });
});
