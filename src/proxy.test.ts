import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { localeCookie } from "./i18n/config.ts";
import { config, proxy } from "./proxy.ts";

const visit = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers }));

describe("proxy", () => {
  it("sends locale-less paths to the visitor's language, keeping path and query", () => {
    const response = visit("/candidate?x=1", {
      "accept-language": "uk-UA,uk;q=0.9,en;q=0.8",
    });
    assert.equal(response?.status, 307);
    assert.equal(
      response?.headers.get("location"),
      "http://localhost:3000/uk/candidate?x=1",
    );
  });

  it("a saved locale beats Accept-Language; the root goes to /{locale}", () => {
    const response = visit("/", {
      cookie: `${localeCookie}=uk`,
      "accept-language": "en",
    });
    assert.equal(response?.headers.get("location"), "http://localhost:3000/uk");
  });

  it("ignores a saved value that isn't a supported locale", () => {
    const response = visit("/", { cookie: `${localeCookie}=xx` });
    assert.equal(response?.headers.get("location"), "http://localhost:3000/en");
  });

  it("remembers the locale of a localized path for a year", () => {
    const response = visit("/uk/intros");
    const cookie = response?.cookies.get(localeCookie);
    assert.equal(cookie?.value, "uk");
    assert.equal(cookie?.maxAge, 60 * 60 * 24 * 365);
    assert.equal(cookie?.sameSite, "lax");
    assert.equal(response?.headers.get("location"), null, "no redirect");
  });

  it("does nothing when the saved locale already matches", () => {
    assert.equal(
      visit("/en/start", { cookie: `${localeCookie}=en` }),
      undefined,
    );
  });

  it("skips API routes, Next internals and files", () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    assert.ok(matcher.test("/candidate"));
    assert.ok(matcher.test("/"));
    for (const path of [
      "/api/auth/session",
      "/_next/static/a.js",
      "/favicon.ico",
      "/media/palm.mp4",
    ])
      assert.ok(!matcher.test(path), path);
  });
});
