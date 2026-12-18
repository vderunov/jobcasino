// Integration tests for deleting an account against real Postgres.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { spin } from "./roulette.ts";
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

let deleteAccount: typeof import("./account.ts").deleteAccount;

const count = async (sql: string, params: unknown[] = []) =>
  Number(
    (await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`, params))
      .rows[0]?.n,
  );

describe("deleteAccount (Postgres)", { skip: skipWithoutDb }, () => {
  before(async () => {
    await openTestDb();
    // The app pool reads DATABASE_URL on first use: import once the test database is set.
    ({ deleteAccount } = await import("./account.ts"));
  });
  after(closeTestDb);
  beforeEach(resetData);

  it("a candidate: profile, spins and intros go; the employer they matched stays", async () => {
    const userId = await user();
    const candidateId = await candidate({ userId });
    const ownerId = await user();
    const companyId = await company({ ownerId });
    const opportunityId = await opportunity({ companyId });
    // Both sides spin, so the candidate has a spin of their own and an intro either way.
    const mine = await spin(runTx, {
      side: { kind: "candidate", candidateId },
      actorUserId: userId,
      idempotencyKey: randomUUID(),
    });
    assert.equal(mine.kind, "spun");
    await db.query(
      "INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 day')",
      [userId, randomUUID()],
    );

    await deleteAccount(userId);

    assert.equal(await count("users WHERE id = $1", [userId]), 0);
    assert.equal(await count("sessions WHERE user_id = $1", [userId]), 0);
    assert.equal(await count("candidate_profiles"), 0);
    assert.equal(await count("introduction_requests"), 0);
    assert.equal(await count("roulette_spins"), 0);
    // The other side is untouched.
    assert.equal(await count("companies WHERE id = $1", [companyId]), 1);
    assert.equal(
      await count("opportunities WHERE id = $1", [opportunityId]),
      1,
    );
  });

  it("the only member of a company takes the company and its roles along", async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    await opportunity({ companyId });
    const otherCompany = await company();

    await deleteAccount(ownerId);

    assert.equal(await count("companies WHERE id = $1", [companyId]), 0);
    assert.equal(
      await count("opportunities WHERE company_id = $1", [companyId]),
      0,
    );
    assert.equal(await count("companies WHERE id = $1", [otherCompany]), 1);
  });

  it("a shared company stays, handed to the next owner, then admin, then the oldest member", async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    const opportunityId = await opportunity({ companyId });
    const [recruiter, admin] = [await user(), await user()];
    for (const [member, role] of [
      [recruiter, "recruiter"],
      [admin, "admin"],
    ])
      await db.query(
        "INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, $3)",
        [companyId, member, role],
      );

    await deleteAccount(ownerId);

    const by = async (table: string, id: string) =>
      (
        await db.query(
          `SELECT created_by_user_id FROM ${table} WHERE id = $1`,
          [id],
        )
      ).rows[0]?.created_by_user_id;
    assert.equal(await by("companies", companyId), admin);
    assert.equal(await by("opportunities", opportunityId), admin);
    assert.equal(
      await count("company_members WHERE company_id = $1", [companyId]),
      2,
    );
  });

  it("a company created by the user but run by others is handed over too", async () => {
    const creator = await user();
    const companyId = await company({ ownerId: creator });
    const other = await user();
    await db.query(
      "UPDATE company_members SET user_id = $2 WHERE company_id = $1",
      [companyId, other],
    );

    await deleteAccount(creator);

    assert.equal(
      (
        await db.query(
          "SELECT created_by_user_id FROM companies WHERE id = $1",
          [companyId],
        )
      ).rows[0]?.created_by_user_id,
      other,
    );
  });

  it("an unknown user changes nothing", async () => {
    await company();
    await deleteAccount(randomUUID());
    assert.equal(await count("companies"), 1);
    assert.equal(await count("users"), 1);
  });
});
