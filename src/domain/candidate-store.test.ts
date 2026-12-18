import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { CandidateInput } from "./candidate-form.ts";
import {
  closeTestDb,
  db,
  openTestDb,
  ref,
  resetData,
  skipWithoutDb,
  user,
} from "./test-db.ts";

describe("candidate profile store (Postgres)", { skip: skipWithoutDb }, () => {
  let store: typeof import("./candidate-store.ts");
  before(async () => {
    await openTestDb();
    store = await import("./candidate-store.ts");
  });
  after(closeTestDb);
  beforeEach(resetData);

  const full = (): CandidateInput => ({
    professionId: ref.backend as string,
    countryId: ref.DE as string,
    cityId: ref["DE-BERLIN"] as string,
    modeIds: [ref.worldwide_remote as string, ref.hybrid as string],
    salaryMin: 3500,
    includeUndisclosedSalary: false,
    experienceYears: 4.5,
    linkedinUrl: "https://www.linkedin.com/in/ada-l",
    websiteUrl: "https://ada.dev/",
    openToIntros: true,
    available: false,
  });

  it("has nothing to load before the first save", async () => {
    assert.equal(await store.loadCandidate(await user()), null);
  });

  it("saves a profile and loads it back as form values", async () => {
    const userId = await user();
    await store.saveCandidate(userId, full());
    const values = await store.loadCandidate(userId);
    assert.deepEqual(
      { ...values, modes: [...(values?.modes ?? [])].sort() },
      {
        profession: ref.backend,
        country: ref.DE,
        city: ref["DE-BERLIN"],
        modes: [ref.worldwide_remote, ref.hybrid].sort(),
        salary: "3500", // no trailing ".00" from numeric
        includeUndisclosed: false,
        experience: "4.5",
        linkedin: "ada-l", // the form edits the handle only
        website: "https://ada.dev/",
        openToIntros: true,
        available: false,
      },
    );
  });

  it("a salary is stored as USD per month; no salary stores no units", async () => {
    const userId = await user();
    await store.saveCandidate(userId, full());
    const units = () =>
      db.query(
        "SELECT salary_currency_id, salary_period_id FROM candidate_profiles WHERE user_id = $1",
        [userId],
      );
    assert.deepEqual((await units()).rows[0], {
      salary_currency_id: ref.USD,
      salary_period_id: ref.monthly,
    });

    await store.saveCandidate(userId, { ...full(), salaryMin: null });
    assert.deepEqual((await units()).rows[0], {
      salary_currency_id: null,
      salary_period_id: null,
    });
  });

  it("saving again updates the one profile and replaces the work formats", async () => {
    const userId = await user();
    await store.saveCandidate(userId, full());
    await store.saveCandidate(userId, {
      ...full(),
      cityId: null,
      salaryMin: null,
      experienceYears: null,
      linkedinUrl: null,
      websiteUrl: null,
      modeIds: [ref.on_site as string],
      available: true,
    });
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM candidate_profiles WHERE user_id = $1",
      [userId],
    );
    assert.equal(rows[0].n, 1);
    const values = await store.loadCandidate(userId);
    assert.deepEqual(
      {
        city: values?.city,
        salary: values?.salary,
        experience: values?.experience,
        linkedin: values?.linkedin,
        website: values?.website,
        modes: values?.modes,
        available: values?.available,
      },
      {
        city: "",
        salary: "",
        experience: "",
        linkedin: "",
        website: "",
        modes: [ref.on_site],
        available: true,
      },
    );
  });

  it("a profile with no work formats loads an empty list, not [null]", async () => {
    const userId = await user();
    await store.saveCandidate(userId, { ...full(), modeIds: [] });
    assert.deepEqual((await store.loadCandidate(userId))?.modes, []);
  });

  it("a failed save changes nothing", async () => {
    const userId = await user();
    await store.saveCandidate(userId, full());
    await assert.rejects(
      store.saveCandidate(userId, {
        ...full(),
        salaryMin: 9000,
        modeIds: ["00000000-0000-0000-0000-000000000000"], // no such mode
      }),
    );
    const values = await store.loadCandidate(userId);
    assert.equal(values?.salary, "3500");
    assert.equal(values?.modes.length, 2);
  });
});
