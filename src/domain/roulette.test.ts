// Integration tests for spins and introductions against real Postgres.
// Needs TEST_DATABASE_URL (`pnpm db:test:up` starts one in Docker).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { countUnseenIntros, loadIntros, markIntrosSeen } from "./intros.ts";
import { opportunityPool } from "./matching.ts";
import {
  COMPANY_DAILY_SPINS,
  candidateSide,
  opportunitySide,
  poolHash,
  previewSpin,
  respondToIntro,
  type Side,
  spin,
  startNewSearch,
} from "./roulette.ts";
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

/** A candidate with a known user, ready to spin. */
async function spinningCandidate() {
  const userId = await user();
  const candidateId = await candidate({ userId });
  const side: Side = { kind: "candidate", candidateId };
  return { userId, candidateId, side };
}

/** An opportunity with a known owner, ready to spin. */
async function spinningOpportunity() {
  const ownerId = await user();
  const opportunityId = await opportunity({
    companyId: await company({ ownerId }),
  });
  const side: Side = { kind: "opportunity", opportunityId };
  return { ownerId, opportunityId, side };
}

const spinAs = (
  side: Side,
  actorUserId: string,
  random?: (max: number) => number,
  idempotencyKey = randomUUID(),
) => spin(runTx, { side, actorUserId, idempotencyKey, random });

async function introStatus(id: string) {
  const { rows } = await db.query<{ status: string }>(
    "SELECT status FROM introduction_requests WHERE id = $1",
    [id],
  );
  return rows[0]?.status;
}

async function opportunityOwner(opportunityId: string) {
  const { rows } = await db.query<{ user_id: string }>(
    `SELECT m.user_id FROM opportunities o JOIN company_members m ON m.company_id = o.company_id
      WHERE o.id = $1`,
    [opportunityId],
  );
  return rows[0]?.user_id ?? "";
}

