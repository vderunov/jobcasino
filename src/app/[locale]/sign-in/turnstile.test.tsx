import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { StrictMode } from "react";
import { interact, render, window } from "../../../../test/dom.ts";
import { Turnstile } from "./turnstile.tsx";

// happy-dom never fetches Cloudflare's script: it reports the load as failed, or as done
// when `scriptLoads` is on. A fake `window.turnstile` plays Cloudflare's widget API.
const settings = window.happyDOM.settings as {
  handleDisabledFileLoadingAsSuccess: boolean;
};
const scriptLoads = (ok: boolean) => {
  settings.handleDisabledFileLoadingAsSuccess = ok;
};

type Options = Record<string, unknown> & {
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};
// One fake for the whole file: once loaded, the page keeps using the same API object.
const api = {
  rendered: [] as { element: HTMLElement; options: Options }[],
  resets: [] as string[],
  removed: [] as string[],
  render: (element: HTMLElement, options: Options) => {
    api.rendered.push({ element, options });
    return `widget-${api.rendered.length}`;
  },
  reset: (id: string) => api.resets.push(id),
  remove: (id: string) => api.removed.push(id),
};
function fakeCloudflare() {
  api.rendered.length = 0;
  api.resets.length = 0;
  api.removed.length = 0;
  (window as unknown as { turnstile?: unknown }).turnstile = api;
  return api;
}

const tick = () => interact(() => new Promise((r) => setTimeout(r, 0)));
const scripts = () =>
  [...window.document.head.querySelectorAll("script")].map((s) => s.src);

afterEach(() => {
  delete (window as unknown as { turnstile?: unknown }).turnstile;
  scriptLoads(false);
});

describe("Turnstile", () => {
  // Order matters: the script is loaded once per page and cached after the first success.
  it("reports no token when Cloudflare's script fails, and tries again next time", async () => {
    const tokens: (string | null)[] = [];
    // Declared before the asserts below, which narrow `tokens` to what they checked.
    const record = (token: string | null) => {
      tokens.push(token);
    };
    scriptLoads(false);
    const first = await render(
      <Turnstile
        siteKey="k"
        action="sign-in"
        language="en"
        resetKey={0}
        onToken={record}
      />,
    );
    await tick();
    assert.deepEqual(tokens, [null]);
    assert.ok(
      scripts()[0]?.startsWith(
        "https://challenges.cloudflare.com/turnstile/v0/api.js",
      ),
    );
    // A submit asks for a fresh token, but there is no widget to reset: nothing happens.
    await first.rerender(
      <Turnstile
        siteKey="k"
        action="sign-in"
        language="en"
        resetKey={1}
        onToken={record}
      />,
    );
    assert.deepEqual(tokens, [null]);
    await first.unmount();

    // Script loads but defines no API: still no token, and the failure isn't cached.
    scriptLoads(true);
    const second = await render(
      <Turnstile
        siteKey="k"
        action="sign-in"
        language="en"
        resetKey={0}
        onToken={record}
      />,
    );
    await tick();
    assert.deepEqual(tokens, [null, null]);
    await second.unmount();
  });

  it("renders the widget with our settings and passes its tokens on", async () => {
    const api = fakeCloudflare();
    scriptLoads(true);
    const tokens: (string | null)[] = [];
    const { container, rerender, unmount } = await render(
      <Turnstile
        siteKey="site-key"
        action="sign-in"
        language="uk"
        resetKey={0}
        onToken={(t) => tokens.push(t)}
      />,
    );
    await tick();
    assert.equal(api.rendered.length, 1);
    const { element, options } = api.rendered[0] ?? {};
    assert.equal(element?.parentElement, container);
    assert.equal(options?.sitekey, "site-key");
    assert.equal(options?.action, "sign-in");
    assert.equal(options?.language, "uk");
    assert.equal(options?.theme, "light");

    await interact(() => options?.callback("token-1"));
    await interact(() => options?.["expired-callback"]());
    await interact(() => options?.["error-callback"]());
    assert.deepEqual(tokens, ["token-1", null, null]);

    // A token is single-use: each new resetKey asks the widget for a fresh one.
    assert.deepEqual(api.resets, []);
    await rerender(
      <Turnstile
        siteKey="site-key"
        action="sign-in"
        language="uk"
        resetKey={1}
        onToken={(t) => tokens.push(t)}
      />,
    );
    assert.deepEqual(api.resets, ["widget-1"]);

    // The latest onToken is used, without re-rendering the widget.
    const later: (string | null)[] = [];
    await rerender(
      <Turnstile
        siteKey="site-key"
        action="sign-in"
        language="uk"
        resetKey={1}
        onToken={(t) => later.push(t)}
      />,
    );
    await interact(() => options?.callback("token-2"));
    assert.deepEqual(later, ["token-2"]);
    assert.equal(api.rendered.length, 1);

    await unmount();
    assert.deepEqual(api.removed, ["widget-1"]);

    // Coming back to the page reuses the loaded script.
    const loaded = scripts().length;
    const again = await render(
      <Turnstile
        siteKey="site-key"
        action="sign-in"
        language="uk"
        resetKey={0}
        onToken={() => {}}
      />,
    );
    await tick();
    assert.equal(api.rendered.length, 2);
    assert.equal(scripts().length, loaded);
    await again.unmount();
  });

  it("renders one widget when React mounts, unmounts and remounts (Strict Mode)", async () => {
    const api = fakeCloudflare();
    const { unmount } = await render(
      <StrictMode>
        <Turnstile
          siteKey="k"
          action="sign-in"
          language="en"
          resetKey={0}
          onToken={() => {}}
        />
      </StrictMode>,
    );
    await tick();
    // The first mount was cancelled before the script answered: only the second renders.
    assert.equal(api.rendered.length, 1);
    assert.deepEqual(api.removed, []);
    await unmount();
    assert.deepEqual(api.removed, ["widget-1"]);
  });
});
