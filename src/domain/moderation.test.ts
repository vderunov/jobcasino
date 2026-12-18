import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { loadIntros } from "./intros.ts";
import { candidatePool, opportunityPool } from "./matching.ts";
import { block, REPORTS_TO_SUSPEND, report } from "./moderation.ts";
import { respondToIntro, type Side, spin } from "./roulette.ts";
import {
  candidate,
  closeTestDb,
  company,
  db,
  openTestDb,
  opportunity,
  resetData,
  runReadCommitted,
  runTx,
  skipWithoutDb,
  user,
} from "./test-db.ts";

/** A candidate who spun once and got a request to the only open role: returns the intro. */
async function candidateWithIntro({ trusted = true } = {}) {
  const userId = await user();
  const candidateId = await candidate({ userId });
  const side: Side = { kind: "candidate", candidateId };
  const result = await spin(runTx, {
    side,
    actorUserId: userId,
    idempotencyKey: randomUUID(),
  });
  if (result.kind !== "spun")
    throw new Error(`expected a spin, got ${result.kind}`);
  if (trusted) await trust(userId, "candidate");
  return { userId, candidateId, introId: result.introId };
}

/**
 * Makes a reporter trusted: an account older than a week that has met another company or
 * candidate (an old intro, kept out of every roulette pool).
 */
async function trust(userId: string, as: "candidate" | "employer") {
  await db.query(
    "UPDATE users SET created_at = now() - interval '8 days' WHERE id = $1",
    [userId],
  );
  const other =
    as === "candidate"
      ? {
          opportunityId: await opportunity({
            companyId: await company(),
            status: "closed",
          }),
          candidateId: (
            await db.query<{ id: string }>(
              "SELECT id FROM candidate_profiles WHERE user_id = $1",
              [userId],
            )
          ).rows[0]?.id,
        }
      : {
          opportunityId: (
            await db.query<{ id: string }>(
              `SELECT o.id FROM opportunities o
                 JOIN company_members m ON m.company_id = o.company_id
                WHERE m.user_id = $1 LIMIT 1`,
              [userId],
            )
          ).rows[0]?.id,
          candidateId: await candidate({ openToIntros: false }),
        };
  await db.query(
    `INSERT INTO introduction_requests
       (opportunity_id, candidate_id, initiator_type, initiator_user_id, status, expires_at)
     VALUES ($1, $2, $3, $4, 'declined', now())`,
    [other.opportunityId, other.candidateId, as, userId],
  );
}

async function status(table: "introduction_requests", id: string) {
  const { rows } = await db.query<{ status: string }>(
    `SELECT status FROM ${table} WHERE id = $1`,
    [id],
  );
  return rows[0]?.status;
}

const suspended = async (
  table: "companies" | "candidate_profiles",
  id: string,
) =>
  (
    await db.query<{ s: boolean }>(
      `SELECT suspended_at IS NOT NULL AS s FROM ${table} WHERE id = $1`,
      [id],
    )
  ).rows[0]?.s;

