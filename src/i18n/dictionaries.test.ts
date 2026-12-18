import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { mockNextRequest, redirectOf, request } from "../../test/next.ts";

mockNextRequest();

describe("dictionaries", () => {
  let dictionaries: typeof import("./dictionaries.ts");
  before(async () => {
    dictionaries = await import("./dictionaries.ts");
  });

  it("loads the messages of the locale in the URL", async () => {
    request.locale = "uk";
    const { locale, t } = await dictionaries.getDictionary();
    assert.equal(locale, "uk");
    const uk = (await import("./messages/uk.json")).default;
    assert.deepEqual(t, uk);

    request.locale = "en";
    const en = await dictionaries.getDictionary();
    assert.equal(en.locale, "en");
    assert.notDeepEqual(en.t, uk);
  });

  it("answers 404 for an unsupported locale segment", async () => {
    request.locale = "de";
    assert.equal(await redirectOf(() => dictionaries.getLocale()), "404");
  });

  it("both locales have the same keys (plural forms may differ per language)", async () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([key, child]) =>
            keys(child, `${prefix}${key}.`),
          )
        : [prefix.replace(/(zero|one|two|few|many|other)\.$/, "#.")];
    const en = (await import("./messages/en.json")).default;
    const uk = (await import("./messages/uk.json")).default;
    const unique = (list: string[]) => [...new Set(list)].sort();
    assert.deepEqual(unique(keys(uk)), unique(keys(en)));
  });
});
