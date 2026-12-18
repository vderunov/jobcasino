import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { prerender } from "react-dom/static";
import {
  candidate,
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
let CandidatePage: typeof import("./page.tsx").default;

describe("candidate profile page (Postgres)", { skip: skipWithoutDb }, () => {
  before(async () => {
    await openTestDb();
    CandidatePage = (await import("./page.tsx")).default;
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.locale = "en";
    request.headers = new Headers();
  });

  const open = (saved?: string) =>
    CandidatePage({
      params: Promise.resolve({ locale: request.locale }),
      searchParams: Promise.resolve(saved ? { saved } : {}),
    });

  it("sends visitors without a session to sign in, coming back here", async () => {
    assert.equal(await redirectOf(open), "/en/sign-in?next=%2Fen%2Fcandidate");
  });

  it("shows an empty ticket to a new user", async () => {
    await signIn(await user());
    const page = await html(await open());
    assert.match(page, /<h1[^>]*>Your ticket<\/h1>/);
    assert.doesNotMatch(page, /<output/);
    assert.doesNotMatch(page, /href="\/en\/candidate\/roulette"/);
  });

  it("shows the stored profile and the 'saved' note after saving", async () => {
    request.locale = "uk";
    const userId = await user();
    const id = await candidate({ userId, salary: 3000 });
    await db.query(
      "UPDATE candidate_profiles SET website_url = 'https://jane.dev' WHERE id = $1",
      [id],
    );
    await signIn(userId);
    const page = await html(await open("1"));
    assert.match(page, /<h1[^>]*>Ваш квиток<\/h1>/);
    assert.match(page, /<output[^>]*>.*Збережено/);
    assert.match(page, /value="https:\/\/jane.dev"/);
    assert.match(page, /<option value="3000" selected="">/);
    assert.match(page, /href="\/uk\/candidate\/roulette"/);
  });
});
