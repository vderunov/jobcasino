import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { OpportunityField } from "@/domain/employer-form.ts";
import type { Reference } from "@/domain/reference.ts";
import en from "@/i18n/messages/en.json";
import { interact, render, window } from "../../../../test/dom.ts";
import type { FormState } from "./actions.ts";

import { OpportunityForm } from "./opportunity-form.tsx";

// Stand-in for the server action: records what the form sent, answers as the test says.
let answer: FormState<OpportunityField> = {};
const calls: { form: FormData }[] = [];
const saveAction = async (_: FormState<OpportunityField>, form: FormData) => {
  calls.push({ form });
  return answer;
};

const reference: Reference = {
  professionGroups: [
    { label: "Engineering", options: [{ id: "p-fe", label: "Frontend" }] },
    { label: "Design", options: [{ id: "p-ux", label: "Product designer" }] },
  ],
  modes: [
    { id: "m-ww", code: "worldwide_remote", label: "Remote, anywhere" },
    {
      id: "m-rr",
      code: "location_restricted_remote",
      label: "Remote, some countries",
    },
    { id: "m-hy", code: "hybrid", label: "Hybrid" },
    { id: "m-os", code: "on_site", label: "On-site" },
  ],
  countries: [{ id: "c-de", label: "Germany" }],
  regions: [{ id: "r-eu", label: "EU" }],
  cities: [{ id: "city-berlin", label: "Berlin", countryId: "c-de" }],
};
const t = { form: en.form, employer: en.employer, candidate: en.candidate };
const stored = {
  profession: "p-ux",
  modes: ["m-rr", "m-hy"],
  areas: ["r-eu"],
  offices: ["city-berlin"],
  salaryMin: "2000",
  salaryMax: "4000",
  status: "active" as const,
};

const q = <T extends Element = HTMLInputElement>(root: Element, s: string) =>
  root.querySelector(s) as T;
const box = (root: Element, name: string, value: string) =>
  q(root, `input[name="${name}"][value="${value}"]`);
const submit = (root: Element) =>
  interact(() => q<HTMLButtonElement>(root, "button[type=submit]").click());

beforeEach(() => {
  answer = {};
  calls.length = 0;
});

