import assert from "node:assert/strict";
import { describe, it } from "node:test";
import en from "@/i18n/messages/en.json";
import { interact, render, window } from "../../../../test/dom.ts";
import { AreaPicker } from "./area-picker.tsx";

const t = {
  find: en.employer.findCountry,
  hint: en.employer.findCountryHint,
  none: en.employer.noCountry,
};
const regions = [{ id: "r-eu", label: "Europe" }];
const countries = [
  { id: "c-ci", label: "Côte d'Ivoire" },
  { id: "c-de", label: "Germany" },
  { id: "c-ua", label: "Ukraine" },
];

/** Types like a person: React hears the input event, not a bare value change. */
function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const visible = (root: Element) =>
  [...root.querySelectorAll("label:not([hidden]) input[name=areas]")].map(
    (i) => (i as HTMLInputElement).value,
  );

describe("AreaPicker", () => {
  it("lists regions and picked countries; the rest wait for a search", async () => {
    const { container, unmount } = await render(
      <form>
        <AreaPicker
          regions={regions}
          countries={countries}
          selected={new Set(["c-ua"])}
          t={t}
        />
      </form>,
    );
    assert.deepEqual(visible(container), ["r-eu", "c-ua"]);
    // Every country is in the form, hidden or not, so a picked one is never lost.
    assert.equal(container.querySelectorAll("input[name=areas]").length, 4);
    const search = container.querySelector(
      "input[type=search]",
    ) as HTMLInputElement;
    assert.equal(search.closest("label")?.textContent, t.find);
    assert.equal(
      container.querySelector(`#${search.getAttribute("aria-describedby")}`)
        ?.textContent,
      t.hint,
    );
    // The search box has no name: it never reaches the server.
    assert.equal(search.name, "");

    // Accents and case don't matter.
    await interact(() => type(search, "cote"));
    assert.deepEqual(visible(container), ["r-eu", "c-ci", "c-ua"]);
    assert.equal(container.querySelector("output")?.textContent, "");

    // A picked match stays after the search is cleared; an unpicked one hides.
    await interact(() =>
      (
        container.querySelector('input[value="c-ci"]') as HTMLInputElement
      ).click(),
    );
    await interact(() => type(search, ""));
    assert.deepEqual(visible(container), ["r-eu", "c-ci", "c-ua"]);
    // Unpicking works the same way.
    await interact(() =>
      (
        container.querySelector('input[value="c-ua"]') as HTMLInputElement
      ).click(),
    );
    assert.deepEqual(visible(container), ["r-eu", "c-ci"]);

    await interact(() => type(search, "atlantis"));
    assert.equal(container.querySelector("output")?.textContent, t.none);
    await unmount();
  });

  it("Enter in the search doesn't send the form", async () => {
    let sent = 0;
    const { container, unmount } = await render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sent++;
        }}
      >
        <AreaPicker
          regions={regions}
          countries={countries}
          selected={new Set()}
          t={t}
        />
      </form>,
    );
    const search = container.querySelector(
      "input[type=search]",
    ) as HTMLInputElement;
    const enter = new window.KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await interact(() => search.dispatchEvent(enter as unknown as Event));
    assert.equal(enter.defaultPrevented, true);
    const other = new window.KeyboardEvent("keydown", {
      key: "a",
      bubbles: true,
      cancelable: true,
    });
    await interact(() => search.dispatchEvent(other as unknown as Event));
    assert.equal(other.defaultPrevented, false);
    assert.equal(sent, 0);
    await unmount();
  });
});
