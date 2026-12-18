import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { CompanyField } from "@/domain/employer-form.ts";
import en from "@/i18n/messages/en.json";
import { interact, render, window } from "../../../../test/dom.ts";
import type { FormState } from "./actions.ts";

import { CompanyForm } from "./company-form.tsx";

// Stand-in for the server action: records what the form sent, answers as the test says.
let answer: FormState<CompanyField> = {};
const submitted: FormData[] = [];
const saveAction = async (_: FormState<CompanyField>, form: FormData) => {
  submitted.push(form);
  return answer;
};

const t = { form: en.form, employer: en.employer };
const input = (root: Element, id: string) =>
  root.querySelector(`#${id}`) as HTMLInputElement;
const submit = (root: Element) =>
  interact(() =>
    (root.querySelector("button[type=submit]") as HTMLButtonElement).click(),
  );

beforeEach(() => {
  answer = {};
  submitted.length = 0;
});

describe("company form", () => {
  it("asks for a name (required) and an optional website", async () => {
    const { container, unmount } = await render(
      <CompanyForm submit={saveAction} t={t} />,
    );
    assert.equal(container.querySelector("h1")?.textContent, "Your company");
    assert.equal(
      container.querySelector('label[for="name"]')?.textContent,
      "Company name",
    );
    assert.equal(
      container.querySelector('label[for="website"]')?.textContent,
      "Website (optional)",
    );
    assert.equal(input(container, "name").required, true);
    assert.equal(input(container, "website").required, false);
    assert.equal(container.querySelector("[role=alert]"), null);
    // Nothing is sent without a name.
    await submit(container);
    assert.equal(submitted.length, 0);
    await unmount();
  });

  it("sends the fields and, when rejected, shows errors next to what was typed", async () => {
    const { container, unmount } = await render(
      <CompanyForm submit={saveAction} t={t} />,
    );
    await interact(() => {
      input(container, "name").value = "Acme";
      input(container, "website").value = "not a site";
    });
    answer = {
      errors: { website: "invalid" },
      values: { name: ["Acme"], website: ["not a site"] },
    };
    await submit(container);
    assert.equal(submitted[0]?.get("name"), "Acme");
    assert.equal(submitted[0]?.get("website"), "not a site");

    assert.equal(input(container, "name").value, "Acme");
    const website = input(container, "website");
    assert.equal(website.value, "not a site");
    assert.equal(website.getAttribute("aria-invalid"), "true");
    assert.equal(website.getAttribute("aria-describedby"), "website-error");
    assert.equal(
      container.querySelector("#website-error")?.textContent,
      "Check this field",
    );
    assert.equal(input(container, "name").hasAttribute("aria-invalid"), false);
    // Focus lands on the field to fix, not on the page.
    assert.equal(window.document.activeElement, website);
    await unmount();
  });

  it("explains a form-level failure", async () => {
    const { container, unmount } = await render(
      <CompanyForm submit={saveAction} t={t} />,
    );
    await interact(() => {
      input(container, "name").value = "Acme";
    });
    answer = { errors: { form: "companyExists" }, values: { name: ["Acme"] } };
    await submit(container);
    assert.equal(
      container.querySelector("p[role=alert]")?.textContent,
      "You already have a company. Reload the page to open it.",
    );
    // No field to fix: focus goes to the message itself.
    assert.equal(
      window.document.activeElement,
      container.querySelector("p[role=alert]"),
    );
    await unmount();
  });
});
