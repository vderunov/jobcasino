import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { magicLinkEmail } from "./magic-link.ts";

describe("magicLinkEmail", () => {
  it("localizes and falls back to English", () => {
    assert.match(magicLinkEmail("https://x.test/a", "uk").subject, /Jobcasino/);
    assert.equal(
      magicLinkEmail("https://x.test/a", "uk").subject,
      "Посилання для входу в Jobcasino",
    );
    assert.equal(
      magicLinkEmail("https://x.test/a", "fr").subject,
      "Your Jobcasino sign-in link",
    );
  });

  it("escapes the link inside HTML", () => {
    const { html, text } = magicLinkEmail('https://x.test/?a=1&b="2"', "en");
    assert.match(html, /href="https:\/\/x\.test\/\?a=1&#38;b=&#34;2&#34;"/);
    assert.match(text, /a=1&b="2"/);
  });
});