describe("opportunity form", () => {
  it("a new role starts as a draft with nothing picked", async () => {
    const { container, unmount } = await render(
      <OpportunityForm
        locale="en"
        submit={saveAction}
        opportunityId={null}
        reference={reference}
        initial={null}
        t={t}
      />,
    );
    assert.equal(q(container, "h1").textContent, "New role");
    assert.equal(
      q<HTMLAnchorElement>(container, "a").getAttribute("href"),
      "/en/employer",
    );
    assert.equal(q<HTMLSelectElement>(container, "#status").value, "draft");
    assert.deepEqual(
      [...q<HTMLSelectElement>(container, "#status").options].map(
        (o) => o.textContent,
      ),
      ["Draft", "Active", "Paused", "Closed"],
    );
    assert.equal(q<HTMLSelectElement>(container, "#profession").value, "");
    assert.equal(
      container.querySelectorAll("input[type=checkbox]:checked").length,
      0,
    );
    // Areas show for restricted remote, offices for hybrid and on-site (CSS :has).
    assert.ok(box(container, "modes", "m-rr").hasAttribute("data-restricted"));
    assert.ok(!box(container, "modes", "m-hy").hasAttribute("data-restricted"));
    assert.ok(box(container, "modes", "m-hy").hasAttribute("data-local"));
    assert.ok(box(container, "modes", "m-os").hasAttribute("data-local"));
    assert.ok(!box(container, "modes", "m-ww").hasAttribute("data-local"));
    // Regions are listed before countries.
    assert.deepEqual(
      [...container.querySelectorAll('input[name="areas"]')].map(
        (i) => (i as HTMLInputElement).value,
      ),
      ["r-eu", "c-de"],
    );
    assert.equal(
      [...container.querySelectorAll("legend")]
        .map((l) => l.textContent)
        .find((l) => l?.startsWith("Salary")),
      "Salary range, $ / month (optional)",
    );
    await unmount();
  });

  it("an existing role shows what is stored and saves under its id", async () => {
    const { container, unmount } = await render(
      <OpportunityForm
        locale="en"
        submit={saveAction}
        opportunityId="opp-1"
        reference={reference}
        initial={stored}
        t={t}
      />,
    );
    assert.equal(q(container, "h1").textContent, "Role");
    assert.equal(q<HTMLSelectElement>(container, "#profession").value, "p-ux");
    assert.equal(q<HTMLSelectElement>(container, "#status").value, "active");
    assert.equal(q<HTMLSelectElement>(container, "#salaryMin").value, "2000");
    assert.equal(q<HTMLSelectElement>(container, "#salaryMax").value, "4000");
    assert.equal(box(container, "modes", "m-rr").checked, true);
    assert.equal(box(container, "modes", "m-ww").checked, false);
    assert.equal(box(container, "areas", "r-eu").checked, true);
    assert.equal(box(container, "areas", "c-de").checked, false);
    assert.equal(box(container, "offices", "city-berlin").checked, true);

    await submit(container);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0]?.form.getAll("modes"), ["m-rr", "m-hy"]);
    assert.deepEqual(calls[0]?.form.getAll("areas"), ["r-eu"]);
    assert.equal(calls[0]?.form.get("status"), "active");
    await unmount();
  });

  it("after a rejected save keeps the submitted choices and shows every error", async () => {
    const { container, unmount } = await render(
      <OpportunityForm
        locale="en"
        submit={saveAction}
        opportunityId="opp-1"
        reference={reference}
        initial={stored}
        t={t}
      />,
    );
    answer = {
      errors: {
        modes: "required",
        areas: "areasRequired",
        offices: "officesRequired",
        salaryMin: "range",
        form: "tooManyActive",
      },
      values: { profession: ["p-fe"], modes: ["m-ww"], salaryMax: ["1000"] },
    };
    await submit(container);
    assert.equal(q<HTMLSelectElement>(container, "#profession").value, "p-fe");
    assert.equal(q<HTMLSelectElement>(container, "#salaryMax").value, "1000");
    assert.equal(q<HTMLSelectElement>(container, "#salaryMin").value, "");
    // No status came back: the select falls back to draft.
    assert.equal(q<HTMLSelectElement>(container, "#status").value, "draft");
    assert.equal(box(container, "modes", "m-ww").checked, true);
    assert.equal(box(container, "modes", "m-rr").checked, false);
    assert.equal(box(container, "areas", "r-eu").checked, false);
    assert.equal(box(container, "offices", "city-berlin").checked, false);

    // Each group's error is announced and tied to its fieldset, as for single fields.
    for (const [group, message] of [
      ["modes", "Required"],
      ["areas", "Pick the countries or regions people can work from"],
      ["offices", "Pick office cities"],
    ]) {
      const error = q(container, `#${group}-error`);
      assert.equal(error.textContent, message);
      assert.equal(error.getAttribute("role"), "alert");
      const fieldset = q(container, `input[name="${group}"]`).closest(
        "fieldset",
      );
      assert.equal(
        fieldset?.getAttribute("aria-describedby"),
        `${group}-error`,
      );
    }
    assert.equal(
      q(container, "#salaryMin-error").textContent,
      `"From" can't be higher than "To"`,
    );
    assert.equal(
      q(container, "#salaryMin").getAttribute("aria-invalid"),
      "true",
    );
    assert.match(
      q(container, "p[role=alert]").textContent ?? "",
      /already have 5 live roles/,
    );
    // Focus lands on the first problem in page order: the work formats, at their first option.
    assert.equal(
      window.document.activeElement,
      box(container, "modes", "m-ww"),
    );
    await unmount();
  });
});
