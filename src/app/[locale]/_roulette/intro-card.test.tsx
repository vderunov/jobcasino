import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { IntroRow } from "@/domain/intros.ts";
import en from "@/i18n/messages/en.json";
import { render } from "../../../../test/dom.ts";

// The card's form actions import Better Auth, which reads its settings on import. The card
// itself never reaches the database: placeholders do.
process.env.DATABASE_URL ??= "postgres://unused@localhost:1/unused";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-00";
const { IntroCard } = await import("./intro-card.tsx");

const t = en.intros;
const modeLabels = new Map([
  ["worldwide_remote", "Remote, anywhere"],
  ["hybrid", "Hybrid"],
]);

/** A request as the candidate sees it; override per case. */
const intro = (over: Partial<IntroRow> = {}): IntroRow => ({
  id: "11111111-1111-4111-8111-111111111111",
  status: "pending",
  initiator_type: "employer",
  as_candidate: true,
  received: true,
  created_at: new Date("2026-12-01T10:00:00Z"),
  expires_at: new Date("2026-12-04T10:00:00Z"),
  company_name: "Reef Analytics",
  company_website: null,
  profession: "Frontend Engineer",
  opportunity_salary_min: "3000",
  opportunity_salary_max: "5000",
  mode_codes: ["worldwide_remote", "hybrid"],
  country: "Ukraine",
  city: "Kyiv",
  experience_years: "5",
  candidate_salary_min: "4000",
  candidate_email: null,
  candidate_linkedin: null,
  candidate_website: null,
  employer_email: null,
  blocked: false,
  ...over,
});

async function card(row: IntroRow) {
  const view = await render(
    <IntroCard intro={row} locale="en" modeLabels={modeLabels} t={t} />,
  );
  const el = view.container;
  const facts = Object.fromEntries(
    [...el.querySelectorAll(`.fact`)].map((f) => [
      f.querySelector("dt")?.textContent,
      f.querySelector("dd")?.textContent,
    ]),
  );
  const buttons = [...el.querySelectorAll("button")].map((b) => ({
    text: b.textContent,
    value: b.getAttribute("value"),
  }));
  const links = [...el.querySelectorAll("dd a")].map((a) => ({
    href: a.getAttribute("href"),
    text: a.textContent,
    rel: a.getAttribute("rel"),
  }));
  return { el, facts, buttons, links, unmount: view.unmount };
}

describe("IntroCard, candidate's view", () => {
  it("names the role and company, the state, and when to answer by", async () => {
    const { el, unmount } = await card(intro());
    assert.equal(
      el.querySelector("h2")?.textContent,
      "Frontend Engineer · Reef Analytics",
    );
    assert.equal(el.querySelector(".status")?.textContent, "Waiting");
    assert.match(
      el.querySelector(".small")?.textContent ?? "",
      /^Incoming · Reply by .*2026/,
    );
    await unmount();
  });

  it("shows the salary range and workplace modes, not the candidate's own data", async () => {
    const { facts, unmount } = await card(intro());
    assert.deepEqual(facts, {
      "Salary range": "$3,000 – $5,000",
      "": "Remote, anywhere · Hybrid",
    });
    await unmount();
  });

  it("words a half-open or missing budget, and shows unknown mode codes as is", async () => {
    for (const [min, max, text] of [
      ["3000", null, "from $3,000"],
      [null, "5000", "up to $5,000"],
      [null, null, "Not disclosed"],
    ] as const) {
      const { facts, unmount } = await card(
        intro({
          opportunity_salary_min: min,
          opportunity_salary_max: max,
          mode_codes: ["on_site"],
        }),
      );
      assert.deepEqual(facts, { "Salary range": text, "": "on_site" });
      await unmount();
    }
  });

  it("lets the receiver accept or decline a waiting request", async () => {
    const { buttons, unmount } = await card(intro());
    assert.deepEqual(buttons.slice(0, 2), [
      { text: "Accept", value: "accept" },
      { text: "Decline", value: "decline" },
    ]);
    await unmount();
  });

  it("gives the sender of a waiting request nothing to answer", async () => {
    const { el, buttons, unmount } = await card(intro({ received: false }));
    assert.match(el.querySelector(".small")?.textContent ?? "", /^Outgoing/);
    assert.deepEqual(
      buttons.map((b) => b.value),
      [null, null], // only Block and Report
    );
    await unmount();
  });

  it("after accepting: the company's contacts and a way to step back", async () => {
    const { el, links, buttons, unmount } = await card(
      intro({
        status: "accepted",
        employer_email: "hr@reef.example",
        company_website: "https://www.reef.example",
      }),
    );
    assert.equal(el.querySelector(".status")?.textContent, "Accepted");
    // No deadline once answered.
    assert.equal(el.querySelector(".small")?.textContent, "Incoming");
    assert.deepEqual(links, [
      {
        href: "mailto:hr@reef.example",
        text: "hr@reef.example",
        rel: "noopener noreferrer nofollow",
      },
      {
        href: "https://www.reef.example",
        text: "reef.example",
        rel: "noopener noreferrer nofollow",
      },
    ]);
    assert.deepEqual(buttons[0], { text: "Not a fit", value: "not_a_fit" });
    // On a phone a long address may wrap after "@", not mid-word.
    assert.equal(
      el.querySelector('a[href^="mailto:"]')?.innerHTML,
      "hr@<wbr>reef.example",
    );
    await unmount();
  });

  it("closed requests have no answer buttons and no contacts", async () => {
    for (const status of ["declined", "expired", "not_a_fit"] as const) {
      const { el, links, buttons, unmount } = await card(intro({ status }));
      assert.equal(
        el.querySelector(".status")?.textContent,
        t.statuses[status],
      );
      assert.deepEqual(links, []);
      assert.ok(buttons.every((b) => b.value === null));
      await unmount();
    }
  });
});

