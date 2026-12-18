import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { mockNextRequest, redirectOf, request } from "../../../../test/next.ts";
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
} from "../../../domain/test-db.ts";

mockNextRequest();

const form = (fields: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields))
    for (const item of [value].flat()) data.append(key, item);
  return data;
};

/** Runs `fn` while the database refuses new rows in `table`. */
async function whileRefusing(table: string, fn: () => Promise<void>) {
  await db.query(
    `ALTER TABLE ${table} ADD CONSTRAINT refuse_all CHECK (false) NOT VALID`,
  );
  const error = console.error;
  console.error = () => {};
  try {
    await fn();
  } finally {
    console.error = error;
    await db.query(`ALTER TABLE ${table} DROP CONSTRAINT refuse_all`);
  }
}

describe("employer actions (Postgres)", { skip: skipWithoutDb }, () => {
  let actions: typeof import("./actions.ts");
  let signIn: typeof import("../../../shared/auth/test-sign-in.ts").signIn;
  const role = (status = "active") =>
    form({
      $ACTION_KEY: "x",
      profession: String(ref.backend),
      modes: [String(ref.worldwide_remote)],
      salaryMin: "2000",
      salaryMax: "4000",
      status,
    });

  before(async () => {
    await openTestDb();
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO professions (code, labels) VALUES ('engineering', '{"en":"Engineering"}') RETURNING id`,
    );
    await db.query(
      "UPDATE professions SET parent_id = $1 WHERE code IN ('backend', 'designer')",
      [rows[0]?.id],
    );
    actions = await import("./actions.ts");
    ({ signIn } = await import("../../../shared/auth/test-sign-in.ts"));
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.headers = new Headers();
  });

  const signInNew = async () => {
    const id = await user();
    await signIn(id);
    return id;
  };

  describe("createCompanyAction", () => {
    it("ignores an unknown locale and requires a session", async () => {
      assert.deepEqual(
        await actions.createCompanyAction("xx", {}, form({ name: "Acme" })),
        {},
      );
      assert.equal(
        await redirectOf(() =>
          actions.createCompanyAction("en", {}, form({ name: "Acme" })),
        ),
        "/en/sign-in?next=%2Fen%2Femployer",
      );
    });

    it("creates the company with the user as owner", async () => {
      const id = await user();
      await signIn(id);
      assert.equal(
        await redirectOf(() =>
          actions.createCompanyAction(
            "uk",
            {},
            form({
              name: "Reef Analytics",
              website: "https://www.reef.example/",
            }),
          ),
        ),
        "/uk/employer",
      );
      const { rows } = await db.query(
        `SELECT c.name, c.website_url, m.role FROM companies c
           JOIN company_members m ON m.company_id = c.id WHERE m.user_id = $1`,
        [id],
      );
      assert.deepEqual(rows, [
        {
          name: "Reef Analytics",
          website_url: "https://reef.example",
          role: "owner",
        },
      ]);
    });

    it("returns field errors and keeps the values", async () => {
      await signIn(await user());
      const state = await actions.createCompanyAction(
        "en",
        {},
        form({ name: "", website: "not a domain", $ACTION_REF: "1" }),
      );
      assert.equal(state.errors?.name, "required");
      assert.equal(state.errors?.website, "domain");
      assert.deepEqual(state.values, { name: [""], website: ["not a domain"] });
    });

    it("a second company for the same user is refused, the first one stays", async () => {
      const id = await user();
      await company({ ownerId: id });
      await signIn(id);
      const state = await actions.createCompanyAction(
        "en",
        {},
        form({ name: "Second" }),
      );
      assert.deepEqual(state.errors, { form: "companyExists" });
      const { rows } = await db.query("SELECT name FROM companies");
      assert.deepEqual(rows, [{ name: "Acme" }]);
    });

    it("a failed save is a form error", async () => {
      await signIn(await user());
      await whileRefusing("companies", async () => {
        const state = await actions.createCompanyAction(
          "en",
          {},
          form({ name: "Acme" }),
        );
        assert.deepEqual(state.errors, { form: "save" });
        assert.deepEqual(state.values, { name: ["Acme"] });
      });
    });
  });

  describe("updateCompanyAction", () => {
    const stored = async (companyId: string) =>
      (
        await db.query(
          "SELECT name, website_url, verification_status FROM companies WHERE id = $1",
          [companyId],
        )
      ).rows[0];

    it("ignores an unknown locale, needs a session and a company", async () => {
      assert.deepEqual(
        await actions.updateCompanyAction("xx", {}, form({ name: "Acme" })),
        {},
      );
      assert.equal(
        await redirectOf(() =>
          actions.updateCompanyAction("en", {}, form({ name: "Acme" })),
        ),
        "/en/sign-in?next=%2Fen%2Femployer%2Fcompany",
      );
      await signIn(await user());
      assert.equal(
        await redirectOf(() =>
          actions.updateCompanyAction("en", {}, form({ name: "Acme" })),
        ),
        "/en/employer",
      );
    });

    it("saves the new name and site; a change takes the Verified mark away", async () => {
      const id = await user();
      const companyId = await company({ ownerId: id });
      await db.query(
        "UPDATE companies SET website_url = 'https://acme.example', verification_status = 'verified' WHERE id = $1",
        [companyId],
      );
      await signIn(id);
      const save = (fields: Record<string, string>) =>
        redirectOf(() => actions.updateCompanyAction("uk", {}, form(fields)));

      // Saved as is: still verified.
      assert.equal(
        await save({ name: "Acme", website: "acme.example" }),
        "/uk/employer?saved=1",
      );
      assert.deepEqual(await stored(companyId), {
        name: "Acme",
        website_url: "https://acme.example",
        verification_status: "verified",
      });

      await save({ name: "Acme Labs", website: "acme.example" });
      assert.equal(
        (await stored(companyId))?.verification_status,
        "unverified",
      );

      await db.query(
        "UPDATE companies SET verification_status = 'verified' WHERE id = $1",
        [companyId],
      );
      await save({ name: "Acme Labs", website: "" });
      assert.deepEqual(await stored(companyId), {
        name: "Acme Labs",
        website_url: null,
        verification_status: "unverified",
      });
    });

    it("a recruiter can't rename the company", async () => {
      const companyId = await company();
      const recruiter = await user();
      await db.query(
        "INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'recruiter')",
        [companyId, recruiter],
      );
      await signIn(recruiter);
      await redirectOf(() =>
        actions.updateCompanyAction("en", {}, form({ name: "Mine now" })),
      );
      assert.equal((await stored(companyId))?.name, "Acme");
    });

    it("returns field errors and keeps the values; a failed save is a form error", async () => {
      await company({ ownerId: await signInNew() });
      const state = await actions.updateCompanyAction(
        "en",
        {},
        form({ name: "Acme", website: "example.com/jobs" }),
      );
      assert.deepEqual(state.errors, { website: "domain" });
      assert.deepEqual(state.values, {
        name: ["Acme"],
        website: ["example.com/jobs"],
      });
      await whileRefusing("companies", async () => {
        const failed = await actions.updateCompanyAction(
          "en",
          {},
          form({ name: "Renamed" }),
        );
        assert.deepEqual(failed.errors, { form: "save" });
      });
    });
  });

  describe("saveOpportunityAction", () => {
    it("ignores an unknown locale; without a company goes to the employer page", async () => {
      assert.deepEqual(
        await actions.saveOpportunityAction("xx", null, {}, role()),
        {},
      );
      await signIn(await user());
      assert.equal(
        await redirectOf(() =>
          actions.saveOpportunityAction("en", null, {}, role()),
        ),
        "/en/employer",
      );
    });

    it("creates a role and comes back with ?saved=1", async () => {
      const ownerId = await user();
      const companyId = await company({ ownerId });
      await signIn(ownerId);
      assert.equal(
        await redirectOf(() =>
          actions.saveOpportunityAction("en", null, {}, role()),
        ),
        "/en/employer?saved=1",
      );
      const { rows } = await db.query(
        "SELECT profession_id, status, created_by_user_id FROM opportunities WHERE company_id = $1",
        [companyId],
      );
      assert.deepEqual(rows, [
        {
          profession_id: ref.backend,
          status: "active",
          created_by_user_id: ownerId,
        },
      ]);
    });

    it("edits only roles of the user's own company", async () => {
      const ownerId = await user();
      await company({ ownerId });
      const othersRole = await opportunity();
      await signIn(ownerId);
      assert.equal(
        await redirectOf(() =>
          actions.saveOpportunityAction("en", othersRole, {}, role("paused")),
        ),
        "/en/employer",
      );
      const { rows } = await db.query(
        "SELECT status FROM opportunities WHERE id = $1",
        [othersRole],
      );
      assert.deepEqual(rows, [{ status: "active" }]);
      assert.equal(
        await redirectOf(() =>
          actions.saveOpportunityAction("en", randomUUID(), {}, role()),
        ),
        "/en/employer",
      );
    });

    it("returns field errors with the values", async () => {
      const ownerId = await user();
      await company({ ownerId });
      await signIn(ownerId);
      const data = role();
      data.set("salaryMin", "8000");
      const state = await actions.saveOpportunityAction("en", null, {}, data);
      assert.equal(state.errors?.salaryMax, "range");
      assert.deepEqual(state.values?.salaryMin, ["8000"]);
      assert.ok(!("$ACTION_KEY" in (state.values ?? {})));
    });

    it("refuses a sixth active role", async () => {
      const ownerId = await user();
      const companyId = await company({ ownerId });
      // Active roles run for 30 days from publishing, as the app saves them.
      const expiresAt = new Date(Date.now() + 864e5).toISOString();
      for (let i = 0; i < 5; i++) await opportunity({ companyId, expiresAt });
      await signIn(ownerId);
      const state = await actions.saveOpportunityAction("en", null, {}, role());
      assert.deepEqual(state.errors, { form: "tooManyActive" });
    });

    it("a failed save is a form error", async () => {
      const ownerId = await user();
      await company({ ownerId });
      await signIn(ownerId);
      await whileRefusing("opportunities", async () => {
        const state = await actions.saveOpportunityAction(
          "en",
          null,
          {},
          role(),
        );
        assert.deepEqual(state.errors, { form: "save" });
      });
    });
  });
});
