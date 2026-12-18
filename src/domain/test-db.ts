// Shared setup for integration tests: a throwaway Postgres database with all migrations,
// minimal reference data and factories. Not a test file itself (no ".test.").
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadMigrations } from "../../scripts/migrations.ts";
import { pgConfig } from "../shared/db/connection.ts";
import type { RunTx } from "./roulette.ts";

/** Empty when integration tests must be skipped. */
export const adminUrl = process.env.TEST_DATABASE_URL ?? "";
export const skipWithoutDb = adminUrl ? false : "TEST_DATABASE_URL is not set";

const dbName = `jc_test_${randomUUID().replaceAll("-", "")}`;
const migrationsDir = fileURLToPath(
  new URL("../../db/migrations", import.meta.url),
);

let admin: pg.Client | undefined;
export let db: pg.Pool;
/** Connection string of this file's database, for app code that opens its own pool. */
export let testUrl = "";
export const ref: Record<string, string> = {};

/** Creates the database, applies migrations, seeds reference data. Call in before(). */
export async function openTestDb() {
  admin = new pg.Client(pgConfig(adminUrl));
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  const url = new URL(adminUrl);
  url.pathname = `/${dbName}`;
  testUrl = url.toString();
  // App modules (getPool, Better Auth) read DATABASE_URL when first used: point them here.
  process.env.DATABASE_URL = testUrl;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-00";
  db = new pg.Pool({ ...pgConfig(testUrl), max: 6 });
  for (const m of await loadMigrations(migrationsDir)) await db.query(m.sql);
  await seedReference();
}

/** Drops the database. Call in after(). */
export async function closeTestDb() {
  await db?.end();
  // The app pool (getPool) is per process: close it too, or the DROP below waits on it.
  const appPool = (globalThis as { jcPool?: pg.Pool }).jcPool;
  if (appPool) {
    delete (globalThis as { jcPool?: pg.Pool }).jcPool;
    await appPool.end();
  }
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  }
}

/** Removes users, companies and everything hanging off them. Call in beforeEach(). */
export async function resetData() {
  await db.query("TRUNCATE users, companies, app_rate_limits CASCADE");
}

