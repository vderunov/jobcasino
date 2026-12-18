import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "../../../test/dom.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { EXPERIENCE_STEPS, SALARY_STEPS } from "@/domain/form-values.ts";
import { ExperienceOptions, SalaryOptions } from "./step-options.tsx";

const options = (ui: React.ReactNode) =>
  [
    ...new DOMParser()
      .parseFromString(
        `<select>${renderToStaticMarkup(ui)}</select>`,
        "text/html",
      )
      .querySelectorAll("option"),
  ].map((o) => [o.getAttribute("value"), o.textContent]);

describe("salary and experience options", () => {
  it("salary: an empty choice, then every step as money in the user's locale", () => {
    const en = options(
      <SalaryOptions locale="en" emptyLabel="Not specified" />,
    );
    assert.deepEqual(en[0], ["", "Not specified"]);
    assert.equal(en.length, SALARY_STEPS.length + 1);
    assert.deepEqual(en[1], ["500", "$500"]);
    assert.deepEqual(en.at(-1), ["1000000", "$1,000,000"]);
    const uk = options(<SalaryOptions locale="uk" emptyLabel="—" />);
    assert.notEqual(uk.at(-1)?.[1], "$1,000,000"); // Ukrainian digit grouping
    assert.match(uk.at(-1)?.[1] ?? "", /1\s000\s000/);
  });

  it("experience: under a year reads '< 1', the last step reads '30+'", () => {
    const list = options(<ExperienceOptions emptyLabel="Not specified" />);
    assert.deepEqual(list[0], ["", "Not specified"]);
    assert.equal(list.length, EXPERIENCE_STEPS.length + 1);
    assert.deepEqual(list[1], ["0", "< 1"]);
    assert.deepEqual(list[2], ["1", "1"]);
    assert.deepEqual(list.at(-1), ["30", "30+"]);
  });
});
