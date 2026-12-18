import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "../../../test/dom.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { describedBy } from "./described-by.ts";
import { Field } from "./field.tsx";

const html = (ui: React.ReactNode) => {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(ui),
    "text/html",
  );
  return doc.body;
};

describe("Field", () => {
  it("labels the control and links hint and error to it", () => {
    const body = html(
      <Field
        name="email"
        label="Email"
        hint="We never share it"
        error="Required"
      >
        <input {...describedBy("email", "We never share it", "Required")} />
      </Field>,
    );
    const input = body.querySelector("input");
    const label = body.querySelector("label");
    assert.equal(label?.getAttribute("for"), "email");
    assert.equal(input?.id, "email");
    assert.equal(input?.getAttribute("aria-invalid"), "true");
    const described = input?.getAttribute("aria-describedby")?.split(" ") ?? [];
    assert.deepEqual(
      described.map((id) => body.querySelector(`#${id}`)?.textContent),
      ["We never share it", "Required"],
    );
    assert.equal(body.querySelector("[role=alert]")?.textContent, "Required");
  });

  it("renders only the label and control when there is nothing to say", () => {
    const body = html(
      <Field name="city" label="City" className="wide">
        <input {...describedBy("city")} />
      </Field>,
    );
    assert.equal(body.querySelector("[role=alert]"), null);
    assert.equal(body.querySelector("#city-hint"), null);
    assert.equal(
      body.querySelector("input")?.hasAttribute("aria-invalid"),
      false,
    );
    assert.equal(
      body.querySelector("input")?.hasAttribute("aria-describedby"),
      false,
    );
    assert.match(body.firstElementChild?.className ?? "", /field wide/);
  });
});
