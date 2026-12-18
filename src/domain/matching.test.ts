// Integration tests for the matching rules against real Postgres.
// Needs TEST_DATABASE_URL (any Postgres you may create databases on, `pnpm db:test:up` starts one in Docker).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { candidatePool, opportunityPool } from "./matching.ts";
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
} from "./test-db.ts";

/** True when the pair is eligible; asserts both roulettes agree on it. */
async function matches(candidateId: string, opportunityId: string) {
  const fromCandidate = (await opportunityPool(db, candidateId)).includes(
    opportunityId,
  );
  const fromEmployer = (await candidatePool(db, opportunityId)).includes(
    candidateId,
  );
  assert.equal(fromCandidate, fromEmployer, "roulettes disagree on the pair");
  return fromCandidate;
}

describe("matching pools (Postgres)", { skip: skipWithoutDb }, () => {
  before(openTestDb);
  after(closeTestDb);
  beforeEach(resetData);

  it("candidate roulette: only active, unexpired opportunities of the same profession (§19.1)", async () => {
    const c = await candidate();
    const companyId = await company();
    const active = await opportunity({ companyId });
    const future = await opportunity({
      companyId,
      expiresAt: "2999-01-01T00:00:00Z",
    });
    await opportunity({ companyId, profession: "designer" });
    for (const status of ["draft", "paused", "closed", "expired"])
      await opportunity({ companyId, status });
    await opportunity({ companyId, expiresAt: "2000-01-01T00:00:00Z" });
    await opportunity({ companyId: await company({ suspended: true }) });

    assert.deepEqual(await opportunityPool(db, c), [active, future].sort());
  });

  it("employer roulette: only active, open, available candidates of the same profession (§19.2)", async () => {
    const o = await opportunity();
    const ok = await candidate();
    await candidate({ profession: "designer" });
    await candidate({ openToIntros: false });
    await candidate({ available: false });
    await candidate({ active: false });

    assert.deepEqual(await candidatePool(db, o), [ok]);
  });

  it("worldwide remote: any country, if the candidate accepts it (§19.3)", async () => {
    const o = await opportunity({ options: [{ mode: "worldwide_remote" }] });
    assert.equal(await matches(await candidate({ country: "UA" }), o), true);
    assert.equal(
      await matches(
        await candidate({ modes: ["on_site"], city: "DE-BERLIN" }),
        o,
      ),
      false,
    );
  });

  it("location-restricted remote: candidate country must be covered (§10.2)", async () => {
    const eu = await opportunity({
      options: [{ mode: "location_restricted_remote", areas: ["EU"] }],
    });
    const fr = await opportunity({
      options: [{ mode: "location_restricted_remote", areas: ["FR"] }],
    });
    const modes = ["location_restricted_remote"];
    const de = await candidate({ country: "DE", modes });
    const ua = await candidate({ country: "UA", modes });

    assert.equal(await matches(de, eu), true);
    assert.equal(await matches(ua, eu), false);
    assert.equal(await matches(de, fr), false);
    // accepting only worldwide remote is a different format
    assert.equal(await matches(await candidate({ country: "DE" }), eu), false);
  });

  it("hybrid and on-site: an office in the candidate's city, same format (§10.2)", async () => {
    const hybrid = await opportunity({
      options: [{ mode: "hybrid", areas: ["DE-BERLIN"] }],
    });
    const onSite = await opportunity({
      options: [{ mode: "on_site", areas: ["DE-BERLIN"] }],
    });
    const berlinHybrid = await candidate({
      city: "DE-BERLIN",
      modes: ["hybrid"],
    });
    const munichHybrid = await candidate({
      city: "DE-MUNICH",
      modes: ["hybrid"],
    });
    const berlinOnSite = await candidate({
      city: "DE-BERLIN",
      modes: ["on_site"],
    });

    assert.equal(await matches(berlinHybrid, hybrid), true);
    assert.equal(await matches(munichHybrid, hybrid), false);
    assert.equal(await matches(berlinOnSite, hybrid), false);
    assert.equal(await matches(berlinOnSite, onSite), true);
    assert.equal(await matches(berlinHybrid, onSite), false);
  });

  it("several options: one compatible option is enough", async () => {
    const o = await opportunity({
      options: [
        { mode: "worldwide_remote" },
        { mode: "hybrid", areas: ["DE-BERLIN"] },
      ],
    });
    assert.equal(await matches(await candidate({ country: "UA" }), o), true);
    assert.equal(
      await matches(
        await candidate({ city: "DE-BERLIN", modes: ["hybrid"] }),
        o,
      ),
      true,
    );
  });

  it("salary: range and unknown values (§10.1, §19.4)", async () => {
    const range = await opportunity({ salaryMin: 3000, salaryMax: 5000 });
    const undisclosed = await opportunity();
    const minOnly = await opportunity({ salaryMin: 5000 });

    assert.equal(await matches(await candidate({ salary: 2500 }), range), true);
    assert.equal(await matches(await candidate({ salary: 5000 }), range), true);
    assert.equal(
      await matches(await candidate({ salary: 6000 }), range),
      false,
    );
    assert.equal(await matches(await candidate(), range), true);
    assert.equal(
      await matches(await candidate({ salary: 4000 }), undisclosed),
      true,
    );
    assert.equal(
      await matches(
        await candidate({ salary: 4000, includeUndisclosed: false }),
        undisclosed,
      ),
      false,
    );
    // the budget minimum never excludes; no maximum means no upper limit
    assert.equal(
      await matches(await candidate({ salary: 9000 }), minOnly),
      true,
    );
    assert.equal(
      await matches(
        await candidate({ salary: 4000, includeUndisclosed: false }),
        minOnly,
      ),
      true,
    );
  });

  it("each opportunity of one company is a separate pool item (§19.5)", async () => {
    const c = await candidate();
    const companyId = await company();
    const ids = [
      await opportunity({ companyId }),
      await opportunity({ companyId }),
      await opportunity({ companyId }),
    ];
    assert.deepEqual(await opportunityPool(db, c), ids.sort());
  });

  it("excluded ids never return (§19.6)", async () => {
    const c = await candidate();
    const [a, b] = [await opportunity(), await opportunity()];
    assert.deepEqual(await opportunityPool(db, c, [a]), [b]);

    const o = await opportunity();
    const other = await candidate();
    assert.deepEqual(await candidatePool(db, o, [c]), [other]);
  });

  it("a candidate never lands in a pool of their own company", async () => {
    const userId = await user();
    const c = await candidate({ userId });
    const own = await opportunity({
      companyId: await company({ ownerId: userId }),
    });
    assert.equal(await matches(c, own), false);
  });

  it("empty pool is an empty list (§19.13)", async () => {
    const c = await candidate({ profession: "designer" });
    await opportunity();
    assert.deepEqual(await opportunityPool(db, c), []);
    assert.deepEqual(await candidatePool(db, await opportunity()), []);
  });
});
