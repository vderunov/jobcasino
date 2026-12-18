import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { OpportunityInput } from "./employer-form.ts";
import {
  closeTestDb,
  company,
  db,
  openTestDb,
  opportunity,
  ref,
  resetData,
  skipWithoutDb,
  user,
} from "./test-db.ts";

describe("employer store (Postgres)", { skip: skipWithoutDb }, () => {
  let store: typeof import("./employer-store.ts");
  let modeCodes: Map<string, string>;
  before(async () => {
    await openTestDb();
    store = await import("./employer-store.ts");
    modeCodes = new Map(
      [
        "worldwide_remote",
        "location_restricted_remote",
        "hybrid",
        "on_site",
      ].map((code) => [ref[code] as string, code]),
    );
  });
  after(closeTestDb);
  beforeEach(resetData);

  const input = (o: Partial<OpportunityInput> = {}): OpportunityInput => ({
    professionId: ref.backend as string,
    modeIds: [ref.location_restricted_remote as string, ref.hybrid as string],
    areaIds: [ref.EU as string],
    officeIds: [ref["DE-BERLIN"] as string],
    salaryMin: 3000,
    salaryMax: 5000,
    status: "active",
    ...o,
  });

  describe("company", () => {
    it("creates one company per user, also on a double submit", async () => {
      const userId = await user();
      assert.equal(await store.loadCompany(userId), null);
      const results = await Promise.all([
        store.createCompany(userId, { name: "Reef", websiteUrl: "reef.io" }),
        store.createCompany(userId, { name: "Reef", websiteUrl: "reef.io" }),
      ]);
      assert.deepEqual(results.sort(), ["created", "exists"]);
      const loaded = await store.loadCompany(userId);
      assert.equal(loaded?.name, "Reef");
      assert.equal(loaded?.website_url, "reef.io");
      assert.equal(loaded?.verification_status, "unverified");
      const { rows } = await db.query(
        "SELECT role FROM company_members WHERE user_id = $1",
        [userId],
      );
      assert.deepEqual(rows, [{ role: "owner" }]);
    });

    it("a suspended company is not offered to its members", async () => {
      const ownerId = await user();
      await company({ ownerId, suspended: true });
      assert.equal(await store.loadCompany(ownerId), null);
    });
  });

  describe("roles", () => {
    it("saves a new role and loads it back as form values", async () => {
      const companyId = await company();
      const userId = await user();
      assert.equal(
        await store.saveOpportunity(
          companyId,
          userId,
          null,
          input(),
          modeCodes,
        ),
        "ok",
      );
      const [listed] = await store.listOpportunities(companyId, "en");
      const values = await store.loadOpportunity(
        companyId,
        listed?.id as string,
      );
      assert.deepEqual(
        { ...values, modes: [...(values?.modes ?? [])].sort() },
        {
          profession: ref.backend,
          // EU goes to the restricted-remote option, Berlin to the hybrid office
          areas: [ref.EU],
          offices: [ref["DE-BERLIN"]],
          modes: [ref.location_restricted_remote, ref.hybrid].sort(),
          salaryMin: "3000",
          salaryMax: "5000",
          status: "active",
        },
      );
      // An active role is live for 60 days.
      const { rows } = await db.query(
        "SELECT expires_at > now() + interval '59 days' AS fresh, created_by_user_id FROM opportunities",
      );
      assert.deepEqual(rows[0], { fresh: true, created_by_user_id: userId });
    });

    it("areas only go to the mode that uses them", async () => {
      const companyId = await company();
      await store.saveOpportunity(
        companyId,
        await user(),
        null,
        input({ modeIds: [ref.worldwide_remote as string] }),
        modeCodes,
      );
      const [listed] = await store.listOpportunities(companyId, "en");
      const values = await store.loadOpportunity(
        companyId,
        listed?.id as string,
      );
      assert.deepEqual([values?.areas, values?.offices], [[], []]);
    });

    it("an update replaces modes and areas; salary units go with the salary", async () => {
      const companyId = await company();
      const id = await opportunity({ companyId, salaryMin: 1000 });
      assert.equal(
        await store.saveOpportunity(
          companyId,
          await user(),
          id,
          input({
            modeIds: [ref.on_site as string],
            areaIds: [],
            officeIds: [ref["DE-MUNICH"] as string],
            salaryMin: null,
            salaryMax: null,
            status: "draft",
          }),
          modeCodes,
        ),
        "ok",
      );
      const values = await store.loadOpportunity(companyId, id);
      assert.deepEqual(values, {
        profession: ref.backend,
        modes: [ref.on_site],
        areas: [],
        offices: [ref["DE-MUNICH"]],
        salaryMin: "",
        salaryMax: "",
        status: "draft",
      });
      const { rows } = await db.query(
        "SELECT salary_currency_id, salary_period_id FROM opportunities WHERE id = $1",
        [id],
      );
      assert.deepEqual(rows[0], {
        salary_currency_id: null,
        salary_period_id: null,
      });
    });

    it("a company can't load or change another company's role", async () => {
      const mine = await company();
      const theirs = await opportunity();
      assert.equal(await store.loadOpportunity(mine, theirs), null);
      assert.equal(
        await store.saveOpportunity(
          mine,
          await user(),
          theirs,
          input(),
          modeCodes,
        ),
        "notFound",
      );
      const { rows } = await db.query(
        "SELECT count(*)::int AS n FROM opportunity_workplace_options WHERE opportunity_id = $1",
        [theirs],
      );
      assert.equal(rows[0].n, 1); // untouched
    });

    it(`allows at most ${5} live roles; drafts, expired roles and edits of a live one don't count`, async () => {
      assert.equal(store.MAX_ACTIVE_ROLES, 5);
      const companyId = await company();
      const userId = await user();
      const future = "2999-01-01";
      const live = [];
      for (let i = 0; i < store.MAX_ACTIVE_ROLES; i++)
        live.push(await opportunity({ companyId, expiresAt: future }));
      await opportunity({
        companyId,
        status: "active",
        expiresAt: "2000-01-01",
      });

      assert.equal(
        await store.saveOpportunity(
          companyId,
          userId,
          null,
          input(),
          modeCodes,
        ),
        "tooManyActive",
      );
      assert.equal(
        await store.saveOpportunity(
          companyId,
          userId,
          null,
          input({ status: "draft" }),
          modeCodes,
        ),
        "ok",
      );
      assert.equal(
        await store.saveOpportunity(
          companyId,
          userId,
          live[0] as string,
          input(),
          modeCodes,
        ),
        "ok",
      );
    });

    it("parallel saves can't both pass the limit", async () => {
      const companyId = await company();
      const userId = await user();
      for (let i = 0; i < store.MAX_ACTIVE_ROLES - 1; i++)
        await opportunity({ companyId, expiresAt: "2999-01-01" });
      const results = await Promise.all([
        store.saveOpportunity(companyId, userId, null, input(), modeCodes),
        store.saveOpportunity(companyId, userId, null, input(), modeCodes),
      ]);
      assert.deepEqual(results.sort(), ["ok", "tooManyActive"]);
    });

    it("an expired role opens as a draft in the form", async () => {
      const companyId = await company();
      const id = await opportunity({ companyId });
      await db.query(
        "UPDATE opportunities SET status = 'expired' WHERE id = $1",
        [id],
      );
      assert.equal(
        (await store.loadOpportunity(companyId, id))?.status,
        "draft",
      );
    });

    it("lists roles newest first with mode names in the user's language", async () => {
      const companyId = await company();
      const older = await opportunity({ companyId });
      const newer = await opportunity({ companyId, options: [] });
      await db.query(
        "UPDATE opportunities SET created_at = now() - interval '1 day' WHERE id = $1",
        [older],
      );
      await db.query(
        `UPDATE workplace_modes SET labels = '{"en":"Remote","uk":"Віддалено"}' WHERE id = $1`,
        [ref.worldwide_remote],
      );
      try {
        const uk = await store.listOpportunities(companyId, "uk");
        assert.deepEqual(
          uk.map((row) => [row.id, row.modes]),
          [
            [newer, []],
            [older, ["Віддалено"]],
          ],
        );
        // Professions have English labels only here: Ukrainian falls back to them.
        assert.equal(uk[0]?.profession, "x");
      } finally {
        await db.query(
          `UPDATE workplace_modes SET labels = '{"en":"x"}' WHERE id = $1`,
          [ref.worldwide_remote],
        );
      }
    });
  });
});
