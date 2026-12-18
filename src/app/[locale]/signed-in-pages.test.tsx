import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { spin } from "@/domain/roulette.ts";
import {
  candidate,
  closeTestDb,
  company,
  db,
  openTestDb,
  opportunity,
  resetData,
  runTx,
  skipWithoutDb,
  user,
} from "@/domain/test-db.ts";
import en from "@/i18n/messages/en.json";
import { window } from "../../../test/dom.ts";
import { mockNextRequest, redirectOf, request } from "../../../test/next.ts";

mockNextRequest();

type Root = {
  querySelector: (s: string) => El | null;
  querySelectorAll: (s: string) => Iterable<El>;
};
type El = Root & {
  textContent: string;
  getAttribute: (name: string) => string | null;
};

/** Renders a server page the way Next.js does on the server, as a DOM to query. */
async function page(element: Promise<ReactNode>): Promise<Root> {
  const { prelude } = await prerender(await element);
  const root = window.document.createElement("div");
  root.innerHTML = await new Response(prelude).text();
  return root as unknown as Root;
}

const texts = (root: Root, s: string) =>
  [...root.querySelectorAll(s)].map((e) => e.textContent);

/** A real Better Auth session: a row plus the signed cookie the browser would send. */
async function signIn(userId: string) {
  const token = randomUUID();
  await db.query(
    "INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 day')",
    [userId, token],
  );
  const signature = createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
    .update(token)
    .digest("base64");
  request.headers = new Headers({
    cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`,
  });
}

const signOut = () => {
  request.headers = new Headers();
};

const ownerOf = async (companyId: string) =>
  (
    await db.query<{ user_id: string }>(
      "SELECT user_id FROM company_members WHERE company_id = $1",
      [companyId],
    )
  ).rows[0]?.user_id ?? "";

const userOf = async (candidateId: string) =>
  (
    await db.query<{ user_id: string }>(
      "SELECT user_id FROM candidate_profiles WHERE id = $1",
      [candidateId],
    )
  ).rows[0]?.user_id ?? "";

/** The role spins and draws the candidate: a request the candidate receives. */
async function employerRequest(opportunityId: string, ownerId: string) {
  const result = await spin(runTx, {
    side: { kind: "opportunity", opportunityId },
    actorUserId: ownerId,
    idempotencyKey: randomUUID(),
  });
  assert.equal(result.kind, "spun");
}

const params = <T,>(value: T) => Promise.resolve(value);

let pages: {
  Start: () => Promise<ReactNode>;
  Intros: (p: {
    searchParams: Promise<Record<string, string>>;
  }) => Promise<ReactNode>;
  Employer: (p: {
    searchParams: Promise<Record<string, string>>;
  }) => Promise<ReactNode>;
  CandidateRoulette: () => Promise<ReactNode>;
  EditCompany: () => Promise<ReactNode>;
  EmployerRoulette: (p: {
    params: Promise<{ id: string }>;
  }) => Promise<ReactNode>;
};

describe("signed-in pages", { skip: skipWithoutDb }, () => {
  before(async () => {
    await openTestDb();
    // Better Auth reads the database settings on import: load the pages once they are set.
    pages = {
      Start: (await import("./start/page.tsx")).default,
      Intros: (await import("./intros/page.tsx")).default as never,
      Employer: (await import("./employer/page.tsx")).default as never,
      CandidateRoulette: (await import("./candidate/roulette/page.tsx"))
        .default,
      EditCompany: (await import("./employer/company/page.tsx")).default,
      EmployerRoulette: (
        await import("./employer/opportunities/[id]/roulette/page.tsx")
      ).default as never,
    };
  });
  after(closeTestDb);
  beforeEach(async () => {
    await resetData();
    signOut();
    request.locale = "en";
    request.pathname = "/en/start";
  });

  describe("access", () => {
    it("sends a visitor without a session to sign in, and back here afterwards", async () => {
      assert.equal(
        await redirectOf(() => pages.Start()),
        "/en/sign-in?next=%2Fen%2Fstart",
      );
      assert.equal(
        await redirectOf(() => pages.Intros({ searchParams: params({}) })),
        "/en/sign-in?next=%2Fen%2Fintros",
      );
    });
  });

  describe("start page and header", () => {
    const nav = (root: Root) =>
      Object.fromEntries(
        [...root.querySelectorAll('nav[aria-label="Main"] a')].map((a) => [
          a.querySelector(".tabLabel")?.textContent,
          a.getAttribute("href"),
        ]),
      );

    it("a new user picks a table: both still to set up", async () => {
      await signIn(await user());
      const root = await page(pages.Start());
      assert.equal(root.querySelector("h1")?.textContent, "Pick a table");
      assert.deepEqual(texts(root, "main li a"), [
        "Find a jobSet up",
        "HireSet up",
      ]);
      assert.deepEqual(
        [...root.querySelectorAll("main li a")].map((a) =>
          a.getAttribute("href"),
        ),
        ["/en/candidate", "/en/employer"],
      );
      // Header: logo home, tabs, language, sign out; nothing is the current tab here.
      assert.equal(
        root.querySelector("header a")?.getAttribute("href"),
        "/en/start",
      );
      assert.deepEqual(nav(root), {
        Spin: "/en/start",
        Intros: "/en/intros",
        Profile: "/en/employer",
      });
      assert.equal(root.querySelector('[aria-current="page"]'), null);
      assert.equal(
        root.querySelector('button[type="submit"]')?.getAttribute("aria-label"),
        "Sign out",
      );
      assert.equal(root.querySelector('[role="alert"]'), null);
      // Deleting the account sits closed at the bottom and needs the box ticked.
      const danger = root.querySelector("main details");
      assert.equal(danger?.getAttribute("open"), null);
      assert.equal(
        danger?.querySelector("summary")?.textContent,
        en.account.delete,
      );
      const box = danger?.querySelector('input[name="confirm"]');
      assert.equal(box?.getAttribute("type"), "checkbox");
      assert.equal(box?.getAttribute("required"), "");
      assert.equal(
        danger?.querySelector("label")?.textContent,
        en.account.confirm,
      );
      const button = danger?.querySelector("button[type=submit]");
      assert.equal(button?.textContent, en.account.button);
      assert.equal(
        danger?.querySelector(`#${button?.getAttribute("aria-describedby")}`)
          ?.textContent,
        en.account.deleteHint,
      );
    });

    it("a candidate spins the job roulette and edits the ticket", async () => {
      const userId = await user();
      await candidate({ userId });
      await signIn(userId);
      const root = await page(pages.Start());
      assert.deepEqual(texts(root, "main li a"), [
        "Find a jobReady",
        "HireSet up",
      ]);
      assert.deepEqual(nav(root), {
        Spin: "/en/candidate/roulette",
        Intros: "/en/intros",
        Profile: "/en/candidate",
      });
    });

    it("an employer spins from the roles list", async () => {
      const ownerId = await user();
      await company({ ownerId });
      await signIn(ownerId);
      const root = await page(pages.Start());
      assert.deepEqual(texts(root, "main li a"), [
        "Find a jobSet up",
        "HireReady",
      ]);
      assert.deepEqual(nav(root), {
        Spin: "/en/employer",
        Intros: "/en/intros",
        Profile: "/en/employer",
      });
    });

    it("someone on both sides chooses the table each time", async () => {
      const userId = await user();
      await candidate({ userId });
      await company({ ownerId: userId });
      await signIn(userId);
      const root = await page(pages.Start());
      assert.deepEqual(nav(root), {
        Spin: "/en/start",
        Intros: "/en/intros",
        Profile: "/en/candidate",
      });
    });

    it("tells after a rate-limited action", async () => {
      await signIn(await user());
      request.search = new URLSearchParams("limited=1");
      try {
        const root = await page(pages.Start());
        assert.match(
          root.querySelector('[role="alert"]')?.textContent ?? "",
          /Too many actions/,
        );
      } finally {
        request.search = new URLSearchParams();
      }
    });
  });

  describe("intros page", () => {
    it("is empty before any spin, and marks the Intros tab current", async () => {
      await signIn(await user());
      const root = await page(pages.Intros({ searchParams: params({}) }));
      assert.equal(root.querySelector("h1")?.textContent, "Intros");
      assert.ok(texts(root, "p").includes("No intros yet. Go spin."));
      assert.equal(
        root.querySelector('[aria-current="page"] .tabLabel')?.textContent,
        "Intros",
      );
    });

    it("shows a request the candidate received; opening the page marks it seen", async () => {
      const candidateId = await candidate();
      const companyId = await company();
      const opportunityId = await opportunity({ companyId });
      await employerRequest(opportunityId, await ownerOf(companyId));
      const userId = await userOf(candidateId);
      await signIn(userId);

      // Elsewhere, the header counts the unseen request.
      const start = await page(pages.Start());
      assert.equal(
        start.querySelector(".badge .visually-hidden")?.textContent,
        "New intro requests: 1",
      );

      const root = await page(pages.Intros({ searchParams: params({}) }));
      assert.deepEqual(texts(root, "article h2"), ["x · Acme"]);
      // The title can take focus: after an answer the page moves focus back to this card.
      const title = root.querySelector("article h2");
      assert.match(title?.getAttribute("id") ?? "", /^intro-[0-9a-f-]{36}$/);
      assert.equal(title?.getAttribute("tabindex"), "-1");
      // The answer's redirect names the card; the page renders without complaint either way.
      const answered = await page(
        pages.Intros({
          searchParams: params({
            answered: title?.getAttribute("id")?.slice(6) ?? "",
            did: "accept",
          }),
        }),
      );
      assert.deepEqual(texts(answered, "article h2"), ["x · Acme"]);
      assert.deepEqual(texts(root, "article button[value]"), [
        "Accept",
        "Decline",
      ]);
      // Seen now: no badge on this page, nor on the next one.
      assert.equal(root.querySelector(".badge"), null);
      assert.equal((await page(pages.Start())).querySelector(".badge"), null);
    });

    it("confirms a block or a report, and explains a closed request", async () => {
      await signIn(await user());
      for (const [query, text] of [
        [
          { blocked: "1" },
          "Blocked. You two won't meet in the roulette again.",
        ],
        [{ reported: "1" }, "Thanks, report sent. They're blocked for you."],
      ] as [Record<string, string>, string][]) {
        const root = await page(pages.Intros({ searchParams: params(query) }));
        assert.equal(root.querySelector("main output")?.textContent, text);
      }
      const root = await page(
        pages.Intros({ searchParams: params({ error: "1" }) }),
      );
      assert.equal(
        root.querySelector('main [role="alert"]')?.textContent,
        "This request is already closed.",
      );
      assert.equal(root.querySelector("main output"), null);
    });
  });

  describe("employer page", () => {
    const search = (q: Record<string, string> = {}) => ({
      searchParams: params(q),
    });

    it("asks a new employer to create the company first", async () => {
      await signIn(await user());
      const root = await page(pages.Employer(search()));
      assert.equal(root.querySelector("h1")?.textContent, "Your company");
      assert.equal(
        root.querySelector('[aria-current="page"] .tabLabel')?.textContent,
        "Profile",
      );
    });

    it("shows the company, says it's unverified, and has no roles yet", async () => {
      const ownerId = await user();
      const companyId = await company({ ownerId });
      await db.query("UPDATE companies SET website_url = $2 WHERE id = $1", [
        companyId,
        "https://www.acme.example/",
      ]);
      await signIn(ownerId);
      const root = await page(pages.Employer(search()));
      assert.equal(root.querySelector("h1")?.textContent, "Acme");
      const site = root.querySelector('a[target="_blank"]');
      assert.equal(site?.textContent, "www.acme.example");
      assert.equal(site?.getAttribute("rel"), "noopener noreferrer nofollow");
      assert.equal(
        root.querySelector("h1 + span")?.textContent,
        "www.acme.example · Not verified · Edit company",
      );
      assert.ok(root.querySelector('h1 + span a[href="/en/employer/company"]'));
      assert.equal(root.querySelector("main output"), null);
      assert.ok(
        texts(root, "p").includes(
          "No roles yet. Each role is one ticket in the roulette.",
        ),
      );
      assert.equal(
        root.querySelector('a[href="/en/employer/opportunities/new"]')
          ?.textContent,
        "New role",
      );
    });

    it("company page: needs a session and a company, then shows what is stored", async () => {
      request.pathname = "/en/employer/company";
      assert.equal(
        await redirectOf(() => pages.EditCompany()),
        "/en/sign-in?next=%2Fen%2Femployer%2Fcompany",
      );
      const ownerId = await user();
      await signIn(ownerId);
      assert.equal(await redirectOf(() => pages.EditCompany()), "/en/employer");

      const companyId = await company({ ownerId });
      const field = (root: Root, name: string) =>
        root.querySelector(`input[name="${name}"]`)?.getAttribute("value");
      let root = await page(pages.EditCompany());
      assert.equal(field(root, "name"), "Acme");
      assert.equal(field(root, "website"), "");
      assert.equal(
        root.querySelector("main button[type=submit]")?.textContent,
        "Save",
      );
      assert.equal(
        root.querySelector('main a[href="/en/employer"]')?.textContent,
        "Back",
      );
      // Unverified: nothing to lose by editing, no warning.
      assert.ok(!texts(root, "p").includes(en.employer.reverify));

      await db.query(
        "UPDATE companies SET website_url = 'https://acme.example', verification_status = 'verified' WHERE id = $1",
        [companyId],
      );
      root = await page(pages.EditCompany());
      assert.equal(field(root, "website"), "acme.example");
      assert.ok(texts(root, "p").includes(en.employer.reverify));
    });

    it("a verified company without a site, just saved", async () => {
      const ownerId = await user();
      const companyId = await company({ ownerId });
      await db.query(
        "UPDATE companies SET verification_status = 'verified' WHERE id = $1",
        [companyId],
      );
      await signIn(ownerId);
      const root = await page(pages.Employer(search({ saved: "1" })));
      assert.equal(root.querySelector('a[target="_blank"]'), null);
      assert.equal(
        root.querySelector("h1 + span")?.textContent,
        "Edit company",
      );
      assert.equal(root.querySelector("main output")?.textContent, "Saved");
    });

    it("lists the roles with budget, formats and expiry; only active ones can spin", async () => {
      const ownerId = await user();
      const companyId = await company({ ownerId });
      const expires = "2027-01-15T12:00:00Z";
      const ids = {
        both: await opportunity({
          companyId,
          salaryMin: 3000,
          salaryMax: 5000,
          expiresAt: expires,
        }),
        min: await opportunity({
          companyId,
          salaryMin: 3000,
          status: "paused",
        }),
        max: await opportunity({
          companyId,
          salaryMax: 5000,
          status: "closed",
        }),
        none: await opportunity({ companyId, status: "draft" }),
      };
      await signIn(ownerId);
      const root = await page(pages.Employer(search()));
      const rows = Object.fromEntries(
        [...root.querySelectorAll("main li")].map((li) => [
          li.querySelector("a")?.getAttribute("href")?.split("/").pop(),
          li,
        ]),
      );
      const row = (id: string) => rows[id] as El;
      const line = (id: string) => row(id).querySelector(".small")?.textContent;
      const status = (id: string) =>
        row(id).querySelector(".status")?.textContent;

      assert.equal(row(ids.both).querySelector(".itemTitle")?.textContent, "x");
      assert.equal(status(ids.both), "Active");
      assert.equal(
        line(ids.both),
        "x  ·  $3,000 – $5,000  ·  Expires Jan 15, 2027",
      );
      assert.equal(status(ids.min), "Paused");
      assert.equal(line(ids.min), "x  ·  from $3,000");
      assert.equal(status(ids.max), "Closed");
      assert.equal(line(ids.max), "x  ·  up to $5,000");
      assert.equal(status(ids.none), "Draft");
      assert.equal(line(ids.none), "x");

      // Spin only from the active role, its link named after the role for screen readers.
      const spins = [...root.querySelectorAll("main li .spin")];
      assert.equal(spins.length, 1);
      assert.equal(
        spins[0]?.getAttribute("href"),
        `/en/employer/opportunities/${ids.both}/roulette`,
      );
      assert.equal(
        spins[0]?.querySelector(".visually-hidden")?.textContent,
        ": x, x, Expires Jan 15, 2027",
      );
    });
  });

  describe("roulette pages", () => {
    it("a user without a ticket is sent to make one", async () => {
      await signIn(await user());
      assert.equal(
        await redirectOf(() => pages.CandidateRoulette()),
        "/en/candidate",
      );
    });

    it("a candidate sees the pool of roles", async () => {
      const userId = await user();
      await candidate({ userId });
      await opportunity();
      await opportunity();
      await signIn(userId);
      const root = await page(pages.CandidateRoulette());
      assert.equal(root.querySelector(".kicker")?.textContent, "Job roulette");
      assert.equal(
        root.querySelector("h1")?.textContent,
        "2 in the pool50% chance each",
      );
      assert.equal(
        root.querySelector('[aria-current="page"] .tabLabel')?.textContent,
        "Spin",
      );
    });

    it("an employer spins only their own role; anything else is not found", async () => {
      const ownerId = await user();
      const own = await opportunity({ companyId: await company({ ownerId }) });
      const someoneElses = await opportunity();
      await candidate();
      await signIn(ownerId);
      for (const id of ["not-a-uuid", someoneElses])
        assert.equal(
          await redirectOf(() =>
            pages.EmployerRoulette({ params: params({ id }) }),
          ),
          "404",
        );
      const root = await page(
        pages.EmployerRoulette({ params: params({ id: own }) }),
      );
      assert.equal(
        root.querySelector(".kicker")?.textContent,
        "Candidate roulette",
      );
      assert.equal(
        root.querySelector("h1")?.textContent,
        "1 in the poola sure thing",
      );
    });

    it("while a request waits, the screen shows it", async () => {
      await candidate();
      const ownerId = await user();
      const opportunityId = await opportunity({
        companyId: await company({ ownerId }),
      });
      await employerRequest(opportunityId, ownerId);
      await signIn(ownerId);
      const root = await page(
        pages.EmployerRoulette({ params: params({ id: opportunityId }) }),
      );
      assert.match(
        root.querySelector("output")?.textContent ?? "",
        /^x · Acme\. Waiting/,
      );
      assert.equal(root.querySelector("article h2")?.textContent, "x · Acme");
    });
  });
});
