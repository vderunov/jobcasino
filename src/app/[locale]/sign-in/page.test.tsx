import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { prerender } from "react-dom/static";
import {
  closeTestDb,
  db,
  openTestDb,
  resetData,
  skipWithoutDb,
  user,
} from "@/domain/test-db.ts";
import { mockNextRequest, redirectOf, request } from "../../../../test/next.ts";

/** A real Better Auth session for `userId`: a sessions row and its signed cookie. */
async function signIn(userId: string) {
  const token = randomUUID().replaceAll("-", "");
  await db.query(
    "INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 day')",
    [userId, token],
  );
  const key = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(process.env.BETTER_AUTH_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = Buffer.from(
    await webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)),
  ).toString("base64");
  request.headers = new Headers({
    cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`,
  });
}

const html = async (ui: React.ReactNode) =>
  new Response((await prerender(ui)).prelude).text();

mockNextRequest();
let SignInPage: typeof import("./page.tsx").default;

describe("sign-in page (Postgres)", { skip: skipWithoutDb }, () => {
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  before(async () => {
    await openTestDb();
    SignInPage = (await import("./page.tsx")).default;
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.locale = "en";
    request.pathname = "/en/sign-in";
    request.headers = new Headers();
    delete process.env.TURNSTILE_SITE_KEY;
  });
  afterEach(() => {
    if (siteKey === undefined) delete process.env.TURNSTILE_SITE_KEY;
    else process.env.TURNSTILE_SITE_KEY = siteKey;
  });

  const open = (params: Record<string, string> = {}) =>
    SignInPage({
      params: Promise.resolve({ locale: request.locale }),
      searchParams: Promise.resolve(params),
    });

  it("shows the email form, the logo home link and the language switch", async () => {
    const page = await html(await open());
    assert.match(page, /<h1[^>]*>Sign in<\/h1>/);
    assert.match(page, /<a href="\/en"[^>]*>jobcasino<\/a>/);
    assert.match(page, /<nav aria-label="Language"/);
    assert.match(page, /href="\/uk\/sign-in"/);
    // No bot check configured: the button works right away, no expired-link note.
    assert.doesNotMatch(page, /<button type="submit"[^>]*disabled/);
    assert.doesNotMatch(page, /role="alert"/);
  });

  it("after a failed link, says so", async () => {
    const page = await html(await open({ error: "link" }));
    assert.match(page, /role="alert"[^>]*>.*That link has expired/);
  });

  it("with a Turnstile key, the button waits for the bot check", async () => {
    process.env.TURNSTILE_SITE_KEY = "site-key";
    const page = await html(await open());
    assert.match(page, /<button type="submit"[^>]*disabled/);
  });

  it("sends a signed-in visitor on, only to a page of this site and locale", async () => {
    await signIn(await user());
    assert.equal(
      await redirectOf(() => open({ next: "/en/intros" })),
      "/en/intros",
    );
    assert.equal(
      await redirectOf(() => open({ next: "//evil.example" })),
      "/en/start",
    );
    assert.equal(await redirectOf(() => open()), "/en/start");
  });
});
