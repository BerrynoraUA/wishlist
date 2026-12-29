import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

import { databaseSnapshot } from "../pglite-snapshot";

const migration = (name: string) =>
  readFileSync(new URL(`../../../supabase/migrations/${name}`, import.meta.url), "utf8");

const FIRST = "00000000-0000-0000-0000-00000000000a";
const SECOND = "00000000-0000-0000-0000-00000000000b";
const THIRD = "00000000-0000-0000-0000-00000000000c";

const freshDatabase = databaseSnapshot(async (db) => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key);
    create table public.notifications (id uuid);
    insert into auth.users values ('${FIRST}'), ('${SECOND}'), ('${THIRD}');
  `);
  // pg_net does not exist in PGlite, and nothing here sends a push.
  await db.exec(
    migration("20260616193000_notification_push_tokens.sql").replace(
      'create extension if not exists "pg_net";',
      "",
    ),
  );
  await db.exec(migration("20261228120000_push_token_account_switch.sql"));
});

/** The conflict handling of the `registerPushToken` upsert, without its descriptive columns. */
async function register(db: PGlite, signedInAs: string, userId = signedInAs) {
  await db.exec(`set role authenticated; set test.uid = '${signedInAs}'`);
  try {
    await db.query(
      `insert into public.notification_push_tokens (user_id, expo_push_token) values ($1, 'token')
       on conflict (expo_push_token) do update set user_id = excluded.user_id, enabled = true`,
      [userId],
    );
  } finally {
    await db.exec("reset role");
  }
}

async function owners(db: PGlite) {
  const { rows } = await db.query<{ user_id: string }>(
    "select user_id from public.notification_push_tokens",
  );
  return rows.map((row) => row.user_id);
}

it("moves a device's push token to the account that signs in on it", async () => {
  const db = await freshDatabase();
  await register(db, FIRST);
  await register(db, FIRST);
  await register(db, SECOND);
  expect(await owners(db)).toEqual([SECOND]);
});

it("does not release a token for a registration that is refused", async () => {
  const db = await freshDatabase();
  await register(db, FIRST);
  await expect(register(db, SECOND, THIRD)).rejects.toMatchObject({ code: "42501" });
  expect(await owners(db)).toEqual([FIRST]);
});
