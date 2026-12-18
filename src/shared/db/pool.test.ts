import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  closeTestDb,
  db,
  openTestDb,
  skipWithoutDb,
} from "../../domain/test-db.ts";

describe("pool and transactions (Postgres)", { skip: skipWithoutDb }, () => {
  let pool: typeof import("./pool.ts");
  before(async () => {
    await openTestDb();
    pool = await import("./pool.ts");
    await db.query("CREATE TABLE tx_probe (n int)");
  });
  after(closeTestDb);
  beforeEach(() => db.query("TRUNCATE tx_probe"));

  it("hands out one shared pool per process", () => {
    assert.equal(pool.getPool(), pool.getPool());
  });

  it("commits the work and returns the callback's result", async () => {
    const result = await pool.withTransaction(async (client) => {
      await client.query("INSERT INTO tx_probe VALUES (1)");
      return "done";
    });
    assert.equal(result, "done");
    assert.equal((await db.query("SELECT n FROM tx_probe")).rows.length, 1);
  });

  it("rolls everything back when the callback throws, and rethrows", async () => {
    await assert.rejects(
      pool.withTransaction(async (client) => {
        await client.query("INSERT INTO tx_probe VALUES (1)");
        throw new Error("boom");
      }),
      /boom/,
    );
    assert.equal((await db.query("SELECT n FROM tx_probe")).rows.length, 0);
  });

  it("runs at the requested isolation level (READ COMMITTED by default)", async () => {
    const level = (isolation?: "REPEATABLE READ") =>
      pool.withTransaction(
        async (client) =>
          (await client.query("SHOW transaction_isolation")).rows[0]
            .transaction_isolation,
        isolation,
      );
    assert.equal(await level(), "read committed");
    assert.equal(await level("REPEATABLE READ"), "repeatable read");
  });

  it("returns the connection to the pool even after a failure", async () => {
    const p = pool.getPool();
    for (let i = 0; i < 8; i++)
      await pool
        .withTransaction(async () => {
          throw new Error("x");
        })
        .catch(() => {});
    assert.equal(p.totalCount - p.idleCount, 0);
  });
});
