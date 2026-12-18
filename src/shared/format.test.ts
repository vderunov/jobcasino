import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { date, dateTime, percent, usd } from "./format.ts";

const moment = new Date("2026-12-18T14:30:00Z");

describe("format", () => {
  it("whole dollars", () => {
    assert.equal(usd("en").format(3000), "$3,000");
    assert.equal(usd("en").format(2999.6), "$3,000");
  });

  it("odds with up to two decimals", () => {
    assert.equal(percent("en").format(0.125), "12.5%");
    assert.equal(percent("en").format(1 / 3), "33.33%");
  });

  it("dates follow the locale", () => {
    assert.match(date("en").format(moment), /Dec 18, 2026/);
    assert.match(date("uk").format(moment), /18 груд\. 2026/);
  });

  it("date and time in UTC when asked", () => {
    assert.match(
      dateTime("en", "UTC").format(moment),
      /Dec 18, 2026, 2:30\sPM/,
    );
    assert.ok(dateTime("en").format(moment).startsWith("Dec 18, 2026"));
  });

  it("reuses one formatter per locale and kind", () => {
    assert.equal(usd("en"), usd("en"));
    assert.notEqual(usd("en"), usd("uk"));
    assert.notEqual(dateTime("en"), dateTime("en", "UTC"));
  });
});
