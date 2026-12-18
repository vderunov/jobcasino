import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ClientBase } from "pg";

export type Migration = { name: string; sql: string; checksum: string };

const FILE_PATTERN = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Reads `NNNN_name.sql` files in name order. Other files are ignored. */
export async function loadMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((f) => FILE_PATTERN.test(f)).sort();
  return Promise.all(
    files.map(async (name) => {
      const sql = await readFile(join(dir, name), "utf8");
      return {
        name,
        sql,
        checksum: createHash("sha256").update(sql).digest("hex"),
      };
    }),
  );
}

/**
 * Returns migrations not yet applied. Throws if an applied migration was edited
 * or removed: history is append-only.
 */
export function pendingMigrations(
  all: Migration[],
  applied: Map<string, string>,
): Migration[] {
  const known = new Set(all.map((m) => m.name));
  for (const name of applied.keys()) {
    if (!known.has(name))
      throw new Error(`Applied migration ${name} is missing from disk`);
  }
  for (const m of all) {
    const checksum = applied.get(m.name);
    if (checksum && checksum !== m.checksum) {
      throw new Error(
        `Applied migration ${m.name} was modified; add a new migration instead`,
      );
    }
  }
  return all.filter((m) => !applied.has(m.name));
}

/** Connection string for the CLI scripts: the direct (non-pooled) one when both are set. */
export function scriptDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
) {
  const url = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  if (!url)
    throw new Error(
      "DATABASE_URL_UNPOOLED / DATABASE_URL is not set (run `vercel env pull`)",
    );
  return url;
}

type Client = Pick<ClientBase, "query">;

/** Applies pending migrations from `dir`, each in its own transaction, one run at a time. */
export async function migrate(
  client: Client,
  dir: string,
  log: (line: string) => void = console.log,
) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  // Serialize concurrent runs (e.g. two deploys at once). Released when the session ends.
  await client.query(
    "SELECT pg_advisory_lock(hashtext('jobcasino_migrations'))",
  );

  const { rows } = await client.query<{ name: string; checksum: string }>(
    "SELECT name, checksum FROM schema_migrations",
  );
  const pending = pendingMigrations(
    await loadMigrations(dir),
    new Map(rows.map((r) => [r.name, r.checksum])),
  );

  if (pending.length === 0) log("Database is up to date");

  for (const migration of pending) {
    await client.query("BEGIN");
    try {
      await client.query(migration.sql);
      await client.query(
        "INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)",
        [migration.name, migration.checksum],
      );
      await client.query("COMMIT");
      log(`Applied ${migration.name}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`Migration ${migration.name} failed`, { cause: error });
    }
  }
}
