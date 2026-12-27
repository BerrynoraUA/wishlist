import { PGlite } from "@electric-sql/pglite";
import { afterEach } from "vitest";

/**
 * Gives every test its own database without booting Postgres each time: `prepare` runs once
 * per file, and each test loads a snapshot of the result. Session state (`set role`,
 * `set_config`) is not part of a snapshot, so set it on the returned database.
 */
export function databaseSnapshot(prepare: (db: PGlite) => Promise<void>) {
  let snapshot: ReturnType<PGlite["dumpDataDir"]> | undefined;
  const open = new Set<PGlite>();

  afterEach(async () => {
    for (const db of open) await db.close();
    open.clear();
  });

  const take = async () => {
    const db = new PGlite();
    await prepare(db);
    const data = await db.dumpDataDir("none");
    await db.close();
    return data;
  };

  return async () => {
    snapshot ??= take();
    const db = new PGlite({ loadDataDir: await snapshot });
    open.add(db);
    return db;
  };
}