/** Same transaction shape as the app: REPEATABLE READ, rollback on error. */
export const runTx: RunTx = async (fn) => {
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

/** READ COMMITTED, as withTransaction() runs by default in the app. */
export const runReadCommitted: RunTx = async (fn) => {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

async function insertId(sql: string, params: unknown[] = []) {
  const { rows } = await db.query<{ id: string }>(
    `${sql} RETURNING id`,
    params,
  );
  const id = rows[0]?.id;
  if (!id) throw new Error(`no id from: ${sql}`);
  return id;
}

async function seedReference() {
  for (const code of ["backend", "designer"])
    ref[code] = await insertId(
      'INSERT INTO professions (code, labels) VALUES ($1, \'{"en":"x"}\')',
      [code],
    );
  for (const [code, requiresArea] of [
    ["worldwide_remote", false],
    ["location_restricted_remote", true],
    ["hybrid", true],
    ["on_site", true],
  ] as const)
    ref[code] = await insertId(
      'INSERT INTO workplace_modes (code, labels, requires_area) VALUES ($1, \'{"en":"x"}\', $2)',
      [code, requiresArea],
    );
  for (const code of ["DE", "FR", "UA"])
    ref[code] = await insertId(
      "INSERT INTO geo_areas (code, type, labels) VALUES ($1, 'country', '{\"en\":\"x\"}')",
      [code],
    );
  ref.EU = await insertId(
    "INSERT INTO geo_areas (code, type, labels) VALUES ('EU', 'region', '{\"en\":\"x\"}')",
  );
  for (const code of ["DE-BERLIN", "DE-MUNICH"])
    ref[code] = await insertId(
      "INSERT INTO geo_areas (code, type, labels, parent_id) VALUES ($1, 'city', '{\"en\":\"x\"}', $2)",
      [code, ref.DE],
    );
  for (const [area, country] of [
    ["DE", "DE"],
    ["FR", "FR"],
    ["UA", "UA"],
    ["EU", "DE"],
    ["EU", "FR"],
  ] as const)
    await db.query(
      "INSERT INTO geo_area_countries (area_id, country_id) VALUES ($1, $2)",
      [ref[area], ref[country]],
    );
  ref.USD = await insertId(
    "INSERT INTO salary_currencies (code, label) VALUES ('USD', 'USD')",
  );
  ref.monthly = await insertId(
    "INSERT INTO salary_periods (code, labels) VALUES ('monthly', '{\"en\":\"x\"}')",
  );
}

export const user = () =>
  insertId("INSERT INTO users (email) VALUES ($1)", [
    `${randomUUID()}@example.com`,
  ]);

export async function candidate(
  o: {
    userId?: string;
    profession?: string;
    country?: string;
    city?: string;
    modes?: string[];
    salary?: number;
    includeUndisclosed?: boolean;
    openToIntros?: boolean;
    available?: boolean;
    active?: boolean;
  } = {},
) {
  const withSalary = o.salary !== undefined;
  const id = await insertId(
    `INSERT INTO candidate_profiles (
       user_id, profession_id, country_id, city_id, salary_min_amount, salary_currency_id, salary_period_id,
       include_undisclosed_salary, open_to_intros, availability_status, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      o.userId ?? (await user()),
      ref[o.profession ?? "backend"],
      ref[o.country ?? "DE"],
      o.city ? ref[o.city] : null,
      o.salary ?? null,
      withSalary ? ref.USD : null,
      withSalary ? ref.monthly : null,
      o.includeUndisclosed ?? true,
      o.openToIntros ?? true,
      (o.available ?? true) ? "available" : "unavailable",
      o.active ?? true,
    ],
  );
  for (const mode of o.modes ?? ["worldwide_remote"])
    await db.query(
      "INSERT INTO candidate_workplace_preferences (candidate_id, workplace_mode_id) VALUES ($1, $2)",
      [id, ref[mode]],
    );
  return id;
}

export async function company(
  o: { ownerId?: string; suspended?: boolean } = {},
) {
  const ownerId = o.ownerId ?? (await user());
  const id = await insertId(
    "INSERT INTO companies (name, created_by_user_id, status) VALUES ('Acme', $1, $2)",
    [ownerId, o.suspended ? "suspended" : "active"],
  );
  await db.query(
    "INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'owner')",
    [id, ownerId],
  );
  return id;
}

export async function opportunity(
  o: {
    companyId?: string;
    profession?: string;
    status?: string;
    expiresAt?: string;
    salaryMin?: number;
    salaryMax?: number;
    options?: { mode: string; areas?: string[] }[];
  } = {},
) {
  const companyId = o.companyId ?? (await company());
  const withSalary = o.salaryMin !== undefined || o.salaryMax !== undefined;
  const id = await insertId(
    `INSERT INTO opportunities (
       company_id, created_by_user_id, profession_id, salary_min_amount, salary_max_amount,
       salary_currency_id, salary_period_id, status, expires_at)
     VALUES ($1, (SELECT created_by_user_id FROM companies WHERE id = $1), $2, $3, $4, $5, $6, $7, $8)`,
    [
      companyId,
      ref[o.profession ?? "backend"],
      o.salaryMin ?? null,
      o.salaryMax ?? null,
      withSalary ? ref.USD : null,
      withSalary ? ref.monthly : null,
      o.status ?? "active",
      o.expiresAt ?? null,
    ],
  );
  for (const option of o.options ?? [{ mode: "worldwide_remote" }]) {
    const optionId = await insertId(
      "INSERT INTO opportunity_workplace_options (opportunity_id, workplace_mode_id) VALUES ($1, $2)",
      [id, ref[option.mode]],
    );
    for (const area of option.areas ?? [])
      await db.query(
        "INSERT INTO opportunity_workplace_areas (workplace_option_id, geo_area_id) VALUES ($1, $2)",
        [optionId, ref[area]],
      );
  }
  return id;
}
