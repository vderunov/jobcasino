import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { mockNextRequest, redirectOf, request } from "../../../../test/next.ts";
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
} from "../../../domain/test-db.ts";

mockNextRequest();

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
};
const key = () => form({ idempotencyKey: randomUUID() });

/** A candidate and a company's role that can draw each other; nobody signed in yet. */
async function pair() {
  const candidateUser = await user();
  const candidateId = await candidate({ userId: candidateUser });
  const ownerId = await user();
  const companyId = await company({ ownerId });
  const opportunityId = await opportunity({ companyId });
  return { candidateUser, candidateId, ownerId, companyId, opportunityId };
}

/** An intro the employer sent to the candidate, waiting for the candidate's answer. */
const sentIntro = async (p: Awaited<ReturnType<typeof pair>>) =>
  (
    await db.query<{ id: string }>(
      `INSERT INTO introduction_requests
         (opportunity_id, candidate_id, initiator_type, initiator_user_id, expires_at)
       VALUES ($1, $2, 'employer', $3, now() + interval '3 days') RETURNING id`,
      [p.opportunityId, p.candidateId, p.ownerId],
    )
  ).rows[0]?.id as string;

const introStatus = async (id: string) =>
  (
    await db.query<{ status: string }>(
      "SELECT status FROM introduction_requests WHERE id = $1",
      [id],
    )
  ).rows[0]?.status;

