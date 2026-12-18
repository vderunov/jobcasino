import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { spin } from "./roulette.ts";
import { loadSpinLog, meanPosition } from "./spin-log.ts";
import {
  candidate,
  closeTestDb,
  company,
  db,
  openTestDb,
  opportunity,
  resetData,
  runTx,
  skipWithoutDb,
  user,
} from "./test-db.ts";

describe("meanPosition", () => {
  it("is 0.5 for picks spread evenly over the pool, null without spins", () => {
    const spins = [0, 1, 2, 3].map((i) => ({
      eligible_count: 4,
      selected_index: i,
    }));
    assert.equal(meanPosition(spins), 0.5);
    assert.equal(meanPosition([]), null);
  });
});

describe("spin log (Postgres)", { skip: skipWithoutDb }, () => {
  before(openTestDb);
  after(closeTestDb);
  beforeEach(resetData);

  it("shows both sides with odds and hash, and nothing that identifies anyone", async () => {
    const ownerId = await user();
    const opportunityId = await opportunity({
      companyId: await company({ ownerId }),
    });
    const candidateUser = await user();
    const candidateId = await candidate({ userId: candidateUser });
    await spin(runTx, {
      side: { kind: "candidate", candidateId },
      actorUserId: candidateUser,
      idempotencyKey: randomUUID(),
    });
    await candidate();
    await spin(runTx, {
      side: { kind: "opportunity", opportunityId },
      actorUserId: ownerId,
      idempotencyKey: randomUUID(),
    });

    const log = await loadSpinLog(db, "en");
    assert.deepEqual(log.map((s) => s.side).sort(), ["candidate", "employer"]);
    for (const row of log) {
      assert.deepEqual(Object.keys(row).sort(), [
        "eligible_count",
        "minute",
        "pool_hash",
        "profession",
        "rules_version",
        "selected_index",
        "side",
      ]);
      assert.equal(row.minute.getSeconds(), 0);
      assert.equal(row.minute.getMilliseconds(), 0);
      assert.match(row.pool_hash, /^[0-9a-f]{64}$/);
    }
    const text = JSON.stringify(log);
    for (const id of [ownerId, opportunityId, candidateUser, candidateId])
      assert.equal(text.includes(id), false);
  });
});
