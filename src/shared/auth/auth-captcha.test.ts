// With a Turnstile secret, sign-in needs a captcha token. Own file: auth.ts reads the secret
// once, when it is first imported.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { mockNextRequest } from "../../../test/next.ts";
import {
  closeTestDb,
  openTestDb,
  skipWithoutDb,
} from "../../domain/test-db.ts";

mockNextRequest();

describe("sign-in bot check (Postgres)", { skip: skipWithoutDb }, () => {
  let auth: typeof import("./auth.ts").auth;
  before(async () => {
    await openTestDb();
    process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";
    ({ auth } = await import("./auth.ts"));
  });
  after(async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    await closeTestDb();
  });

  it("refuses a magic link request without a captcha token and sends no email", async () => {
    const logged: string[] = [];
    const info = console.info;
    console.info = (message: string) => logged.push(message);
    try {
      const response = await auth.handler(
        new Request("http://localhost:3000/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
            "x-forwarded-for": "192.0.2.10",
          },
          body: JSON.stringify({
            email: "bot@example.com",
            callbackURL: "/en",
          }),
        }),
      );
      assert.equal(response.status, 400);
      assert.match(await response.text(), /captcha/i);
    } finally {
      console.info = info;
    }
    assert.deepEqual(logged, []);
  });
});