describe("block and report (Postgres)", { skip: skipWithoutDb }, () => {
  before(openTestDb);
  after(closeTestDb);
  beforeEach(resetData);

  it("a candidate's block covers every role of the company, both ways, and closes the waiting request", async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    const role = await opportunity({ companyId });
    const me = await candidateWithIntro();
    const otherRole = await opportunity({ companyId });
    const elsewhere = await opportunity();

    assert.equal(
      await block(runReadCommitted, { introId: me.introId, userId: me.userId }),
      "ok",
    );
    assert.equal(await status("introduction_requests", me.introId), "declined");
    assert.deepEqual(await opportunityPool(db, me.candidateId, []), [
      elsewhere,
    ]);
    assert.deepEqual(await candidatePool(db, role, []), []);
    assert.deepEqual(await candidatePool(db, otherRole, []), []);
    assert.equal(
      await block(runReadCommitted, { introId: me.introId, userId: me.userId }),
      "ok",
      "blocking twice is harmless",
    );
  });

  it("an employer's block hides the candidate from all the company's roles", async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    await opportunity({ companyId });
    const me = await candidateWithIntro();
    const otherRole = await opportunity({ companyId });

    await block(runReadCommitted, { introId: me.introId, userId: ownerId });
    assert.deepEqual(await candidatePool(db, otherRole, []), []);
    const { rows } = await db.query("SELECT blocked_by FROM blocks");
    assert.deepEqual(rows, [{ blocked_by: "company" }]);
  });

  it("only the two sides of an introduction can block or report", async () => {
    await opportunity();
    const me = await candidateWithIntro();
    const stranger = await user();
    assert.equal(
      await block(runReadCommitted, { introId: me.introId, userId: stranger }),
      "not_found",
    );
    assert.equal(
      await report(runReadCommitted, {
        introId: me.introId,
        userId: stranger,
        reason: "spam",
        details: null,
      }),
      "not_found",
    );
    assert.equal((await db.query("SELECT 1 FROM blocks")).rows.length, 0);
  });

  it(`${REPORTS_TO_SUSPEND} reports from different users suspend a company; repeats count once`, async () => {
    const companyId = await company();
    await opportunity({ companyId });
    const reporters: Awaited<ReturnType<typeof candidateWithIntro>>[] = [];
    for (let i = 0; i < REPORTS_TO_SUSPEND; i++)
      reporters.push(await candidateWithIntro());
    const fileReport = (r: (typeof reporters)[number]) =>
      report(runReadCommitted, {
        introId: r.introId,
        userId: r.userId,
        reason: "fake",
        details: "Asked for a fee",
      });

    const [first, second, third] = reporters;
    if (!first || !second || !third) throw new Error("no reporters");
    await fileReport(first);
    await fileReport(first);
    await fileReport(second);
    assert.equal(await suspended("companies", companyId), false);
    await fileReport(third);
    assert.equal(await suspended("companies", companyId), true);

    // Out of the roulette for everyone, not only for the reporters.
    const fresh = await candidate();
    assert.deepEqual(await opportunityPool(db, fresh, []), []);
  });

  it("parallel reports still reach the threshold", async () => {
    const companyId = await company();
    await opportunity({ companyId });
    const reporters: Awaited<ReturnType<typeof candidateWithIntro>>[] = [];
    for (let i = 0; i < REPORTS_TO_SUSPEND; i++)
      reporters.push(await candidateWithIntro());

    await Promise.all(
      reporters.map((r) =>
        report(runReadCommitted, {
          introId: r.introId,
          userId: r.userId,
          reason: "spam",
          details: null,
        }),
      ),
    );
    assert.equal(await suspended("companies", companyId), true);
  });

  it("reports from new accounts or accounts that met no one else don't suspend", async () => {
    const companyId = await company();
    await opportunity({ companyId });
    const fresh = await candidateWithIntro({ trusted: false });
    // Old account, but its only intro is with the reported company.
    const lonely = await candidateWithIntro({ trusted: false });
    await db.query(
      "UPDATE users SET created_at = now() - interval '30 days' WHERE id = $1",
      [lonely.userId],
    );
    const trusted = await candidateWithIntro();
    for (const r of [fresh, lonely, trusted])
      await report(runReadCommitted, {
        introId: r.introId,
        userId: r.userId,
        reason: "fake",
        details: null,
      });
    assert.equal(await suspended("companies", companyId), false);
    // All three are still on file for manual review.
    const { rows } = await db.query(
      "SELECT 1 FROM reports WHERE company_id = $1",
      [companyId],
    );
    assert.equal(rows.length, 3);
  });

  it("a block hides the contacts of an accepted intro from both sides", async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    await opportunity({ companyId });
    const { userId, introId } = await candidateWithIntro({ trusted: false });
    assert.equal(
      await respondToIntro(runTx, {
        introId,
        userId: ownerId,
        action: "accept",
      }),
      "ok",
    );
    const contacts = async (viewer: string) => {
      const [intro] = await loadIntros(db, viewer, "en");
      return [intro?.candidate_email, intro?.employer_email];
    };
    assert.ok((await contacts(userId)).every(Boolean));

    await block(runReadCommitted, { introId, userId });
    assert.deepEqual(await contacts(userId), [null, null]);
    assert.deepEqual(await contacts(ownerId), [null, null]);
  });

  it("employers' reports suspend a candidate", async () => {
    const target = await candidateWithIntroFromEmployers(REPORTS_TO_SUSPEND);
    assert.equal(await suspended("candidate_profiles", target), true);
  });
});

/** One candidate receives a request from each of `n` companies, and each company reports them. */
async function candidateWithIntroFromEmployers(n: number) {
  const candidateId = await candidate();
  for (let i = 0; i < n; i++) {
    const ownerId = await user();
    const opportunityId = await opportunity({
      companyId: await company({ ownerId }),
    });
    const result = await spin(runTx, {
      side: { kind: "opportunity", opportunityId },
      actorUserId: ownerId,
      idempotencyKey: randomUUID(),
    });
    if (result.kind !== "spun")
      throw new Error(`expected a spin, got ${result.kind}`);
    await trust(ownerId, "employer");
    await report(runReadCommitted, {
      introId: result.introId,
      userId: ownerId,
      reason: "abusive",
      details: null,
    });
  }
  return candidateId;
}
