import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { closeTestDb, db, openTestDb, ref, skipWithoutDb } from "./test-db.ts";

describe("reference data (Postgres)", { skip: skipWithoutDb }, () => {
  let reference: typeof import("./reference.ts");
  const id = async (sql: string, params: unknown[]) =>
    (await db.query<{ id: string }>(`${sql} RETURNING id`, params)).rows[0]
      ?.id as string;

  before(async () => {
    await openTestDb();
    reference = await import("./reference.ts");
    // A profession group with two roles, one hidden role, and labels in both languages.
    const group = await id(
      "INSERT INTO professions (code, labels, sort_order) VALUES ('eng', $1, 0)",
      [{ en: "Engineering", uk: "Інженерія" }],
    );
    await id(
      "INSERT INTO professions (code, labels, parent_id, sort_order) VALUES ('fe', $1, $2, 1)",
      [{ en: "Frontend", uk: "Фронтенд" }, group],
    );
    await id(
      "INSERT INTO professions (code, labels, parent_id, sort_order) VALUES ('qa', $1, $2, 2)",
      [{ en: "QA" }, group],
    );
    await id(
      "INSERT INTO professions (code, labels, parent_id, sort_order, is_active) VALUES ('old', $1, $2, 3, false)",
      [{ en: "Retired" }, group],
    );
    await db.query(
      `UPDATE geo_areas SET labels = CASE code
         WHEN 'DE' THEN '{"en":"Germany","uk":"Німеччина"}'::jsonb
         WHEN 'FR' THEN '{"en":"France","uk":"Франція"}'::jsonb
         WHEN 'UA' THEN '{"en":"Ukraine","uk":"Україна"}'::jsonb
         WHEN 'DE-BERLIN' THEN '{"en":"Berlin"}'::jsonb
         WHEN 'DE-MUNICH' THEN '{"en":"Munich"}'::jsonb
         ELSE labels END`,
    );
    // A hidden country and a city in it: neither is offered.
    const hidden = await id(
      "INSERT INTO geo_areas (code, type, labels, is_active) VALUES ('XH', 'country', $1, false)",
      [{ en: "Hiddenland" }],
    );
    await id(
      "INSERT INTO geo_areas (code, type, labels, parent_id) VALUES ('XH-CITY', 'city', $1, $2)",
      [{ en: "Hidden City" }, hidden],
    );
  });
  after(closeTestDb);

  it("groups professions under their parent, in the user's language, active only", async () => {
    const { professionGroups } = await reference.loadReference("uk");
    const eng = professionGroups.find((group) => group.label === "Інженерія");
    assert.deepEqual(
      eng?.options.map((o) => o.label),
      ["Фронтенд", "QA"], // QA has no Ukrainian label: English is used
    );
  });

  it("sorts countries by their name in the user's language and hides inactive ones", async () => {
    const en = await reference.loadReference("en");
    const uk = await reference.loadReference("uk");
    assert.deepEqual(
      en.countries.map((c) => c.label),
      ["France", "Germany", "Ukraine"],
    );
    assert.deepEqual(
      uk.countries.map((c) => c.label),
      ["Німеччина", "Україна", "Франція"],
    );
  });

  it("offers cities of active countries only, each with its country", async () => {
    const { cities } = await reference.loadReference("en");
    assert.deepEqual(cities, [
      { id: ref["DE-BERLIN"], label: "Berlin", countryId: ref.DE },
      { id: ref["DE-MUNICH"], label: "Munich", countryId: ref.DE },
    ]);
  });

  it("builds the lookups the form parsers validate against", async () => {
    const loaded = await reference.loadReference("en");
    const candidate = reference.candidateRef(loaded);
    const opportunity = reference.opportunityRef(loaded);

    const fe = loaded.professionGroups
      .flatMap((g) => g.options)
      .find((o) => o.label === "Frontend")?.id as string;
    assert.ok(candidate.professionIds.has(fe));
    assert.ok(candidate.countryIds.has(ref.DE as string));
    assert.equal(candidate.modeCodes.get(ref.hybrid as string), "hybrid");
    assert.equal(candidate.cityCountry.get(ref["DE-BERLIN"] as string), ref.DE);

    assert.deepEqual(opportunity.professionIds, candidate.professionIds);
    assert.ok(opportunity.areaIds.has(ref.EU as string)); // regions allowed
    assert.ok(opportunity.areaIds.has(ref.FR as string)); // countries allowed
    assert.ok(!opportunity.areaIds.has(ref["DE-BERLIN"] as string)); // cities aren't areas
    assert.ok(opportunity.cityIds.has(ref["DE-BERLIN"] as string));
  });
});
