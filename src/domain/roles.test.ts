import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { spin } from "./roulette.ts";
import {
  candidate,
  closeTestDb,
  company,
  openTestDb,
  opportunity,
  resetData,
  runTx,
  skipWithoutDb,
  user,
} from "./test-db.ts";

describe("roles and header data (Postgres)", { skip: skipWithoutDb }, () => {
  let roles: typeof import("./roles.ts");
  before(async () => {
    await openTestDb();
    roles = await import("./roles.ts");
  });
  after(closeTestDb);
  beforeEach(resetData);

  it("a new user is neither candidate nor employer", async () => {
    assert.deepEqual(await roles.loadRoles(await user()), {
      candidate: false,
      employer: false,
    });
  });

  it("sees each side the user has set up, and both at once", async () => {
    const userId = await user();
    await candidate({ userId });
    assert.deepEqual(await roles.loadRoles(userId), {
      candidate: true,
      employer: false,
    });
    await company({ ownerId: userId });
    assert.deepEqual(await roles.loadRoles(userId), {
      candidate: true,
      employer: true,
    });
  });

  it("the header badge counts requests waiting for the user", async () => {
    const candidateUser = await user();
    await candidate({ userId: candidateUser });
    const ownerId = await user();
    const opportunityId = await opportunity({
      companyId: await company({ ownerId }),
    });
    assert.deepEqual(await roles.loadNav(candidateUser), {
      candidate: true,
      employer: false,
      unseen: 0,
    });
    await spin(runTx, {
      side: { kind: "opportunity", opportunityId },
      actorUserId: ownerId,
      idempotencyKey: randomUUID(),
    });
    assert.equal((await roles.loadNav(candidateUser)).unseen, 1);
    assert.equal((await roles.loadNav(ownerId)).unseen, 0); // the sender isn't notified
  });
});
