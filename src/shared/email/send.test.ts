import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { env } from "../env.ts";
import { sendEmail } from "./send.ts";

const email = {
  to: "ada@example.com",
  subject: "Your link",
  text: "https://jobcasino.dev/x",
  html: "<a>x</a>",
};
const saved = { ...process.env };

afterEach(() => {
  process.env = { ...saved };
  env.isProduction = false;
  mock.restoreAll();
});

describe("sendEmail", () => {
  it("without an API key in development, prints the email instead of sending", async () => {
    delete process.env.RESEND_API_KEY;
    const fetch = mock.method(globalThis, "fetch");
    const info = mock.method(console, "info", () => {});
    await sendEmail(email);
    assert.equal(fetch.mock.callCount(), 0);
    const printed = String(info.mock.calls[0]?.arguments[0]);
    assert.match(printed, /to=ada@example\.com/);
    assert.match(printed, /https:\/\/jobcasino\.dev\/x/); // the link is usable from the console
  });

  it("without an API key in production, fails instead of silently dropping mail", async () => {
    delete process.env.RESEND_API_KEY;
    env.isProduction = true;
    await assert.rejects(sendEmail(email), /RESEND_API_KEY is not set/);
  });

  it("posts to Resend with the key and the configured sender", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.EMAIL_FROM = "Jobcasino <hi@jobcasino.dev>";
    const fetch = mock.method(globalThis, "fetch", async () =>
      Response.json({ id: "1" }),
    );
    await sendEmail(email);
    const [url, init] = fetch.mock.calls[0]?.arguments as [string, RequestInit];
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(init.method, "POST");
    assert.equal(
      (init.headers as Record<string, string>).Authorization,
      "Bearer re_test",
    );
    assert.deepEqual(JSON.parse(String(init.body)), {
      from: "Jobcasino <hi@jobcasino.dev>",
      ...email,
    });
  });

  it("surfaces Resend's error status and message", async () => {
    process.env.RESEND_API_KEY = "re_test";
    mock.method(
      globalThis,
      "fetch",
      async () => new Response("daily quota exceeded", { status: 429 }),
    );
    await assert.rejects(
      sendEmail(email),
      /Resend failed: 429 daily quota exceeded/,
    );
  });
});
