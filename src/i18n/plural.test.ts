import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { plural } from "./plural.ts";

const uk = {
  one: "{count} учасник",
  few: "{count} учасники",
  many: "{count} учасників",
  other: "{count} учасника",
};

describe("plural", () => {
  it("uses Ukrainian one/few/many forms", () => {
    assert.equal(plural("uk", 1, uk), "1 учасник");
    assert.equal(plural("uk", 21, uk), "21 учасник");
    assert.equal(plural("uk", 3, uk), "3 учасники");
    assert.equal(plural("uk", 5, uk), "5 учасників");
    assert.equal(plural("uk", 11, uk), "11 учасників");
  });

  it("falls back to `other` and formats numbers per locale", () => {
    assert.equal(
      plural("en", 1200, { other: "{count} eligible" }),
      "1,200 eligible",
    );
    // Copy with only one/other still reads right where Ukrainian needs "many".
    assert.equal(
      plural("uk", 5, { one: "{count} роль", other: "{count} ролі" }),
      "5 ролі",
    );
  });
});
