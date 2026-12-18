import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXPERIENCE_STEPS,
  linkedinHandle,
  parseDomain,
  parseLine,
  parseLinkedin,
  parseStep,
  parseUrl,
  SALARY_STEPS,
} from "./form-values.ts";

describe("parseStep", () => {
  it("accepts only listed values", () => {
    assert.deepEqual(parseStep("", SALARY_STEPS), { value: null });
    assert.deepEqual(parseStep("1000000", SALARY_STEPS), { value: 1000000 });
    assert.deepEqual(parseStep("0", EXPERIENCE_STEPS), { value: 0 });
    for (const raw of ["1 000", "1000.0", "-500", "4999", "11", "1e3"])
      assert.deepEqual(parseStep(raw, [...SALARY_STEPS, ...EXPERIENCE_STEPS]), {
        error: "invalid",
      });
  });
});

describe("parseLinkedin", () => {
  it("turns a handle or a profile link into our own link", () => {
    for (const raw of [
      "jane-doe",
      "Jane-Doe",
      "linkedin.com/in/jane-doe",
      "https://ua.linkedin.com/in/jane-doe/",
      "https://www.linkedin.com/in/jane-doe?trk=feed",
    ])
      assert.deepEqual(parseLinkedin(raw), {
        value: "https://www.linkedin.com/in/jane-doe",
      });
  });

  it("rejects other sites and odd handles", () => {
    for (const raw of [
      "https://evil.example/in/jane-doe",
      "https://linkedin.com.evil.example/in/jane-doe",
      "https://www.linkedin.com/company/acme",
      "javascript:alert(1)",
      "jane doe",
      "jd",
      "jane/../x",
    ])
      assert.deepEqual(parseLinkedin(raw), { error: "linkedin" }, raw);
  });

  it("shows the handle back in the form", () => {
    assert.equal(
      linkedinHandle("https://www.linkedin.com/in/jane-doe"),
      "jane-doe",
    );
    assert.equal(linkedinHandle("https://evil.example/x"), "");
    assert.equal(linkedinHandle(null), "");
  });
});

describe("parseUrl", () => {
  it("keeps http(s) links and adds https:// when the scheme is missing", () => {
    assert.deepEqual(parseUrl(""), { value: null });
    assert.deepEqual(parseUrl("ada.dev/work"), {
      value: "https://ada.dev/work",
    });
    assert.deepEqual(parseUrl("HTTP://ada.dev"), { value: "http://ada.dev/" });
    assert.deepEqual(parseUrl("https://github.com/ada?tab=repos"), {
      value: "https://github.com/ada?tab=repos",
    });
  });

  it("rejects other schemes, credentials, bare hosts, junk and very long links", () => {
    for (const raw of [
      "javascript:alert(1)",
      "ftp://ada.dev",
      "data:text/html,<script>",
      "https://user:pw@ada.dev",
      "https://ada.dev@evil.example", // the "ada.dev" part is a username
      "localhost",
      "not a site",
      `https://ada.dev/${"x".repeat(300)}`,
    ])
      assert.deepEqual(parseUrl(raw), { error: "url" }, raw);
  });
});

describe("parseDomain", () => {
  it("keeps only the host", () => {
    for (const raw of [
      "example.com",
      "EXAMPLE.com",
      "www.example.com",
      "https://example.com",
      "https://example.com/",
    ])
      assert.deepEqual(parseDomain(raw), { value: "https://example.com" }, raw);
    assert.deepEqual(parseDomain("shop.acme.co.uk"), {
      value: "https://shop.acme.co.uk",
    });
    assert.deepEqual(parseDomain("пример.укр"), {
      value: "https://xn--e1afmkfd.xn--j1amh",
    });
  });

  it("rejects paths, queries, ports, credentials, IPs and other schemes", () => {
    for (const raw of [
      "example.com/careers",
      "example.com?ref=1",
      "example.com#x",
      "example.com:8080",
      "user@example.com",
      "https://example.com@evil.example",
      "127.0.0.1",
      "[::1]",
      "localhost",
      "ftp://example.com",
      "javascript:alert(1)",
      "acme",
      "acme@",
      `${"a".repeat(250)}.com`,
    ])
      assert.deepEqual(parseDomain(raw), { error: "domain" }, raw);
  });
});

describe("parseLine", () => {
  it("requires text and rejects control characters", () => {
    assert.deepEqual(parseLine("", 10), { error: "required" });
    assert.deepEqual(parseLine("Acme", 10), { value: "Acme" });
    assert.deepEqual(parseLine("a\nb", 10), { error: "invalid" });
    assert.deepEqual(parseLine("x".repeat(11), 10), { error: "invalid" });
  });
});
