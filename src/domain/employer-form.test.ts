import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type OpportunityRef,
  parseCompanyForm,
  parseOpportunityForm,
} from "./employer-form.ts";

const form = (entries: [string, string][]) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

const ref: OpportunityRef = {
  professionIds: new Set(["p1"]),
  modeCodes: new Map([
    ["ww", "worldwide_remote"],
    ["rr", "location_restricted_remote"],
    ["hy", "hybrid"],
  ]),
  areaIds: new Set(["eu", "ua"]),
  cityIds: new Set(["berlin"]),
};

describe("parseCompanyForm", () => {
  it("rejects control characters in the name", () => {
    assert.deepEqual(parseCompanyForm(form([["name", "Acme\u0000"]])), {
      ok: false,
      errors: { name: "invalid" },
    });
  });

  it("requires a name and validates the website", () => {
    assert.deepEqual(parseCompanyForm(form([["website", "ftp://x"]])), {
      ok: false,
      errors: { name: "required", website: "domain" },
    });
    assert.deepEqual(
      parseCompanyForm(
        form([
          ["name", " Acme "],
          ["website", "acme.io"],
        ]),
      ),
      {
        ok: true,
        data: { name: "Acme", websiteUrl: "https://acme.io" },
      },
    );
  });
});

describe("parseOpportunityForm", () => {
  it("drops areas and offices that the chosen modes do not need", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "ww"],
        ["areas", "eu"],
        ["offices", "berlin"],
        ["status", "active"],
      ]),
      ref,
    );
    assert.ok(result.ok);
    assert.deepEqual([result.data.areaIds, result.data.officeIds], [[], []]);
  });

  it("requires areas for restricted remote and offices for hybrid", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "rr"],
        ["modes", "hy"],
        ["status", "draft"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, {
      areas: "areasRequired",
      offices: "officesRequired",
    });
  });

  it("checks salary order and status", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "ww"],
        ["salaryMin", "5000"],
        ["salaryMax", "3000"],
        ["status", "expired"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, {
      salaryMax: "range",
      status: "invalid",
    });
  });

  it("accepts only fixed salary steps", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "ww"],
        ["salaryMin", "3000"],
        ["salaryMax", "4999"],
        ["status", "active"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, { salaryMax: "invalid" });
  });
  it("an empty form asks for profession, a work format and a status", () => {
    const result = parseOpportunityForm(form([]), ref);
    assert.deepEqual(!result.ok && result.errors, {
      profession: "required",
      modes: "required",
      status: "invalid",
    });
  });

  it("rejects ids that aren't offered", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p9"],
        ["modes", "zz"],
        ["status", "draft"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, {
      profession: "invalid",
      modes: "invalid",
    });
  });

  it("keeps the allowed countries and the offices the modes need", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "rr"],
        ["modes", "hy"],
        ["areas", "eu"],
        ["areas", "ua"],
        ["offices", "berlin"],
        ["status", "active"],
      ]),
      ref,
    );
    assert.ok(result.ok);
    assert.deepEqual(result.data.areaIds, ["eu", "ua"]);
    assert.deepEqual(result.data.officeIds, ["berlin"]);
    assert.equal(result.data.salaryMin, null);
    assert.equal(result.data.salaryMax, null);
  });

  it("rejects an area or office that isn't offered (a city is not an area)", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "rr"],
        ["modes", "hy"],
        ["areas", "berlin"],
        ["offices", "eu"],
        ["status", "active"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, {
      areas: "invalid",
      offices: "invalid",
    });
  });

  it("reports a bad minimum salary and skips the order check", () => {
    const result = parseOpportunityForm(
      form([
        ["profession", "p1"],
        ["modes", "ww"],
        ["salaryMin", "abc"],
        ["salaryMax", "1000"],
        ["status", "active"],
      ]),
      ref,
    );
    assert.deepEqual(!result.ok && result.errors, { salaryMin: "invalid" });
  });
});
