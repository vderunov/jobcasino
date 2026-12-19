import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it, mock } from "node:test";
import type { IntroRow } from "@/domain/intros.ts";
import en from "@/i18n/messages/en.json";
import { render } from "../../../../test/dom.ts";

// The panel's forms import Better Auth, which reads its settings on import; nothing here
// reaches the database. The spin stage refreshes through the router.
process.env.DATABASE_URL ??= "postgres://unused@localhost:1/unused";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-00";
// redirect() stays real (the forms' actions import it); only the router hook is a stand-in.
const navigation = createRequire(import.meta.url)("next/navigation");
mock.module("next/navigation", {
  namedExports: { ...navigation, useRouter: () => ({ refresh: () => {} }) },
});
const { RoulettePanel } = await import("./roulette-panel.tsx");
const { SpinCta } = await import("./spin-cta.tsx");

const waitingIntro: IntroRow = {
  id: "33333333-3333-4333-8333-333333333333",
  status: "pending",
  initiator_type: "candidate",
  as_candidate: true,
  received: false,
  created_at: new Date("2026-12-01T10:00:00Z"),
  expires_at: new Date("2026-12-04T10:00:00Z"),
  company_name: "Reef Analytics",
  company_website: null,
  profession: "Frontend Engineer",
  opportunity_salary_min: null,
  opportunity_salary_max: null,
  mode_codes: [],
  country: "Ukraine",
  city: null,
  experience_years: null,
  candidate_salary_min: null,
  candidate_email: null,
  candidate_linkedin: null,
  candidate_website: null,
  employer_email: null,
  blocked: false,
};

function panel(
  preview: Partial<{
    eligibleCount: number;
    waitingIntroId: string | null;
    outOfSpins: boolean;
  }>,
  intro?: IntroRow,
) {
  return render(
    <RoulettePanel
      locale="en"
      title="Job roulette"
      target={{}}
      preview={{
        eligibleCount: 4,
        waitingIntroId: null,
        outOfSpins: false,
        ...preview,
      }}
      waitingIntro={intro}
      modeLabels={new Map()}
      t={en}
    />,
  );
}

const text = (el: { querySelector: (s: string) => unknown }, s: string) =>
  (el.querySelector(s) as { textContent: string } | null)?.textContent;

describe("RoulettePanel", () => {
  it("shows the pool size and the equal chance of each entry", async () => {
    const { container, unmount } = await panel({ eligibleCount: 4 });
    assert.equal(text(container, ".kicker"), "Job roulette");
    assert.equal(text(container, "h1"), "4 in the pool25% chance each");
    assert.equal(text(container, ".chance"), "25% chance each");
    assert.equal(text(container, "output"), "");
    assert.equal(container.querySelector(".note"), null);
    const spin = container.querySelector(".spin") as unknown as {
      disabled: boolean;
    };
    assert.equal(spin.disabled, false);
    await unmount();
  });

  it("with one entry left, says it's a sure thing instead of 100% each", async () => {
    const { container, unmount } = await panel({ eligibleCount: 1 });
    assert.equal(text(container, ".chance"), en.roulette.sureThing);
    await unmount();
  });

  it("an empty pool: no odds, a note, and the same note for screen readers", async () => {
    const { container, unmount } = await panel({ eligibleCount: 0 });
    assert.equal(text(container, "h1"), "0 in the pool");
    assert.equal(text(container, ".note"), en.roulette.empty);
    assert.equal(text(container, "output"), en.roulette.empty);
    await unmount();
  });

  it("while a request waits: can't spin, says why, and shows the request", async () => {
    const { container, unmount } = await panel(
      { waitingIntroId: waitingIntro.id },
      waitingIntro,
    );
    assert.equal(text(container, ".note"), en.roulette.waiting);
    assert.equal(
      text(container, "output"),
      `Frontend Engineer · Reef Analytics. ${en.roulette.waiting}`,
    );
    assert.equal(
      text(container, "article h2"),
      "Frontend Engineer · Reef Analytics",
    );
    const spin = container.querySelector(".spin") as unknown as {
      disabled: boolean;
    };
    assert.equal(spin.disabled, true);
    await unmount();
  });

  it("waiting on a request the viewer can't load still explains the pause", async () => {
    const { container, unmount } = await panel({
      waitingIntroId: waitingIntro.id,
    });
    assert.equal(text(container, "output"), en.roulette.waiting);
    assert.equal(container.querySelector("article"), null);
    await unmount();
  });

  it("out of spins for today: can't spin, says when it resets", async () => {
    const { container, unmount } = await panel({ outOfSpins: true });
    assert.equal(text(container, ".note"), en.roulette.outOfSpins);
    assert.equal(text(container, "output"), en.roulette.outOfSpins);
    const spin = container.querySelector(".spin") as unknown as {
      disabled: boolean;
    };
    assert.equal(spin.disabled, true);
    await unmount();
  });

  it("offers a new search", async () => {
    const { container, unmount } = await panel({});
    const button =
      container.querySelector<HTMLButtonElement>(".newSearch button");
    assert.equal(button?.textContent, en.roulette.newSearch);
    assert.equal(button?.disabled, false);
    assert.equal(text(container, ".newSearch span"), en.roulette.newSearchHint);
    await unmount();
  });

  it("turns new search off while a request waits", async () => {
    const { container, unmount } = await panel(
      { waitingIntroId: waitingIntro.id },
      waitingIntro,
    );
    const button =
      container.querySelector<HTMLButtonElement>(".newSearch button");
    assert.equal(button?.disabled, true);
    await unmount();
  });
});

describe("SpinCta", () => {
  it("is a link to the table with three $0 chips", async () => {
    const { container, unmount } = await render(
      <SpinCta href="/en/candidate/roulette" label="Spin" />,
    );
    const link = container.querySelector("a");
    assert.equal(link?.getAttribute("href"), "/en/candidate/roulette");
    assert.equal(link?.textContent, "Spin");
    const chips = container.querySelectorAll(".chip");
    assert.equal(chips.length, 3);
    assert.equal(chips[0]?.getAttribute("aria-hidden"), "true");
    assert.equal(chips[0]?.textContent, "$0");
    await unmount();
  });

  it("compact: one chip, and the role named for screen readers", async () => {
    const { container, unmount } = await render(
      <SpinCta href="/r" label="Spin" context="Designer, Hybrid" compact />,
    );
    assert.ok(container.querySelector(".cta")?.className.includes("compact"));
    assert.equal(container.querySelectorAll(".chip").length, 1);
    assert.equal(
      container.querySelector("a")?.textContent,
      "Spin: Designer, Hybrid",
    );
    assert.equal(text(container, "a .visually-hidden"), ": Designer, Hybrid");
    await unmount();
  });
});
