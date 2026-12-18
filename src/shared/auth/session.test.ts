import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { mockNextRequest, redirectOf, request } from "../../../test/next.ts";
import {
  closeTestDb,
  db,
  openTestDb,
  resetData,
  skipWithoutDb,
  user,
} from "../../domain/test-db.ts";

mockNextRequest();

let signIn: typeof import("./test-sign-in.ts").signIn;
let requestLink: typeof import("./test-sign-in.ts").requestLink;
let someIp: typeof import("./test-sign-in.ts").someIp;
let session: typeof import("./session.ts");
let acting: typeof import("./acting-user.ts");
let actions: typeof import("./actions.ts");

const counter = async (key: string) =>
  (
    await db.query<{ hits: number }>(
      "SELECT hits FROM app_rate_limits WHERE key = $1",
      [key],
    )
  ).rows[0]?.hits;

const fillCounter = (key: string, hits: number) =>
  db.query(
    "INSERT INTO app_rate_limits (key, window_started_at, hits) VALUES ($1, now(), $2)",
    [key, hits],
  );

describe("auth and sessions (Postgres)", { skip: skipWithoutDb }, () => {
  before(async () => {
    await openTestDb();
    ({ signIn, requestLink, someIp } = await import("./test-sign-in.ts"));
    session = await import("./session.ts");
    acting = await import("./acting-user.ts");
    actions = await import("./actions.ts");
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    request.headers = new Headers();
  });

  it("without a session cookie there is no session, and requireUser sends to sign-in", async () => {
    assert.equal(await session.getSession(), null);
    assert.equal(
      await redirectOf(() => session.requireUser("uk", "/uk/intros?x=1")),
      "/uk/sign-in?next=%2Fuk%2Fintros%3Fx%3D1",
    );
  });

  it("a magic link signs the user in", async () => {
    const id = await user();
    await signIn(id);
    assert.equal((await session.getSession())?.user.id, id);
    assert.equal((await session.requireUser("en", "/en/start")).id, id);
  });

  it("the email follows the locale of the sign-in page", async () => {
    const { status, email } = await requestLink(
      "ua@example.com",
      someIp(),
      "uk",
    );
    assert.equal(status, 200);
    assert.match(email, /Посилання для входу в Jobcasino/);
  });

  it("stops after 3 sign-in emails to one address per hour, even from different IPs", async () => {
    for (let i = 0; i < 3; i++)
      assert.equal((await requestLink("flood@example.com")).status, 200);
    const fourth = await requestLink("flood@example.com");
    assert.equal(fourth.status, 429);
    assert.equal(fourth.email, "", "no email goes out");
  });

  it("allows 3 sign-in requests per minute from one IP", async () => {
    const ip = someIp();
    for (let i = 0; i < 3; i++)
      assert.equal((await requestLink(`ip${i}@example.com`, ip)).status, 200);
    assert.equal((await requestLink("ip3@example.com", ip)).status, 429);
  });

  it("an acting user is counted per user and per client IP (first forwarded address)", async () => {
    const id = await user();
    await signIn(id);
    request.headers.set("x-forwarded-for", "203.0.113.5, 10.0.0.1");
    assert.equal((await acting.requireActingUser("en", "/en/intros")).id, id);
    assert.equal(await counter(`user:${id}`), 1);
    assert.equal(await counter("ip:203.0.113.5"), 1);
  });

  it("without a forwarded IP only the user is counted", async () => {
    const id = await user();
    await signIn(id);
    await acting.requireActingUser("en", "/en/intros");
    assert.equal(await counter(`user:${id}`), 1);
    const { rows } = await db.query(
      "SELECT 1 FROM app_rate_limits WHERE key LIKE 'ip:%'",
    );
    assert.equal(rows.length, 0);
  });

  it("over the per-user limit nothing runs: back to the page with ?limited=1, query kept", async () => {
    const id = await user();
    await signIn(id);
    await fillCounter(`user:${id}`, 30);
    assert.equal(
      await redirectOf(() =>
        acting.requireActingUser("en", "/en/intros?blocked=1"),
      ),
      "/en/intros?blocked=1&limited=1",
    );
  });

  it("over the per-IP limit the user is turned away too", async () => {
    const id = await user();
    await signIn(id);
    request.headers.set("x-forwarded-for", "203.0.113.9");
    await fillCounter("ip:203.0.113.9", 120);
    assert.equal(
      await redirectOf(() => acting.requireActingUser("en", "/en/candidate")),
      "/en/candidate?limited=1",
    );
  });

  it("an acting user must be signed in", async () => {
    assert.equal(
      await redirectOf(() => acting.requireActingUser("en", "/en/candidate")),
      "/en/sign-in?next=%2Fen%2Fcandidate",
    );
  });

  it("signing out ends the session and goes to the landing page of the locale", async () => {
    const id = await user();
    await signIn(id);
    assert.equal(await redirectOf(() => actions.signOut("uk")), "/uk");
    const { rows } = await db.query(
      "SELECT 1 FROM sessions WHERE user_id = $1",
      [id],
    );
    assert.equal(rows.length, 0);
    assert.equal(await session.getSession(), null);
  });

  it("signing out with an unknown locale lands on English", async () => {
    await signIn(await user());
    assert.equal(await redirectOf(() => actions.signOut("xx")), "/en");
  });

  it("deleting the account needs a session, a known locale and the ticked box", async () => {
    const form = (confirm?: string) => {
      const data = new FormData();
      if (confirm) data.set("confirm", confirm);
      return data;
    };
    assert.equal(
      await actions.deleteAccountAction("xx", form("on")),
      undefined,
    );
    assert.equal(
      await redirectOf(() => actions.deleteAccountAction("en", form("on"))),
      "/en/sign-in?next=%2Fen%2Fstart",
    );
    const id = await user();
    await signIn(id);
    // Without the box nothing happens.
    assert.equal(
      await redirectOf(() => actions.deleteAccountAction("en", form())),
      "/en/start",
    );
    assert.equal(
      (await db.query("SELECT 1 FROM users WHERE id = $1", [id])).rows.length,
      1,
    );

    assert.equal(
      await redirectOf(() => actions.deleteAccountAction("uk", form("on"))),
      "/uk",
    );
    assert.equal(
      (await db.query("SELECT 1 FROM users WHERE id = $1", [id])).rows.length,
      0,
    );
    assert.equal(await session.getSession(), null);
  });
});
