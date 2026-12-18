import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { interact, render, window } from "../../../test/dom.ts";

// The router hooks need a running Next.js app: stand in for the current URL.
const url = { pathname: "/en/intros", search: "" };
mock.module("next/navigation", {
  namedExports: {
    usePathname: () => url.pathname,
    useSearchParams: () => new URLSearchParams(url.search),
  },
});
const { Icon } = await import("./icon.tsx");
const { GithubMark } = await import("./github-mark.tsx");
const { LimitedNotice } = await import("./limited-notice.tsx");
const { LocaleSwitcher } = await import("./locale-switcher.tsx");
const { IntroBadge } = await import("./intro-badge.tsx");
const { FocusOnMount } = await import("./focus-on-mount.tsx");

describe("FocusOnMount", () => {
  it("puts focus on the named element once it is on screen", async () => {
    const { container, unmount } = await render(
      <>
        <h2 id="intro-1" tabIndex={-1}>
          Frontend · Acme
        </h2>
        <FocusOnMount id="intro-1" />
      </>,
    );
    assert.equal(window.document.activeElement, container.querySelector("h2"));
    // Nothing rendered of its own.
    assert.equal(container.children.length, 1);
    await unmount();
  });

  it("does nothing when the element is gone", async () => {
    const { unmount } = await render(<FocusOnMount id="missing" />);
    assert.equal(window.document.activeElement, window.document.body);
    await unmount();
  });
});

describe("Icon", () => {
  it("is hidden from screen readers unless it carries a label", async () => {
    const { container, unmount } = await render(
      <>
        <Icon name="spin" />
        <Icon name="flag" size={16} label="Reported" />
      </>,
    );
    const [decorative, labelled] = container.querySelectorAll("svg");
    assert.equal(decorative?.getAttribute("aria-hidden"), "true");
    assert.equal(decorative?.getAttribute("width"), "20");
    assert.equal(labelled?.getAttribute("role"), "img");
    assert.equal(labelled?.getAttribute("aria-label"), "Reported");
    assert.equal(labelled?.querySelector("title")?.textContent, "Reported");
    assert.equal(labelled?.getAttribute("width"), "16");
    await unmount();
  });
});

describe("GithubMark", () => {
  it("is decorative, the link around it carries the name", async () => {
    const { container, unmount } = await render(<GithubMark size={30} />);
    const svg = container.querySelector("svg");
    assert.equal(svg?.getAttribute("aria-hidden"), "true");
    assert.equal(svg?.getAttribute("width"), "30");
    await unmount();
  });

  it("defaults to 22px", async () => {
    const { container, unmount } = await render(<GithubMark />);
    assert.equal(container.querySelector("svg")?.getAttribute("width"), "22");
    await unmount();
  });
});

describe("LimitedNotice", () => {
  afterEach(() => {
    url.search = "";
  });

  it("stays silent normally", async () => {
    const { container, unmount } = await render(
      <LimitedNotice text="Slow down" />,
    );
    assert.equal(container.innerHTML, "");
    await unmount();
  });

  it("alerts after an action was rate limited", async () => {
    url.search = "limited=1";
    const { container, unmount } = await render(
      <LimitedNotice text="Slow down" />,
    );
    const alert = container.querySelector('[role="alert"]');
    assert.equal(alert?.textContent, "Slow down");
    await unmount();
  });
});

describe("LocaleSwitcher", () => {
  it("links the same page in each language and marks the current one", async () => {
    url.pathname = "/en/intros";
    const { container, unmount } = await render(
      <LocaleSwitcher current="en" label="Language" />,
    );
    const nav = container.querySelector("nav");
    assert.equal(nav?.getAttribute("aria-label"), "Language");
    const links = [...container.querySelectorAll("a")].map((a) => ({
      href: a.getAttribute("href"),
      text: a.textContent,
      lang: a.getAttribute("lang"),
      current: a.getAttribute("aria-current"),
    }));
    assert.deepEqual(links, [
      { href: "/en/intros", text: "EN", lang: "en", current: "true" },
      { href: "/uk/intros", text: "UA", lang: "uk", current: null },
    ]);
    await unmount();
  });
});

