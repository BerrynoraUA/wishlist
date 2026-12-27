import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { databaseSnapshot } from "../pglite-snapshot";

const MIGRATION = fileURLToPath(
  new URL("../../../supabase/migrations/20261130150000_delete_user_account.sql", import.meta.url),
);

const LEAVER = "00000000-0000-0000-0000-00000000000a";
const FRIEND = "00000000-0000-0000-0000-00000000000b";
const OTHER = "00000000-0000-0000-0000-00000000000c";

// The shipped foreign keys that matter: profiles cascade from auth.users, Secret Santa does not.
const STUBS = `
  create role anon;
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table auth.users (id uuid primary key);
  create table public.profiles (
    id uuid primary key references auth.users (id) on delete cascade
  );
  create table public.secret_santa (
    id uuid primary key,
    owner_id uuid not null references auth.users (id)
  );
  create table public.secret_santa_participants (
    id uuid primary key default gen_random_uuid(),
    event_id uuid not null references public.secret_santa (id),
    user_id uuid not null references auth.users (id),
    receiver_id uuid references auth.users (id)
  );
`;

const OWN_EVENT = "10000000-0000-0000-0000-000000000001";
const FRIENDS_EVENT = "10000000-0000-0000-0000-000000000002";

let db: PGlite;

const freshDatabase = databaseSnapshot(async (db) => {
  await db.exec(STUBS);
  await db.exec(readFileSync(MIGRATION, "utf8"));
  for (const id of [LEAVER, FRIEND, OTHER]) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
    await db.query("insert into public.profiles (id) values ($1)", [id]);
  }
});

beforeEach(async () => {
  db = await freshDatabase();
});

async function deleteAccountAs(userId: string | null) {
  await db.exec(`set test.uid = '${userId ?? ""}'`);
  await db.query("select public.delete_user_account()");
}

async function ids(sql: string) {
  return (await db.query<{ id: string }>(sql)).rows.map((row) => row.id);
}

describe("delete_user_account", () => {
  it("removes the user and everything that cascades from them", async () => {
    await deleteAccountAs(LEAVER);

    expect(await ids("select id from auth.users order by id")).toEqual([FRIEND, OTHER]);
    expect(await ids("select id from public.profiles order by id")).toEqual([FRIEND, OTHER]);
  });

  it("deletes Secret Santa events the user owns, with their participants", async () => {
    await db.query("insert into public.secret_santa values ($1, $2)", [OWN_EVENT, LEAVER]);
    await db.query(
      "insert into public.secret_santa_participants (event_id, user_id, receiver_id) values ($1, $2, $3), ($1, $3, $2)",
      [OWN_EVENT, LEAVER, FRIEND],
    );

    await deleteAccountAs(LEAVER);

    expect(await ids("select id from public.secret_santa")).toEqual([]);
    expect(await ids("select id from public.secret_santa_participants")).toEqual([]);
  });

  it("leaves other people's events, clearing the match that pointed at the user", async () => {
    await db.query("insert into public.secret_santa values ($1, $2)", [FRIENDS_EVENT, FRIEND]);
    await db.query(
      `insert into public.secret_santa_participants (event_id, user_id, receiver_id)
       values ($1, $2, $3), ($1, $3, $4), ($1, $4, $2)`,
      [FRIENDS_EVENT, FRIEND, LEAVER, OTHER],
    );

    await deleteAccountAs(LEAVER);

    const { rows } = await db.query<{ user_id: string; receiver_id: string | null }>(
      "select user_id, receiver_id from public.secret_santa_participants order by user_id",
    );
    expect(rows).toEqual([
      { user_id: FRIEND, receiver_id: null },
      { user_id: OTHER, receiver_id: FRIEND },
    ]);
    expect(await ids("select id from public.secret_santa")).toEqual([FRIENDS_EVENT]);
  });

  it("refuses a caller who is not signed in", async () => {
    await expect(deleteAccountAs(null)).rejects.toThrow("Not authenticated");
    expect(await ids("select id from auth.users")).toHaveLength(3);
  });
});
