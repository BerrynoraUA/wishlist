import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

import { databaseSnapshot } from "../pglite-snapshot";

const MIGRATION = fileURLToPath(
  new URL(
    "../../../supabase/migrations/20261207120000_user_reports_and_moderation_alerts.sql",
    import.meta.url,
  ),
);

const REPORTER = "00000000-0000-0000-0000-00000000000a";
const REPORTED = "00000000-0000-0000-0000-00000000000b";
const MISSING = "00000000-0000-0000-0000-00000000000f";

// block_user and net.http_post are stubbed to record their calls; their real
// behaviour lives in earlier migrations and in pg_net.
const STUBS = `
  create role anon;
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table auth.users (id uuid primary key);
  create table public.item_reports (item_id uuid, reporter_id uuid);
  create table public.user_blocks (blocker_id uuid, blocked_id uuid);
  create function public.block_user(p_user_id uuid) returns void language sql
    as $$ insert into public.user_blocks values (auth.uid(), p_user_id) $$;
  create schema net;
  create table net.calls (url text, headers jsonb, body jsonb);
  create function net.http_post(url text, headers jsonb, body jsonb) returns bigint
    language sql as $$ insert into net.calls values (url, headers, body) returning 1 $$;
`;

let db: PGlite;

const freshDatabase = databaseSnapshot(async (db) => {
  await db.exec(STUBS);
  await db.exec(readFileSync(MIGRATION, "utf8"));
  await db.query("insert into auth.users (id) values ($1), ($2)", [REPORTER, REPORTED]);
});

beforeEach(async () => {
  db = await freshDatabase();
});

async function reportAs(userId: string | null, reportedId: string) {
  await db.exec(`set test.uid = '${userId ?? ""}'`);
  const { rows } = await db.query<{ recorded: boolean }>(
    "select public.report_user($1) as recorded",
    [reportedId],
  );
  return rows[0]?.recorded;
}

async function count(sql: string) {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`);
  return rows[0]?.n;
}

describe("report_user", () => {
  it("records one report per reporter and blocks the person", async () => {
    expect(await reportAs(REPORTER, REPORTED)).toBe(true);
    expect(await reportAs(REPORTER, REPORTED)).toBe(false);

    expect(await count("public.user_reports")).toBe(1);
    const { rows } = await db.query("select blocker_id, blocked_id from public.user_blocks");
    expect(rows[0]).toEqual({ blocker_id: REPORTER, blocked_id: REPORTED });
  });

  it("refuses self-reports, unknown users and signed-out callers", async () => {
    await expect(reportAs(REPORTER, REPORTER)).rejects.toThrow("Cannot report yourself");
    await expect(reportAs(REPORTER, MISSING)).rejects.toThrow("User not found");
    await expect(reportAs(null, REPORTED)).rejects.toThrow("Not authenticated");
    expect(await count("public.user_reports")).toBe(0);
  });
});

describe("moderation alerts", () => {
  it("send nothing until the webhook is configured", async () => {
    await reportAs(REPORTER, REPORTED);
    expect(await count("net.calls")).toBe(0);
  });

  it("post every new user and item report to the webhook", async () => {
    await db.exec(`
      set app.settings.moderation_webhook_url = 'https://wishlane.example/api/webhooks/moderation';
      set app.settings.moderation_webhook_secret = 'secret';
    `);

    await reportAs(REPORTER, REPORTED);
    await reportAs(REPORTER, REPORTED);
    await db.query("insert into public.item_reports values (gen_random_uuid(), $1)", [REPORTER]);

    const { rows } = await db.query<{ headers: Record<string, string>; table: string }>(
      "select headers, body->>'table' as table from net.calls",
    );
    expect(rows.map((row) => row.table)).toEqual(["user_reports", "item_reports"]);
    expect(rows[0]?.headers["x-moderation-webhook-secret"]).toBe("secret");
  });
});
