import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import { spin } from "@/domain/roulette.ts";
import {
  candidate,
  closeTestDb,
  db,
  openTestDb,
  opportunity,
  resetData,
  runTx,
  skipWithoutDb,
} from "@/domain/test-db.ts";
import { window } from "../../../test/dom.ts";
import { mockNextRequest, request } from "../../../test/next.ts";

mockNextRequest();
const { default: LandingPage } = await import("./page.tsx");
const { default: SpinLogPage } = await import("./spins/page.tsx");

/** Renders a server page the way Next.js does on the server, as a DOM to query. */
async function page(element: Promise<ReactNode>) {
  const { prelude } = await prerender(await element);
  const root = window.document.createElement("div");
  root.innerHTML = await new Response(prelude).text();
  return root;
}

const texts = (
  root: { querySelectorAll: (s: string) => Iterable<unknown> },
  s: string,
) =>
  [...root.querySelectorAll(s)].map(
    (e) => (e as { textContent: string }).textContent,
  );

describe("landing page", () => {
  afterEach(() => {
    request.locale = "en";
    request.pathname = "/en";
    delete process.env.NEXT_PUBLIC_REPO_URL;
  });

  it("pitches the idea and sends job seekers and employers to their side", async () => {
    const root = await page(LandingPage());
    assert.equal(
      root.querySelector("h1")?.textContent,
      "The job market is a casino. Let's make the odds fair.",
    );
    const links = Object.fromEntries(
      [...root.querySelectorAll("a")].map((a) => [
        a.textContent || a.getAttribute("aria-label"),
        a.getAttribute("href"),
      ]),
    );
    assert.equal(links["Find a job"], "/en/candidate");
    assert.equal(links.Hire, "/en/employer");
    assert.equal(links["Sign in"], "/en/sign-in");
    assert.equal(links["Spin log"], "/en/spins");
    assert.equal(links["Source code"], "https://github.com");
    assert.ok(root.querySelector("video"), "background video");
    // The poster is a decorative, optimized image fetched early (the first thing on screen),
    // imported so its URL is a build asset rather than a public/ path.
    const poster = root.querySelector("img");
    assert.equal(poster?.getAttribute("alt"), "");
    assert.match(
      poster?.getAttribute("srcset") ?? "",
      /url=%2F_next%2Fstatic%2Fmedia%2Fpalm-poster\.jpg&w=640/,
    );
    assert.equal(poster?.getAttribute("fetchpriority"), "high");
  });

  it("speaks Ukrainian under /uk and links the repository when configured", async () => {
    request.locale = "uk";
    request.pathname = "/uk";
    process.env.NEXT_PUBLIC_REPO_URL = "https://github.com/example/jobcasino";
    const root = await page(LandingPage());
    assert.match(root.querySelector("h1")?.textContent ?? "", /Ринок праці/);
    assert.equal(
      root
        .querySelector('a[href^="https://github.com/example"]')
        ?.getAttribute("href"),
      "https://github.com/example/jobcasino",
    );
    assert.equal(
      root.querySelector('a[aria-current="true"]')?.textContent,
      "UA",
    );
  });
});

describe("spin log page", { skip: skipWithoutDb }, () => {
  before(openTestDb);
  after(closeTestDb);
  beforeEach(resetData);
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_REPO_URL;
  });

  it("says when nobody has spun yet", async () => {
    const root = await page(SpinLogPage());
    assert.equal(root.querySelector("h1")?.textContent, "Spin log");
    assert.equal(root.querySelector("table"), null);
    assert.ok(texts(root, "p").includes("No spins yet."));
    assert.equal(root.querySelector(".mean"), null);
    assert.equal(
      root.querySelector('a[href$="#fairness"]')?.getAttribute("href"),
      "https://github.com#fairness",
    );
  });

  it("lists every spin with its pool, pick and pool hash, and the mean landing spot", async () => {
    process.env.NEXT_PUBLIC_REPO_URL = "https://github.com/example/jobcasino";
    await opportunity();
    await opportunity();
    const candidateId = await candidate();
    const owner = await db.query<{ user_id: string }>(
      "SELECT user_id FROM candidate_profiles WHERE id = $1",
      [candidateId],
    );
    const userId = owner.rows[0]?.user_id ?? "";
    const result = await spin(runTx, {
      side: { kind: "candidate", candidateId },
      actorUserId: userId,
      idempotencyKey: randomUUID(),
    });
    assert.equal(result.kind, "spun");
    if (result.kind !== "spun") return;

    const root = await page(SpinLogPage());
    // On phones the table scrolls sideways: the scroll box takes focus and has a name.
    const scroller = root.querySelector("table")?.parentElement;
    assert.equal(scroller?.getAttribute("tabindex"), "0");
    assert.equal(scroller?.getAttribute("aria-label"), "Spin log");
    assert.deepEqual(texts(root, "thead th"), [
      "Time (UTC)",
      "Who spun",
      "Profession",
      "Pool N",
      "Picked #",
      "Pool hash",
    ]);
    const rows = [...root.querySelectorAll("tbody tr")];
    assert.equal(rows.length, 1);
    const cells = texts(rows[0] as never, "td");
    assert.equal(cells[1], "Candidate");
    assert.equal(cells[2], "x"); // the test profession's label
    assert.equal(cells[3], "2");
    assert.equal(cells[4], String(result.selectedIndex));
    const hash = rows[0]?.querySelector("code");
    assert.match(hash?.textContent ?? "", /^[0-9a-f]{8}…[0-9a-f]{4}$/);
    assert.match(hash?.getAttribute("title") ?? "", /^[0-9a-f]{64}$/);
    // One spin of a pool of 2: (index + 0.5) / 2 is 0.25 or 0.75.
    assert.match(
      root.querySelector(".mean")?.textContent ?? "",
      result.selectedIndex === 0 ? /0\.25/ : /0\.75/,
    );
    assert.equal(
      root.querySelector('a[href$="#fairness"]')?.getAttribute("href"),
      "https://github.com/example/jobcasino#fairness",
    );
  });
});
