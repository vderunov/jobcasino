import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { Reference } from "@/domain/reference.ts";
import en from "@/i18n/messages/en.json";
import { interact, render, window } from "../../../../test/dom.ts";
import type { CandidateState } from "./actions.ts";

import { CandidateForm } from "./candidate-form.tsx";

// The page hands the form its server action; here a stand-in records the submitted fields
// and answers with whatever the test sets.
let answer: CandidateState = {};
const submitted: FormData[] = [];
const saveAction = async (_: CandidateState, form: FormData) => {
  submitted.push(form);
  return answer;
};

const reference: Reference = {
  professionGroups: [
    {
      label: "Engineering",
      options: [
        { id: "p-fe", label: "Frontend Engineer" },
        { id: "p-be", label: "Backend Engineer" },
      ],
    },
  ],
  modes: [
    { id: "m-ww", code: "worldwide_remote", label: "Remote, anywhere" },
    { id: "m-hy", code: "hybrid", label: "Hybrid" },
  ],
  countries: [
    { id: "c-de", label: "Germany" },
    { id: "c-ua", label: "Ukraine" },
  ],
  regions: [],
  cities: [
    { id: "city-berlin", label: "Berlin", countryId: "c-de" },
    { id: "city-munich", label: "Munich", countryId: "c-de" },
  ],
};

const t = { form: en.form, candidate: en.candidate };
const stored = {
  profession: "p-be",
  country: "c-de",
  city: "city-munich",
  modes: ["m-hy"],
  salary: "3000",
  includeUndisclosed: false,
  experience: "5",
  linkedin: "jane-doe",
  website: "https://jane.dev",
  openToIntros: false,
};

const $ = <T extends Element = HTMLElement>(root: Element, selector: string) =>
  root.querySelector(selector) as T | null;
const value = (root: Element, name: string) =>
  $<HTMLInputElement>(root, `[name="${name}"]`)?.value;
const checked = (root: Element, name: string, val?: string) =>
  $<HTMLInputElement>(
    root,
    val ? `[name="${name}"][value="${val}"]` : `[name="${name}"]`,
  )?.checked;
const labelOf = (root: Element, id: string) =>
  $(root, `label[for="${id}"]`)?.textContent;
const submit = (root: Element) =>
  interact(() => $<HTMLButtonElement>(root, "button[type=submit]")?.click());

beforeEach(() => {
  answer = {};
  submitted.length = 0;
});