describe("IntroCard, employer's view", () => {
  const employer = (over: Partial<IntroRow> = {}) =>
    intro({ as_candidate: false, initiator_type: "candidate", ...over });

  it("shows an anonymous candidate: where, experience, salary", async () => {
    const { facts, unmount } = await card(employer());
    assert.deepEqual(facts, {
      "Based in": "Ukraine, Kyiv",
      "Years of experience": "5",
      "Min salary": "$4,000",
    });
    await unmount();
  });

  it("uses a dash for what the candidate left out, and no city when none", async () => {
    const { facts, unmount } = await card(
      employer({
        city: null,
        experience_years: null,
        candidate_salary_min: null,
      }),
    );
    assert.deepEqual(facts, {
      "Based in": "Ukraine",
      "Years of experience": "—",
      "Min salary": "—",
    });
    await unmount();
  });

  it("after accepting: the candidate's email, LinkedIn and site", async () => {
    const { links, unmount } = await card(
      employer({
        status: "accepted",
        candidate_email: "dev@example.com",
        candidate_linkedin: "https://www.linkedin.com/in/dev",
        candidate_website: null,
      }),
    );
    assert.deepEqual(
      links.map((l) => [l.href, l.text]),
      [
        ["mailto:dev@example.com", "dev@example.com"],
        ["https://www.linkedin.com/in/dev", "linkedin.com/in/dev"],
      ],
    );
    await unmount();
  });
});

describe("Block or report", () => {
  it("a candidate can block the company or report it with a reason", async () => {
    const { el, unmount } = await card(intro());
    const details = el.querySelector("details");
    assert.equal(
      details?.querySelector("summary")?.textContent,
      "Block or report",
    );
    assert.ok(details?.textContent?.includes(t.blockCompanyHint));
    const buttons = [...(details?.querySelectorAll("button") ?? [])].map(
      (b) => b.textContent,
    );
    assert.deepEqual(buttons, ["Block this company", "Report and block"]);
    const select = details?.querySelector("select");
    assert.equal(select?.getAttribute("name"), "reason");
    assert.ok(select?.hasAttribute("required"));
    assert.deepEqual(
      [...(select?.querySelectorAll("option") ?? [])].map((o) => [
        o.getAttribute("value"),
        o.textContent,
      ]),
      [
        ["", "Pick a reason…"],
        ["spam", "Spam or ads"],
        ["fake", "Fake profile or role"],
        ["abusive", "Rude or abusive"],
        ["other", "Something else"],
      ],
    );
    const details_ = details?.querySelector("textarea");
    assert.equal(details_?.getAttribute("maxlength"), "1000");
    await unmount();
  });

  it("an employer blocks the candidate", async () => {
    const { el, unmount } = await card(intro({ as_candidate: false }));
    const details = el.querySelector("details");
    assert.ok(details?.textContent?.includes(t.blockCandidateHint));
    assert.ok(details?.textContent?.includes("Block this candidate"));
    await unmount();
  });

  it("once blocked, says so instead of offering it again", async () => {
    for (const [asCandidate, note] of [
      [true, "You blocked this company."],
      [false, "You blocked this candidate."],
    ] as const) {
      const { el, unmount } = await card(
        intro({ blocked: true, as_candidate: asCandidate }),
      );
      assert.equal(el.querySelector("details"), null);
      assert.equal(el.querySelector(".blocked")?.textContent, note);
      await unmount();
    }
  });
});
