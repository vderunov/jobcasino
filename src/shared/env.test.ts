import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { env } from "./env.ts";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("env", () => {
  it("requires the database URL and the auth secret, naming the missing one", () => {
    delete process.env.DATABASE_URL;
    delete process.env.BETTER_AUTH_SECRET;
    assert.throws(() => env.databaseUrl, /DATABASE_URL/);
    assert.throws(() => env.authSecret, /BETTER_AUTH_SECRET/);
    process.env.DATABASE_URL = "postgres://x";
    process.env.BETTER_AUTH_SECRET = "s";
    assert.equal(env.databaseUrl, "postgres://x");
    assert.equal(env.authSecret, "s");
  });

  it("reads values late, so a variable set after import is seen", () => {
    delete process.env.RESEND_API_KEY;
    assert.equal(env.resendApiKey, undefined);
    process.env.RESEND_API_KEY = "re_test";
    assert.equal(env.resendApiKey, "re_test");
  });

  it("sends from Resend's onboarding address unless EMAIL_FROM is set", () => {
    delete process.env.EMAIL_FROM;
    assert.match(env.emailFrom, /onboarding@resend\.dev/);
    process.env.EMAIL_FROM = "Jobcasino <hi@jobcasino.dev>";
    assert.equal(env.emailFrom, "Jobcasino <hi@jobcasino.dev>");
  });

  it("Turnstile: optional outside Vercel production, required inside it", () => {
    delete process.env.VERCEL_ENV;
    delete process.env.TURNSTILE_SECRET_KEY;
    assert.equal(env.turnstileSecretKey, undefined);
    process.env.TURNSTILE_SECRET_KEY = "";
    assert.equal(env.turnstileSecretKey, undefined); // empty means unset

    process.env.VERCEL_ENV = "preview";
    assert.equal(env.turnstileSecretKey, undefined);

    process.env.VERCEL_ENV = "production";
    assert.throws(() => env.turnstileSecretKey, /TURNSTILE_SECRET_KEY/);
    process.env.TURNSTILE_SECRET_KEY = "0x-secret";
    assert.equal(env.turnstileSecretKey, "0x-secret");
  });
});