describe("IntroBadge", () => {
  const label = "{count} new requests";
  // Own property over happy-dom's getter; removed again after each test.
  const visibility = (state: "visible" | "hidden") =>
    Object.defineProperty(window.document, "visibilityState", {
      configurable: true,
      get: () => state,
    });
  const returnToTab = () =>
    interact(async () => {
      window.document.dispatchEvent(new window.Event("visibilitychange"));
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  const fetchReturns = (respond: () => Promise<unknown>) =>
    mock.method(globalThis, "fetch", respond);

  afterEach(() => {
    mock.restoreAll();
    delete (window.document as { visibilityState?: string }).visibilityState;
  });

  it("shows nothing without unseen requests", async () => {
    const { container, unmount } = await render(
      <IntroBadge initial={0} label={label} />,
    );
    assert.equal(container.innerHTML, "");
    await unmount();
  });

  it("shows the count, with a sentence for screen readers", async () => {
    const { container, unmount } = await render(
      <IntroBadge initial={3} label={label} />,
    );
    assert.equal(
      container.querySelector('[aria-hidden="true"]')?.textContent,
      "3",
    );
    assert.equal(
      container.querySelector(".visually-hidden")?.textContent,
      "3 new requests",
    );
    await unmount();
  });

  it("caps the visible number at 99+", async () => {
    const { container, unmount } = await render(
      <IntroBadge initial={120} label={label} />,
    );
    assert.equal(
      container.querySelector('[aria-hidden="true"]')?.textContent,
      "99+",
    );
    assert.equal(
      container.querySelector(".visually-hidden")?.textContent,
      "120 new requests",
    );
    await unmount();
  });

  it("re-checks when the user comes back to the tab", async () => {
    visibility("visible");
    const calls = fetchReturns(async () => Response.json({ count: 5 }));
    const { container, unmount } = await render(
      <IntroBadge initial={1} label={label} />,
    );
    await returnToTab();
    assert.equal(calls.mock.callCount(), 1);
    assert.equal(calls.mock.calls[0]?.arguments[0], "/api/intros/unseen");
    assert.equal(
      container.querySelector('[aria-hidden="true"]')?.textContent,
      "5",
    );
    await unmount();
  });

  it("does not ask while the tab is hidden", async () => {
    visibility("hidden");
    const calls = fetchReturns(async () => Response.json({ count: 5 }));
    const { container, unmount } = await render(
      <IntroBadge initial={1} label={label} />,
    );
    await returnToTab();
    assert.equal(calls.mock.callCount(), 0);
    assert.equal(
      container.querySelector('[aria-hidden="true"]')?.textContent,
      "1",
    );
    await unmount();
  });

  it("keeps the last count when the check fails or the network is down", async () => {
    visibility("visible");
    fetchReturns(async () => new Response("no", { status: 401 }));
    const { container, unmount } = await render(
      <IntroBadge initial={2} label={label} />,
    );
    await returnToTab();
    const count = () =>
      container.querySelector('[aria-hidden="true"]')?.textContent;
    assert.equal(count(), "2");

    mock.restoreAll();
    visibility("visible");
    fetchReturns(async () => {
      throw new TypeError("offline");
    });
    await returnToTab();
    assert.equal(count(), "2");
    await unmount();
  });

  it("takes a fresh count from the server over the local one", async () => {
    visibility("visible");
    fetchReturns(async () => Response.json({ count: 0 }));
    const { container, rerender, unmount } = await render(
      <IntroBadge initial={4} label={label} />,
    );
    await returnToTab();
    assert.equal(container.innerHTML, "");
    await rerender(<IntroBadge initial={6} label={label} />);
    assert.equal(
      container.querySelector('[aria-hidden="true"]')?.textContent,
      "6",
    );
    await unmount();
  });

  it("stops listening once unmounted", async () => {
    visibility("visible");
    const calls = fetchReturns(async () => Response.json({ count: 1 }));
    const { unmount } = await render(<IntroBadge initial={1} label={label} />);
    await unmount();
    await returnToTab();
    assert.equal(calls.mock.callCount(), 0);
  });
});