describe("candidate form", () => {
  it("starts empty for a new candidate: no Spin link, open to intros", async () => {
    const { container, unmount } = await render(
      <CandidateForm
        locale="en"
        submit={saveAction}
        reference={reference}
        initial={null}
        saved={false}
        t={t}
      />,
    );
    assert.equal($(container, "h1")?.textContent, "Your ticket");
    assert.equal(labelOf(container, "profession"), "Profession");
    assert.equal(
      labelOf(container, "salary"),
      "Min salary, $ / month (optional)",
    );
    assert.equal(value(container, "profession"), "");
    assert.equal(checked(container, "openToIntros"), true);
    // Only one switch left: "open to intros". Start dates are for after the match.
    assert.equal(container.querySelector('input[name="available"]'), null);
    assert.equal(checked(container, "includeUndisclosed"), true);
    // No country yet: no cities to pick from.
    const city = $<HTMLSelectElement>(container, "#city");
    assert.equal(city?.disabled, true);
    assert.equal(city?.options[0]?.textContent, "Select…");
    assert.equal($(container, "output"), null);
    assert.equal($(container, 'a[href="/en/candidate/roulette"]'), null);
    // The LinkedIn prefix is read with the field.
    assert.equal(
      $(container, "#linkedin")?.getAttribute("aria-describedby"),
      "linkedin-prefix",
    );
    await unmount();
  });

  it("shows the stored profile, the saved note and the Spin link", async () => {
    const { container, unmount } = await render(
      <CandidateForm
        locale="en"
        submit={saveAction}
        reference={reference}
        initial={stored}
        saved
        t={t}
      />,
    );
    assert.equal($(container, "output")?.textContent, "Saved");
    assert.equal(value(container, "profession"), "p-be");
    assert.equal(value(container, "country"), "c-de");
    assert.equal(value(container, "city"), "city-munich");
    assert.equal(value(container, "salary"), "3000");
    assert.equal(value(container, "experience"), "5");
    assert.equal(value(container, "linkedin"), "jane-doe");
    assert.equal(value(container, "website"), "https://jane.dev");
    assert.equal(checked(container, "modes", "m-hy"), true);
    assert.equal(checked(container, "modes", "m-ww"), false);
    assert.equal(checked(container, "includeUndisclosed"), false);
    assert.equal(checked(container, "openToIntros"), false);
    assert.equal(
      $(container, 'a[href="/en/candidate/roulette"]')?.textContent,
      "Spin",
    );
    // Hybrid is a local mode: its checkbox drives the city field (CSS :has).
    assert.ok($(container, '[value="m-hy"]')?.hasAttribute("data-local"));
    assert.ok(!$(container, '[value="m-ww"]')?.hasAttribute("data-local"));
    await unmount();
  });

  it("lists the cities of the chosen country, or says there are none", async () => {
    const { container, unmount } = await render(
      <CandidateForm
        locale="en"
        submit={saveAction}
        reference={reference}
        initial={null}
        saved={false}
        t={t}
      />,
    );
    const country = $<HTMLSelectElement>(container, "#country");
    const pick = (id: string) =>
      interact(() => {
        if (!country) return;
        country.value = id;
        country.dispatchEvent(new Event("change", { bubbles: true }));
      });
    await pick("c-de");
    let city = $<HTMLSelectElement>(container, "#city");
    assert.equal(city?.disabled, false);
    assert.deepEqual(
      [...(city?.options ?? [])].map((o) => o.textContent),
      ["Select…", "Berlin", "Munich"],
    );
    await pick("c-ua");
    city = $<HTMLSelectElement>(container, "#city");
    assert.equal(city?.disabled, true);
    assert.equal(
      city?.options[0]?.textContent,
      "No cities for this country yet",
    );
    await unmount();
  });

  it("after a rejected submit keeps what was typed and points at each problem", async () => {
    const { container, unmount } = await render(
      <CandidateForm
        locale="en"
        submit={saveAction}
        reference={reference}
        initial={stored}
        saved
        t={t}
      />,
    );
    answer = {
      errors: { city: "cityRequired", linkedin: "invalid", modes: "required" },
      values: {
        profession: ["p-fe"],
        country: ["c-de"],
        city: ["gone-city"],
        linkedin: ["not a handle"],
        website: ["jane.dev"],
        salary: ["5000"],
        includeUndisclosed: ["on"],
      },
    };
    await submit(container);
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0]?.get("profession"), "p-be");
    assert.deepEqual(submitted[0]?.getAll("modes"), ["m-hy"]);

    // The saved note is gone once there are errors.
    assert.equal($(container, "output"), null);
    assert.equal(value(container, "profession"), "p-fe");
    assert.equal(value(container, "linkedin"), "not a handle");
    assert.equal(value(container, "website"), "jane.dev");
    assert.equal(value(container, "salary"), "5000");
    // A city that is not in the list falls back to "choose".
    assert.equal(value(container, "city"), "");
    // Flags follow the submitted form: missing means unchecked.
    assert.equal(checked(container, "includeUndisclosed"), true);
    assert.equal(checked(container, "openToIntros"), false);
    assert.equal(checked(container, "modes", "m-hy"), false);

    const linkedin = $(container, "#linkedin");
    assert.equal(linkedin?.getAttribute("aria-invalid"), "true");
    assert.equal(
      linkedin?.getAttribute("aria-describedby"),
      "linkedin-prefix linkedin-error",
    );
    assert.equal(
      $(container, "#linkedin-error")?.textContent,
      "Check this field",
    );
    assert.equal(
      $(container, "#city-error")?.textContent,
      "Pick a city for hybrid or on-site",
    );
    assert.equal(
      $(container, "fieldset")?.getAttribute("aria-describedby"),
      "modes-error",
    );
    assert.equal($(container, "#modes-error")?.textContent, "Required");
    // Focus lands on the first problem in page order: the work formats group, at its first option.
    assert.equal(window.document.activeElement, $(container, "fieldset input"));
    await unmount();
  });

  it("reports a failed save without losing the form", async () => {
    const { container, unmount } = await render(
      <CandidateForm
        locale="en"
        submit={saveAction}
        reference={reference}
        initial={null}
        saved={false}
        t={t}
      />,
    );
    // Required fields are empty: the browser keeps the form from being sent.
    await submit(container);
    assert.equal(submitted.length, 0);

    await interact(() => {
      for (const [id, v] of [
        ["profession", "p-fe"],
        ["country", "c-de"],
      ] as const) {
        const select = $<HTMLSelectElement>(container, `#${id}`);
        if (select) select.value = v;
      }
    });
    answer = { errors: { form: "save" }, values: { country: ["c-de"] } };
    await submit(container);
    assert.equal(submitted.length, 1);
    assert.equal(
      $(container, "p[role=alert]")?.textContent,
      "Could not save. Try again.",
    );
    assert.equal(window.document.activeElement, $(container, "p[role=alert]"));
    // The submitted country is back, with its cities.
    assert.equal(value(container, "country"), "c-de");
    assert.equal($<HTMLSelectElement>(container, "#city")?.disabled, false);
    assert.equal(value(container, "experience"), "");
    await unmount();
  });
});