describe("roulette actions (Postgres)", { skip: skipWithoutDb }, () => {
  let actions: typeof import("./roulette-actions.ts");
  let signIn: typeof import("../../../shared/auth/test-sign-in.ts").signIn;
  before(async () => {
    await openTestDb();
    actions = await import("./roulette-actions.ts");
    ({ signIn } = await import("../../../shared/auth/test-sign-in.ts"));
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.headers = new Headers();
  });

  describe("spinAction", () => {
    it("a candidate spins and the drawn role gets a request", async () => {
      const p = await pair();
      await signIn(p.candidateUser);
      const result = await actions.spinAction("en", {}, null, key());
      assert.equal(result?.kind, "spun");
      assert.equal(result?.kind === "spun" && result.entityId, p.opportunityId);
      assert.equal(
        result?.kind === "spun" && (await introStatus(result.introId)),
        "pending",
      );
    });

    it("an employer spins for a role of their own company", async () => {
      const p = await pair();
      await signIn(p.ownerId);
      const result = await actions.spinAction(
        "en",
        { opportunityId: p.opportunityId },
        null,
        key(),
      );
      assert.equal(result?.kind === "spun" && result.entityId, p.candidateId);
    });

    it("spins nothing for someone else's role, a malformed role id, or a user without a profile", async () => {
      const p = await pair();
      const stranger = await user();
      await signIn(stranger);
      for (const target of [
        { opportunityId: p.opportunityId },
        { opportunityId: "1; DROP" },
        {},
      ])
        assert.equal(await actions.spinAction("en", target, null, key()), null);
      const { rows } = await db.query("SELECT 1 FROM roulette_spins");
      assert.equal(rows.length, 0);
    });

    it("needs a well-formed idempotency key", async () => {
      const p = await pair();
      await signIn(p.candidateUser);
      assert.equal(await actions.spinAction("en", {}, null, form({})), null);
      assert.equal(
        await actions.spinAction(
          "en",
          {},
          null,
          form({ idempotencyKey: "abc" }),
        ),
        null,
      );
    });

    it("ignores an unknown locale; a visitor goes to sign-in and back to the spin page", async () => {
      assert.equal(await actions.spinAction("xx", {}, null, key()), null);
      const id = randomUUID();
      assert.equal(
        await redirectOf(() =>
          actions.spinAction("uk", { opportunityId: id }, null, key()),
        ),
        `/uk/sign-in?next=${encodeURIComponent(`/uk/employer/opportunities/${id}/roulette`)}`,
      );
    });
  });

  describe("newSearchAction", () => {
    it("closes the open search and reloads the spin page", async () => {
      const p = await pair();
      await signIn(p.ownerId);
      await actions.spinAction(
        "en",
        { opportunityId: p.opportunityId },
        null,
        key(),
      );
      const path = `/en/employer/opportunities/${p.opportunityId}/roulette`;
      assert.equal(
        await redirectOf(() =>
          actions.newSearchAction("en", { opportunityId: p.opportunityId }),
        ),
        path,
      );
      const { rows } = await db.query("SELECT status FROM roulette_searches");
      assert.deepEqual(rows, [{ status: "closed" }]);
    });

    it("for a user without a side it only reloads; unknown locale does nothing", async () => {
      await signIn(await user());
      assert.equal(
        await redirectOf(() => actions.newSearchAction("en", {})),
        "/en/candidate/roulette",
      );
      assert.equal(await actions.newSearchAction("xx", {}), undefined);
    });
  });

  describe("respondAction", () => {
    it("the receiving candidate accepts", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.candidateUser);
      assert.equal(
        await redirectOf(() =>
          actions.respondAction("en", intro, form({ action: "accept" })),
        ),
        // Names the card and the answer, so the page puts focus back on that card.
        `/en/intros?answered=${intro}&did=accept`,
      );
      assert.equal(await introStatus(intro), "accepted");
    });

    it("the sender can't answer their own request", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.ownerId);
      assert.equal(
        await redirectOf(() =>
          actions.respondAction("en", intro, form({ action: "accept" })),
        ),
        "/en/intros?error=1",
      );
      assert.equal(await introStatus(intro), "pending");
    });

    it("rejects unknown actions and malformed ids without touching anything", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.candidateUser);
      assert.equal(
        await redirectOf(() =>
          actions.respondAction("en", intro, form({ action: "delete" })),
        ),
        "/en/intros",
      );
      assert.equal(
        await redirectOf(() =>
          actions.respondAction("en", "nope", form({ action: "accept" })),
        ),
        "/en/intros",
      );
      assert.equal(await introStatus(intro), "pending");
      assert.equal(
        await actions.respondAction("xx", intro, form({ action: "accept" })),
        undefined,
      );
    });
  });

  describe("blockAction", () => {
    it("blocks the other side and comes back with a notice", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.candidateUser);
      assert.equal(
        await redirectOf(() => actions.blockAction("en", intro)),
        "/en/intros?blocked=1",
      );
      const { rows } = await db.query(
        "SELECT company_id, blocked_by FROM blocks",
      );
      assert.deepEqual(rows, [
        { company_id: p.companyId, blocked_by: "candidate" },
      ]);
    });

    it("only a side of the intro can block; malformed ids and unknown locales do nothing", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(await user());
      assert.equal(
        await redirectOf(() => actions.blockAction("en", intro)),
        "/en/intros?error=1",
      );
      assert.equal(
        await redirectOf(() => actions.blockAction("en", "nope")),
        "/en/intros",
      );
      assert.equal(await actions.blockAction("xx", intro), undefined);
      const { rows } = await db.query("SELECT 1 FROM blocks");
      assert.equal(rows.length, 0);
    });
  });

  describe("reportAction", () => {
    it("files a report with trimmed details, capped at 1000 characters", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.candidateUser);
      const details = `  ${"x".repeat(1200)}  `;
      assert.equal(
        await redirectOf(() =>
          actions.reportAction("en", intro, form({ reason: "fake", details })),
        ),
        "/en/intros?reported=1",
      );
      const { rows } = await db.query<{ reason: string; details: string }>(
        "SELECT reason, details FROM reports",
      );
      assert.equal(rows[0]?.reason, "fake");
      assert.equal(rows[0]?.details, "x".repeat(1000));
    });

    it("blank details are stored as none", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.ownerId);
      await redirectOf(() =>
        actions.reportAction(
          "en",
          intro,
          form({ reason: "spam", details: "   " }),
        ),
      );
      const { rows } = await db.query(
        "SELECT details, target_type FROM reports",
      );
      assert.deepEqual(rows, [{ details: null, target_type: "candidate" }]);
    });

    it("refuses unknown reasons, malformed ids, strangers and unknown locales", async () => {
      const p = await pair();
      const intro = await sentIntro(p);
      await signIn(p.candidateUser);
      assert.equal(
        await redirectOf(() =>
          actions.reportAction("en", intro, form({ reason: "boring" })),
        ),
        "/en/intros",
      );
      assert.equal(
        await redirectOf(() =>
          actions.reportAction("en", "nope", form({ reason: "spam" })),
        ),
        "/en/intros",
      );
      assert.equal(
        await actions.reportAction("xx", intro, form({ reason: "spam" })),
        undefined,
      );
      await signIn(await user());
      assert.equal(
        await redirectOf(() =>
          actions.reportAction("en", intro, form({ reason: "spam" })),
        ),
        "/en/intros?error=1",
      );
      const { rows } = await db.query("SELECT 1 FROM reports");
      assert.equal(rows.length, 0);
    });
  });
});
