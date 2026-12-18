import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { negotiateLocale, withLocale } from "./config.ts";

describe("negotiateLocale", () => {
  it("falls back to English without a header", () => {
    assert.equal(negotiateLocale(null), "en");
    assert.equal(negotiateLocale(""), "en");
  });

  it("matches Ukrainian by base language", () => {
    assert.equal(negotiateLocale("uk-UA,uk;q=0.9,en;q=0.8"), "uk");
  });

  it("respects quality order, not header order", () => {
    assert.equal(negotiateLocale("en;q=0.5, uk;q=0.9"), "uk");
  });

  it("skips unsupported languages and q=0", () => {
    assert.equal(negotiateLocale("de-DE, uk;q=0, en;q=0.1"), "en");
    assert.equal(negotiateLocale("fr, de"), "en");
    // A malformed quality counts as 0, not as the best match.
    assert.equal(negotiateLocale("uk;q=abc, en;q=0.2"), "en");
  });
});

describe("withLocale", () => {
  it("replaces an existing locale prefix", () => {
    assert.equal(withLocale("/en/candidate/spin", "uk"), "/uk/candidate/spin");
    assert.equal(withLocale("/uk", "en"), "/en");
  });

  it("adds a prefix when missing", () => {
    assert.equal(withLocale("/", "uk"), "/uk");
    assert.equal(withLocale("/employer", "en"), "/en/employer");
  });
});
