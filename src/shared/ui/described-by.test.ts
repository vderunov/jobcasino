import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describedBy } from "./described-by.ts";

describe("describedBy", () => {
  it("a plain control has only its id and name", () => {
    assert.deepEqual(describedBy("email"), {
      id: "email",
      name: "email",
      "aria-invalid": undefined,
      "aria-describedby": undefined,
    });
  });

  it("points at the hint and the error, and marks the control invalid on error", () => {
    assert.deepEqual(describedBy("salary", "hint text", "required"), {
      id: "salary",
      name: "salary",
      "aria-invalid": true,
      "aria-describedby": "salary-hint salary-error",
    });
    assert.equal(
      describedBy("salary", "hint")["aria-describedby"],
      "salary-hint",
    );
    assert.equal(
      describedBy("salary", undefined, "invalid")["aria-describedby"],
      "salary-error",
    );
  });
});
