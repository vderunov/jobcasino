// The database CLI scripts against real, throwaway Postgres databases.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import pg from "pg";
import * as reference from "../db/seed/reference.ts";
import { adminUrl, skipWithoutDb } from "../src/domain/test-db.ts";
import { pgConfig } from "../src/shared/db/connection.ts";
import { migrate, scriptDatabaseUrl } from "./migrations.ts";
import { type ReferenceData, seedReference } from "./seed-reference.ts";

const migrationsDir = fileURLToPath(
  new URL("../db/migrations", import.meta.url),
);

describe("scriptDatabaseUrl", () => {
  it("prefers the direct connection, falls back to the pooled one", () => {
    assert.equal(
      scriptDatabaseUrl({
        DATABASE_URL_UNPOOLED: "direct",
        DATABASE_URL: "pooled",
      }),
      "direct",
    );
    assert.equal(scriptDatabaseUrl({ DATABASE_URL: "pooled" }), "pooled");
  });

  it("explains how to get a connection string when none is set", () => {
    assert.throws(() => scriptDatabaseUrl({}), /vercel env pull/);
  });
});

describe("database scripts (Postgres)", { skip: skipWithoutDb }, () => {
  const created: string[] = [];
  let admin: pg.Client;

  /** A fresh empty database and a connected client to it. */
  async function freshDb() {
    const name = `jc_script_${randomUUID().replaceAll("-", "")}`;
    await admin.query(`CREATE DATABASE ${name}`);
    created.push(name);
    const url = new URL(adminUrl);
    url.pathname = `/${name}`;
    const client = new pg.Client(pgConfig(url.toString()));
    await client.connect();
    return { client, url: url.toString() };
  }

  const count = async (client: pg.Client, table: string) =>
    Number(
      (await client.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n,
    );

  before(async () => {
    admin = new pg.Client(pgConfig(adminUrl));
    await admin.connect();
  });
  after(async () => {
    for (const name of created)
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  });

  it("applies every migration once, then reports the database is up to date", async () => {
    const { client } = await freshDb();
    try {
      const log: string[] = [];
      await migrate(client, migrationsDir, (line) => log.push(line));
      assert.ok(log.length > 0);
      assert.ok(log.every((line) => /^Applied \d{4}_\w+\.sql$/.test(line)));
      assert.equal(await count(client, "schema_migrations"), log.length);

      const again: string[] = [];
      await migrate(client, migrationsDir, (line) => again.push(line));
      assert.deepEqual(again, ["Database is up to date"]);
    } finally {
      await client.end();
    }
  });

  it("rolls back a failing migration and names it; earlier ones stay applied", async () => {
    const { client } = await freshDb();
    const dir = await mkdtemp(join(tmpdir(), "jc-migrate-"));
    await writeFile(join(dir, "0001_ok.sql"), "CREATE TABLE a (id int);");
    await writeFile(
      join(dir, "0002_bad.sql"),
      "CREATE TABLE b (id int); SELECT * FROM missing_table;",
    );
    try {
      await assert.rejects(
        migrate(client, dir, () => {}),
        (error: Error) => {
          assert.equal(error.message, "Migration 0002_bad.sql failed");
          assert.match(String((error.cause as Error).message), /missing_table/);
          return true;
        },
      );
      const tables = (
        await client.query(
          "SELECT table_name FROM information_schema.tables WHERE table_name IN ('a', 'b')",
        )
      ).rows.map((r) => r.table_name);
      assert.deepEqual(tables, ["a"]);
      assert.deepEqual(
        (await client.query("SELECT name FROM schema_migrations")).rows,
        [{ name: "0001_ok.sql" }],
      );
    } finally {
      await client.end();
    }
  });

  describe("seedReference", () => {
    let client: pg.Client;
    before(async () => {
      ({ client } = await freshDb());
      await migrate(client, migrationsDir, () => {});
    });
    after(() => client.end());

    it("loads the reference data and can run again without duplicates", async () => {
      const summary = await seedReference(client);
      const professions = reference.professionGroups.reduce(
        (sum, group) => sum + group.children.length,
        0,
      );
      assert.match(summary, new RegExp(`^Seeded ${professions} professions, `));
      const before = await count(client, "geo_areas");
      assert.equal(
        before,
        reference.countryCodes.length +
          reference.regions.length +
          reference.cities.length,
      );
      const ukraine = await client.query(
        "SELECT labels FROM geo_areas WHERE code = 'UA'",
      );
      assert.deepEqual(ukraine.rows[0].labels, {
        en: "Ukraine",
        uk: "Україна",
      });

      await seedReference(client);
      assert.equal(await count(client, "geo_areas"), before);
    });

    it("hides countries dropped from the list instead of deleting them", async () => {
      const fewer: ReferenceData = {
        ...reference,
        countryCodes: reference.countryCodes.filter((code) => code !== "AD"),
      };
      await seedReference(client, fewer);
      const { rows } = await client.query(
        "SELECT is_active FROM geo_areas WHERE code = 'AD'",
      );
      assert.deepEqual(rows, [{ is_active: false }]);
      await seedReference(client); // back to the full list
    });

    it("refuses a city in an unknown country and leaves nothing half-done", async () => {
      const broken: ReferenceData = {
        ...reference,
        professionGroups: [
          {
            code: "zz_group",
            labels: { en: "Z", uk: "Z" },
            children: [["zz_child", "Z", "Z"]],
          },
        ],
        cities: [["ZZ", "NOWHERE", "Nowhere", "Ніде"]],
      };
      await assert.rejects(
        seedReference(client, broken),
        /Unknown country code ZZ/,
      );
      const { rows } = await client.query(
        "SELECT 1 FROM professions WHERE code LIKE 'zz_%'",
      );
      assert.equal(rows.length, 0);
    });

    it("fails loudly when a write silently returns no row", async () => {
      // A trigger that swallows writes: the seed must not carry on with a missing id.
      await client.query(`
        CREATE FUNCTION swallow() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
        CREATE TRIGGER swallow BEFORE INSERT OR UPDATE ON salary_periods
          FOR EACH ROW EXECUTE FUNCTION swallow();`);
      try {
        await assert.rejects(seedReference(client), /Upsert returned no row/);
      } finally {
        await client.query(
          "DROP TRIGGER swallow ON salary_periods; DROP FUNCTION swallow();",
        );
      }
    });
  });

  it("the CLI entry points migrate and seed the configured database", async () => {
    const { client, url } = await freshDb();
    const log = mock.method(console, "log", () => {});
    process.env.DATABASE_URL_UNPOOLED = url;
    try {
      await import("./migrate.ts");
      await import("./seed.ts");
      const lines = log.mock.calls.map((call) => String(call.arguments[0]));
      assert.ok(lines.some((line) => line.startsWith("Applied 0001_")));
      assert.ok(lines.at(-1)?.startsWith("Seeded "));
      assert.ok((await count(client, "professions")) > 0);
    } finally {
      delete process.env.DATABASE_URL_UNPOOLED;
      log.mock.restore();
      await client.end();
    }
  });
});
