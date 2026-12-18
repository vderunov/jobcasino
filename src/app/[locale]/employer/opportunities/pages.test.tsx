import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { prerender } from "react-dom/static";
import {
  closeTestDb,
  company,
  db,
  openTestDb,
  opportunity,
  resetData,
  skipWithoutDb,
  user,
} from "@/domain/test-db.ts";
import {
  mockNextRequest,
  redirectOf,
  request,
} from "../../../../../test/next.ts";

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
let NewPage: typeof import("./new/page.tsx").default;
let EditPage: typeof import("./[id]/page.tsx").default;

describe("role pages (Postgres)", { skip: skipWithoutDb }, () => {
  before(async () => {
    await openTestDb();
    NewPage = (await import("./new/page.tsx")).default;
    EditPage = (await import("./[id]/page.tsx")).default;
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.locale = "en";
    request.headers = new Headers();
  });

  const edit = (id: string) =>
    EditPage({
      params: Promise.resolve({ locale: request.locale, id }),
      searchParams: Promise.resolve({}),
    });
  const owner = async () => {
    const ownerId = await user();
    const companyId = await company({ ownerId });
    await signIn(ownerId);
    return companyId;
  };

  describe("new role", () => {
    it("needs a session", async () => {
      assert.equal(
        await redirectOf(() => NewPage()),
        "/en/sign-in?next=%2Fen%2Femployer%2Fopportunities%2Fnew",
      );
    });

    it("sends a user without a company to create one first", async () => {
      await signIn(await user());
      assert.equal(await redirectOf(() => NewPage()), "/en/employer");
    });

    it("shows an empty role form to a company member", async () => {
      await owner();
      const page = await html(await NewPage());
      assert.match(page, /<h1[^>]*>New role<\/h1>/);
      assert.match(page, /<option value="draft" selected="">Draft<\/option>/);
    });
  });

  describe("edit role", () => {
    it("needs a session, coming back to the same role", async () => {
      const id = randomUUID();
      assert.equal(
        await redirectOf(() => edit(id)),
        `/en/sign-in?next=%2Fen%2Femployer%2Fopportunities%2F${id}`,
      );
    });

    it("sends a user without a company to create one first", async () => {
      await signIn(await user());
      assert.equal(await redirectOf(() => edit(randomUUID())), "/en/employer");
    });

    it("answers 404 for a malformed id, a missing role and another company's role", async () => {
      await owner();
      const foreign = await opportunity({ companyId: await company() });
      for (const id of ["not-a-uuid", randomUUID(), foreign])
        assert.equal(await redirectOf(() => edit(id)), "404", id);
    });

    it("shows the stored role in the member's language", async () => {
      request.locale = "uk";
      const companyId = await owner();
      const id = await opportunity({
        companyId,
        status: "paused",
        salaryMin: 2000,
        salaryMax: 4000,
      });
      const page = await html(await edit(id));
      assert.match(page, /<h1[^>]*>Вакансія<\/h1>/);
      assert.match(page, /<option value="paused" selected="">/);
      assert.match(page, /<option value="2000" selected="">/);
      assert.match(page, /<option value="4000" selected="">/);
      assert.match(page, /href="\/uk\/employer"/);
    });
  });
});
