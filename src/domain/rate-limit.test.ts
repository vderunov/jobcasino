import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { hit } from "./rate-limit.ts";
import { closeTestDb, db, openTestDb, skipWithoutDb } from "./test-db.ts";

describe("rate limit (Postgres)", { skip: skipWithoutDb }, () => {
  before(openTestDb);
  after(closeTestDb);
  beforeEach(() => db.query("TRUNCATE app_rate_limits"));

  it("allows up to max hits in a window, then refuses", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await hit(db, "user:a", 3, 60));
    assert.deepEqual(results, [true, true, true, false]);
    assert.equal(await hit(db, "user:b", 3, 60), true, "keys are independent");
  });

  it("counts parallel hits exactly", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => hit(db, "user:c", 5, 60)),
    );
    assert.equal(results.filter(Boolean).length, 5);
  });

  it("starts a new window once the old one is over", async () => {
    for (let i = 0; i < 3; i++) await hit(db, "user:d", 3, 60);
    assert.equal(await hit(db, "user:d", 3, 60), false);
    await db.query(
      "UPDATE app_rate_limits SET window_started_at = now() - interval '61 seconds'",
    );
    assert.equal(await hit(db, "user:d", 3, 60), true);
  });
});
