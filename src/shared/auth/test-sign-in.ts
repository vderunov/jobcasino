// Test support: real sign-in through the Better Auth route on the test database, the way a
// visitor does it (magic link in the console email, then the verify link). Not a test file.
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { request } from "../../../test/next.ts";
import { GET, POST } from "../../app/api/auth/[...all]/route.ts";
import { db } from "../../domain/test-db.ts";

const origin = "http://localhost:3000";

/** Better Auth limits by client IP and keeps its counters across tests: one fresh IP per request. */
export const someIp = () => `198.51.${randomInt(0, 256)}.${randomInt(1, 255)}`;

/** Asks for a magic link; returns the response status and the text of the email sent. */
export async function requestLink(email: string, ip = someIp(), locale = "en") {
  const logged: string[] = [];
  const info = console.info;
  console.info = (message: string) => logged.push(message);
  try {
    const response = await POST(
      new Request(`${origin}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({
          email,
          callbackURL: "/en/start",
          metadata: { locale },
        }),
      }),
    );
    return { status: response.status, email: logged.join("\n") };
  } finally {
    console.info = info;
  }
}

/** Signs the user in and puts the session cookie on the mocked request headers. */
export async function signIn(userId: string) {
  const { rows } = await db.query<{ email: string }>(
    "SELECT email FROM users WHERE id = $1",
    [userId],
  );
  assert.equal(rows.length, 1, "the user exists");
  const link = await requestLink(String(rows[0]?.email));
  const url = String(/https?:\/\/\S+/.exec(link.email));
  const verified = await GET(
    new Request(url, { headers: { "x-forwarded-for": someIp() } }),
  );
  assert.equal(verified.status, 302, "the link signs in");
  request.headers = new Headers({
    cookie: verified.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; "),
  });
}