describe("roulette (Postgres)", { skip: skipWithoutDb }, () => {
  before(openTestDb);
  after(closeTestDb);
  beforeEach(resetData);

  it("draws pool[random index] on the server and sends a pending request (§11.2, §19.9)", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await opportunity();
    await opportunity();
    const pool = await opportunityPool(db, me.candidateId);

    const result = await spinAs(me.side, me.userId, (max) => {
      assert.equal(max, 3);
      return 2;
    });

    assert.equal(result.kind, "spun");
    if (result.kind !== "spun") return;
    assert.equal(result.entityId, pool[2]);
    assert.equal(result.eligibleCount, 3);
    assert.equal(await introStatus(result.introId), "pending");
    const { rows } = await db.query(
      "SELECT pool_hash, random_source, spin_number FROM roulette_spins WHERE id = $1",
      [result.spinId],
    );
    assert.deepEqual(rows[0], {
      pool_hash: poolHash(pool),
      random_source: "node_crypto_v1",
      spin_number: 1,
    });
  });

  it("the same idempotency key never spins twice, even in parallel (§19.8)", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await opportunity();
    const key = randomUUID();

    const results = await Promise.all([
      spinAs(me.side, me.userId, undefined, key),
      spinAs(me.side, me.userId, undefined, key),
      spinAs(me.side, me.userId, undefined, key),
    ]);

    assert.ok(results.every((r) => r.kind === "spun"));
    assert.equal(new Set(results.map((r) => JSON.stringify(r))).size, 1);
    const { rows } = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM introduction_requests",
    );
    assert.equal(rows[0]?.n, 1);
  });

  it("one pending request per side: parallel spins give one request (§11.3)", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await opportunity();

    const results = await Promise.all([
      spinAs(me.side, me.userId),
      spinAs(me.side, me.userId),
    ]);

    assert.deepEqual(results.map((r) => r.kind).sort(), ["spun", "waiting"]);
    assert.deepEqual(await previewSpin(runTx, me.side), {
      eligibleCount: 1,
      waitingIntroId: results.find((r) => r.kind === "spun")?.introId,
      outOfSpins: false,
    });
  });

  it("New search does not open a second pending request: one per candidate, one per opportunity", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await opportunity();

    const first = await spinAs(me.side, me.userId);
    assert.ok(first.kind === "spun");
    await startNewSearch(runTx, me.side);
    assert.deepEqual(await spinAs(me.side, me.userId), {
      kind: "waiting",
      introId: first.introId,
    });
    assert.equal(
      (await previewSpin(runTx, me.side)).waitingIntroId,
      first.introId,
    );

    const employer = await spinningOpportunity();
    await candidate({ userId: await user() });
    await candidate({ userId: await user() });
    const hired = await spinAs(employer.side, employer.ownerId);
    assert.ok(hired.kind === "spun");
    await startNewSearch(runTx, employer.side);
    assert.equal(
      (await spinAs(employer.side, employer.ownerId)).kind,
      "waiting",
    );
  });

  it("requests a candidate receives do not block their own spin", async () => {
    const me = await spinningCandidate();
    const employer = await spinningOpportunity();
    await opportunity();

    const received = await spinAs(employer.side, employer.ownerId);
    assert.ok(received.kind === "spun");
    assert.equal(received.entityId, me.candidateId);
    assert.equal((await spinAs(me.side, me.userId)).kind, "spun");
  });

  it("the database refuses a second pending request of the same side", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await opportunity();
    const first = await spinAs(me.side, me.userId);
    assert.ok(first.kind === "spun");
    await assert.rejects(
      db.query(
        `INSERT INTO introduction_requests
           (opportunity_id, candidate_id, initiator_type, initiator_user_id, expires_at)
         SELECT o.id, $1, 'candidate', $2, now() + interval '1 day'
           FROM opportunities o WHERE o.id <> $3 LIMIT 1`,
        [me.candidateId, me.userId, first.entityId],
      ),
      { code: "23505" },
    );
  });

  it("drawn entities do not come back in the same search; New search brings back declined ones (§19.6)", async () => {
    const me = await spinningCandidate();
    const a = await opportunity();
    const b = await opportunity();

    const first = await spinAs(me.side, me.userId, () => 0);
    assert.ok(first.kind === "spun");
    assert.equal(
      await respondToIntro(runTx, {
        introId: first.introId,
        userId: await opportunityOwner(first.entityId),
        action: "decline",
      }),
      "ok",
    );
    const second = await spinAs(me.side, me.userId, () => 0);
    assert.ok(second.kind === "spun");
    assert.deepEqual([first.entityId, second.entityId].sort(), [a, b].sort());
    await respondToIntro(runTx, {
      introId: second.introId,
      userId: await opportunityOwner(second.entityId),
      action: "accept",
    });

    assert.equal((await spinAs(me.side, me.userId)).kind, "empty");

    await startNewSearch(runTx, me.side);
    const third = await spinAs(me.side, me.userId);
    // the accepted one stays excluded, the declined one may come back
    assert.ok(third.kind === "spun");
    assert.equal(third.entityId, first.entityId);
  });

  it("a pending request blocks the same pair from the other side (§19.7)", async () => {
    const me = await spinningCandidate();
    const employer = await spinningOpportunity();

    const mine = await spinAs(me.side, me.userId);
    assert.ok(mine.kind === "spun");
    assert.equal(mine.entityId, employer.opportunityId);

    assert.equal((await spinAs(employer.side, employer.ownerId)).kind, "empty");
  });

  it("a company spins at most COMPANY_DAILY_SPINS times a day across its roles", async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    const [a, b, c] = await Promise.all(
      [1, 2, 3].map(() => opportunity({ companyId })),
    );
    await candidate();
    await candidate();
    await db.query(
      "INSERT INTO app_rate_limits (key, window_started_at, hits) VALUES ($1, now(), $2)",
      [`company-spins:${companyId}`, COMPANY_DAILY_SPINS - 1],
    );
    const sideOf = (opportunityId = ""): Side => ({
      kind: "opportunity",
      opportunityId,
    });

    // Two roles race for the last spin: exactly one gets it.
    const results = await Promise.all([
      spinAs(sideOf(a), ownerId),
      spinAs(sideOf(b), ownerId),
    ]);
    assert.deepEqual(results.map((r) => r.kind).sort(), ["limit", "spun"]);
    assert.equal((await spinAs(sideOf(c), ownerId)).kind, "limit");
    assert.equal((await previewSpin(runTx, sideOf(c))).outOfSpins, true);

    const { rows } = await db.query("SELECT 1 FROM roulette_spins");
    assert.equal(rows.length, 1, "refused spins store nothing");

    // Candidates have no company limit; a new window gives spins back.
    const me = await spinningCandidate();
    assert.equal((await spinAs(me.side, me.userId)).kind, "spun");
    await db.query(
      "UPDATE app_rate_limits SET window_started_at = now() - interval '25 hours'",
    );
    assert.equal((await previewSpin(runTx, sideOf(c))).outOfSpins, false);
    assert.equal((await spinAs(sideOf(c), ownerId)).kind, "spun");
  });

  it("an empty pool stores nothing (§19.13)", async () => {
    const me = await spinningCandidate();
    await opportunity({ profession: "designer" });

    assert.deepEqual(await spinAs(me.side, me.userId), { kind: "empty" });
    const { rows } = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM roulette_spins",
    );
    assert.equal(rows[0]?.n, 0);
  });

  it("a random index outside the pool sends nothing (guard against a broken random source)", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await assert.rejects(
      spin(runTx, {
        side: me.side,
        actorUserId: me.userId,
        idempotencyKey: randomUUID(),
        random: (max) => max, // one past the end
      }),
      /random index outside the pool/,
    );
    const { rows } = await db.query<{ n: number }>(
      "SELECT (SELECT count(*) FROM roulette_spins) + (SELECT count(*) FROM introduction_requests) AS n",
    );
    assert.equal(Number(rows[0]?.n), 0);
  });

  it("a role that no longer exists previews an empty pool, not an error", async () => {
    await candidate();
    const preview = await previewSpin(runTx, {
      kind: "opportunity",
      opportunityId: randomUUID(),
    });
    assert.deepEqual(preview, {
      eligibleCount: 0,
      waitingIntroId: null,
      outOfSpins: false,
    });
  });

  it("availability is read at spin time (§19.10)", async () => {
    const employer = await spinningOpportunity();
    const off = await candidate();
    const on = await candidate();
    await db.query(
      "UPDATE candidate_profiles SET availability_status = 'unavailable' WHERE id = $1",
      [off],
    );

    const result = await spinAs(employer.side, employer.ownerId);
    assert.ok(result.kind === "spun");
    assert.equal(result.entityId, on);
  });

  it("only the receiving side accepts or declines; not-a-fit only after accept", async () => {
    const me = await spinningCandidate();
    const employer = await spinningOpportunity();
    const result = await spinAs(me.side, me.userId);
    assert.ok(result.kind === "spun");
    const introId = result.introId;

    const as = (userId: string, action: "accept" | "decline" | "not_a_fit") =>
      respondToIntro(runTx, { introId, userId, action });
    assert.equal(await as(await user(), "accept"), "not_found");
    assert.equal(await as(me.userId, "accept"), "not_allowed");
    assert.equal(await as(me.userId, "not_a_fit"), "not_allowed");
    assert.equal(await as(employer.ownerId, "accept"), "ok");
    assert.equal(await as(employer.ownerId, "decline"), "not_allowed");
    assert.equal(await as(me.userId, "not_a_fit"), "ok");
    assert.equal(await introStatus(introId), "not_a_fit");
  });

  it("contacts stay hidden until the request is accepted (§19.11)", async () => {
    const employer = await spinningOpportunity();
    const candidateUser = await user();
    await candidate({ userId: candidateUser });
    await db.query(
      "UPDATE candidate_profiles SET linkedin_url = 'https://www.linkedin.com/in/jane-doe'",
    );
    const result = await spinAs(employer.side, employer.ownerId);
    assert.ok(result.kind === "spun");

    const [before] = await loadIntros(db, employer.ownerId, "en");
    assert.equal(before?.candidate_email, null);
    assert.equal(before?.candidate_linkedin, null);
    assert.equal(before?.employer_email, null);
    assert.equal(before?.received, false);

    const [incoming] = await loadIntros(db, candidateUser, "en");
    assert.equal(incoming?.received, true);
    assert.equal(incoming?.as_candidate, true);
    assert.equal(
      await respondToIntro(runTx, {
        introId: result.introId,
        userId: candidateUser,
        action: "accept",
      }),
      "ok",
    );

    const [after] = await loadIntros(db, employer.ownerId, "en");
    assert.match(after?.candidate_email ?? "", /@example\.com$/);
    assert.equal(
      after?.candidate_linkedin,
      "https://www.linkedin.com/in/jane-doe",
    );
    assert.match(after?.employer_email ?? "", /@example\.com$/);
  });

  it("requests expire on access, without background jobs", async () => {
    const me = await spinningCandidate();
    await opportunity();
    await opportunity();
    const first = await spinAs(me.side, me.userId);
    assert.ok(first.kind === "spun");
    await db.query(
      "UPDATE introduction_requests SET expires_at = now() - interval '1 second'",
    );

    assert.deepEqual(await previewSpin(runTx, me.side), {
      eligibleCount: 1,
      waitingIntroId: null,
      outOfSpins: false,
    });
    assert.equal(await introStatus(first.introId), "expired");
    assert.equal(
      await respondToIntro(runTx, {
        introId: first.introId,
        userId: await opportunityOwner(first.entityId),
        action: "accept",
      }),
      "not_allowed",
    );
    assert.equal((await spinAs(me.side, me.userId)).kind, "spun");
  });

  it("unseen count covers only requests the user receives", async () => {
    const me = await spinningCandidate();
    const employer = await spinningOpportunity();
    await spinAs(me.side, me.userId);

    assert.equal(await countUnseenIntros(db, me.userId), 0);
    assert.equal(await countUnseenIntros(db, employer.ownerId), 1);
    await markIntrosSeen(db, employer.ownerId);
    assert.equal(await countUnseenIntros(db, employer.ownerId), 0);
  });

  it("sides belong to their owners", async () => {
    const me = await spinningCandidate();
    const employer = await spinningOpportunity();

    assert.deepEqual(await candidateSide(db, me.userId), me.side);
    assert.equal(await candidateSide(db, employer.ownerId), null);
    assert.deepEqual(
      await opportunitySide(db, employer.ownerId, employer.opportunityId),
      employer.side,
    );
    assert.equal(
      await opportunitySide(db, me.userId, employer.opportunityId),
      null,
    );
  });
});
