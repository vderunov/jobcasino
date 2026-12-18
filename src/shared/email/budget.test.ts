import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  closeTestDb,
  db,
  openTestDb,
  resetData,
  skipWithoutDb,
} from "../../domain/test-db.ts";

describe("email budget (Postgres)", { skip: skipWithoutDb }, () => {
  let emailAllowed: (to: string) => Promise<boolean>;
  before(async () => {
    await openTestDb();
    ({ emailAllowed } = await import("./budget.ts"));
  });
  after(closeTestDb);
  beforeEach(resetData);

  it("allows 3 emails an hour to one address, however it is typed", async () => {
    const results = [];
    for (const to of [
      "ada@example.com",
      " ADA@example.com",
      "Ada@Example.com ",
      "ada@example.com",
    ])
      results.push(await emailAllowed(to));
    assert.deepEqual(results, [true, true, true, false]);
    assert.equal(await emailAllowed("bob@example.com"), true);
  });

  it("never stores the address itself", async () => {
    await emailAllowed("ada@example.com");
    const { rows } = await db.query<{ key: string }>(
      "SELECT key FROM app_rate_limits",
    );
    assert.ok(rows.length > 0);
    assert.ok(rows.every((row) => !row.key.includes("ada")));
  });

  it("stops at 90 a day across all addresses", async () => {
    await db.query(
      "INSERT INTO app_rate_limits (key, window_started_at, hits) VALUES ('email:day', now(), 90)",
    );
    assert.equal(await emailAllowed("new@example.com"), false);
  });

  it("stops at 2,800 in 30 days, below Resend Free's monthly cap", async () => {
    await db.query(
      "INSERT INTO app_rate_limits (key, window_started_at, hits) VALUES ('email:month', now(), 2800)",
    );
    assert.equal(await emailAllowed("new@example.com"), false);
  });
});
