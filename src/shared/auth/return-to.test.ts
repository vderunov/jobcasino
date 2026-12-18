import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeReturnTo } from "./return-to.ts";

describe("safeReturnTo", () => {
  it("keeps same-locale paths", () => {
    assert.equal(safeReturnTo("/en/candidate", "en"), "/en/candidate");
    assert.equal(safeReturnTo("/uk", "uk"), "/uk");
  });

  it("rejects foreign, protocol-relative and other-locale targets", () => {
    for (const value of [
      "https://evil.test",
      "//evil.test",
      "/\\evil.test",
      "/uk/x",
      "/english",
      undefined,
      ["/en"],
    ]) {
      assert.equal(safeReturnTo(value, "en"), "/en/start");
    }
  });
});
