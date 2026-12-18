import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type CandidateRef, parseCandidateForm } from "./candidate-form.ts";

const ref: CandidateRef = {
  professionIds: new Set(["p1"]),
  countryIds: new Set(["de", "ua"]),
  modeCodes: new Map([
    ["m-remote", "worldwide_remote"],
    ["m-hybrid", "hybrid"],
  ]),
  cityCountry: new Map([["berlin", "de"]]),
};

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe("parseCandidateForm", () => {
  it("accepts a minimal remote profile and drops the city", () => {
    const result = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "ua"],
        ["modes", "m-remote"],
        ["city", "berlin"],
        ["openToIntros", "on"],
      ]),
      ref,
    );
    assert.ok(result.ok);
    assert.equal(result.data.cityId, null);
    assert.equal(result.data.openToIntros, true);
    assert.equal(result.data.includeUndisclosedSalary, false);
  });

  it("requires a city in the residence country for hybrid", () => {
    const missing = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "de"],
        ["modes", "m-hybrid"],
      ]),
      ref,
    );
    assert.deepEqual(!missing.ok && missing.errors, { city: "cityRequired" });
    const wrongCountry = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "ua"],
        ["modes", "m-hybrid"],
        ["city", "berlin"],
      ]),
      ref,
    );
    assert.deepEqual(!wrongCountry.ok && wrongCountry.errors, {
      city: "invalid",
    });
  });

  it("rejects unknown ids and bad numbers / urls", () => {
    const result = parseCandidateForm(
      form([
        ["profession", "nope"],
        ["modes", "m-x"],
        ["salary", "2750"],
        ["experience", "61"],
        ["linkedin", "javascript:alert(1)"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, {
      profession: "invalid",
      country: "required",
      modes: "invalid",
      salary: "invalid",
      experience: "invalid",
      linkedin: "linkedin",
    });
  });

  it("accepts steps, builds the LinkedIn link, normalizes the website", () => {
    const result = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "ua"],
        ["modes", "m-remote"],
        ["salary", "5000"],
        ["experience", "30"],
        ["linkedin", "https://www.linkedin.com/in/Jane-Doe/?trk=x"],
        ["website", "example.com/me"],
      ]),
      ref,
    );
    assert.ok(result.ok);
    assert.equal(result.data.salaryMin, 5000);
    assert.equal(result.data.experienceYears, 30);
    assert.equal(
      result.data.linkedinUrl,
      "https://www.linkedin.com/in/jane-doe",
    );
    assert.equal(result.data.websiteUrl, "https://example.com/me");
  });
  it("an empty form asks for profession, country and a work format", () => {
    const result = parseCandidateForm(form([]), ref);
    assert.deepEqual(!result.ok && result.errors, {
      profession: "required",
      country: "required",
      modes: "required",
    });
  });

  it("rejects a country that isn't offered", () => {
    const result = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "ru"],
        ["modes", "m-remote"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, { country: "invalid" });
  });

  it("keeps the city for hybrid when it is in the residence country", () => {
    const result = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "de"],
        ["modes", "m-remote"],
        ["modes", "m-hybrid"],
        ["city", "berlin"],
      ]),
      ref,
    );
    assert.ok(result.ok);
    assert.equal(result.data.cityId, "berlin");
    assert.deepEqual(result.data.modeIds, ["m-remote", "m-hybrid"]);
  });

  it("reports a bad website on its own field", () => {
    const result = parseCandidateForm(
      form([
        ["profession", "p1"],
        ["country", "de"],
        ["modes", "m-remote"],
        ["website", "not a site"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, { website: "url" });
  });
});
