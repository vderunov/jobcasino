import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { mockNextRequest, request } from "../../../../../test/next.ts";
import {
  candidate,
  closeTestDb,
  company,
  db,
  openTestDb,
  opportunity,
  resetData,
  skipWithoutDb,
  user,
} from "../../../../domain/test-db.ts";

mockNextRequest();

describe("GET /api/intros/unseen (Postgres)", { skip: skipWithoutDb }, () => {
  let GET: typeof import("./route.ts").GET;
  let signIn: typeof import("../../../../shared/auth/test-sign-in.ts").signIn;
  before(async () => {
    await openTestDb();
    ({ GET } = await import("./route.ts"));
    ({ signIn } = await import("../../../../shared/auth/test-sign-in.ts"));
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.headers = new Headers();
  });

  it("answers 401 with a zero count to a visitor without a session", async () => {
    const response = await GET();
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { count: 0 });
  });

  it("counts the waiting requests the user received and hasn't opened, never cached", async () => {
    const candidateUser = await user();
    const candidateId = await candidate({ userId: candidateUser });
    const ownerId = await user();
    const opportunityId = await opportunity({
      companyId: await company({ ownerId }),
    });
    await db.query(
      `INSERT INTO introduction_requests
         (opportunity_id, candidate_id, initiator_type, initiator_user_id, expires_at)
       VALUES ($1, $2, 'employer', $3, now() + interval '3 days')`,
      [opportunityId, candidateId, ownerId],
    );

    await signIn(candidateUser);
    const received = await GET();
    assert.equal(received.status, 200);
    assert.deepEqual(await received.json(), { count: 1 });
    assert.equal(received.headers.get("cache-control"), "private, no-store");

    // The sender has nothing to answer.
    await signIn(ownerId);
    assert.deepEqual(await (await GET()).json(), { count: 0 });
  });
});
