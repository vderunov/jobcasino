import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { mockNextRequest, redirectOf, request } from "../../../../test/next.ts";
import {
  closeTestDb,
  db,
  openTestDb,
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

describe("saveCandidateAction (Postgres)", { skip: skipWithoutDb }, () => {
  let save: typeof import("./actions.ts").saveCandidateAction;
  let signIn: typeof import("../../../shared/auth/test-sign-in.ts").signIn;
  let valid: () => FormData;

  before(async () => {
    await openTestDb();
    // Professions are picked from groups in the form: put the seeded ones in a group.
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO professions (code, labels) VALUES ('engineering', '{"en":"Engineering"}') RETURNING id`,
    );
    await db.query(
      "UPDATE professions SET parent_id = $1 WHERE code IN ('backend', 'designer')",
      [rows[0]?.id],
    );
    ({ saveCandidateAction: save } = await import("./actions.ts"));
    ({ signIn } = await import("../../../shared/auth/test-sign-in.ts"));
    valid = () =>
      form({
        $ACTION_ID_abc: "",
        profession: String(ref.backend),
        country: String(ref.DE),
        modes: [String(ref.worldwide_remote)],
        salary: "3000",
        openToIntros: "on",
        available: "on",
      });
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.headers = new Headers();
  });

  it("ignores an unknown locale", async () => {
    assert.deepEqual(await save("xx", {}, valid()), {});
  });

  it("sends a visitor without a session to sign-in", async () => {
    assert.equal(
      await redirectOf(() => save("en", {}, valid())),
      "/en/sign-in?next=%2Fen%2Fcandidate",
    );
  });

  it("saves the profile and goes back with ?saved=1", async () => {
    const id = await user();
    await signIn(id);
    assert.equal(
      await redirectOf(() => save("en", {}, valid())),
      "/en/candidate?saved=1",
    );
    const { rows } = await db.query(
      "SELECT profession_id, salary_min_amount::int, open_to_intros FROM candidate_profiles WHERE user_id = $1",
      [id],
    );
    assert.deepEqual(rows, [
      {
        profession_id: ref.backend,
        salary_min_amount: 3000,
        open_to_intros: true,
      },
    ]);
  });

  it("returns field errors with the submitted values, without framework fields, and saves nothing", async () => {
    const id = await user();
    await signIn(id);
    const data = valid();
    data.set("profession", "");
    data.set("linkedin", "not a profile!");
    const state = await save("en", {}, data);
    assert.equal(state.errors?.profession, "required");
    assert.equal(state.errors?.linkedin, "linkedin");
    assert.deepEqual(state.values?.modes, [ref.worldwide_remote]);
    assert.ok(
      !Object.keys(state.values ?? {}).some((key) => key.startsWith("$")),
    );
    const { rows } = await db.query(
      "SELECT 1 FROM candidate_profiles WHERE user_id = $1",
      [id],
    );
    assert.equal(rows.length, 0);
  });

  it("reports a failed save as a form error and keeps what was typed", async () => {
    const id = await user();
    await signIn(id);
    // The database refuses every new profile.
    await db.query(
      "ALTER TABLE candidate_profiles ADD CONSTRAINT refuse_all CHECK (false) NOT VALID",
    );
    const error = console.error;
    console.error = () => {};
    try {
      const state = await save("en", {}, valid());
      assert.deepEqual(state.errors, { form: "save" });
      assert.deepEqual(state.values?.salary, ["3000"]);
    } finally {
      console.error = error;
      await db.query(
        "ALTER TABLE candidate_profiles DROP CONSTRAINT refuse_all",
      );
    }
  });
});
