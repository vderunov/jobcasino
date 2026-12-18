import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import en from "@/i18n/messages/en.json";
import uk from "@/i18n/messages/uk.json";
import { interact, render, window } from "../../../../test/dom.ts";
import { SignInForm } from "./sign-in-form.tsx";

// The form posts straight to Better Auth with fetch; the test answers in its place.
type Sent = {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
};
const sent: Sent[] = [];
let reply: () => Promise<Response> = async () =>
  new Response("{}", { status: 200 });
beforeEach(() => {
  sent.length = 0;
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    sent.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(String(init.body)),
    });
    return reply();
  });
});
afterEach(() => mock.restoreAll());

const q = <T extends Element = HTMLElement>(root: Element, s: string) =>
  root.querySelector(s) as T | null;
async function typeAndSend(root: Element, email: string) {
  await interact(() => {
    const input = q<HTMLInputElement>(root, "input[name=email]");
    if (input) input.value = email;
  });
  await interact(() =>
    q<HTMLButtonElement>(root, "button[type=submit]")?.click(),
  );
}
const alert = (root: Element) => q(root, "[role=alert]")?.textContent ?? null;

describe("sign-in form", () => {
  it("asks for an email; without a bot check the button is ready", async () => {
    const { container, unmount } = await render(
      <SignInForm
        locale="en"
        returnTo="/en/start"
        linkFailed={false}
        turnstileSiteKey={undefined}
        t={en.auth}
      />,
    );
    assert.equal(q(container, "h1")?.textContent, "Sign in");
    const input = q<HTMLInputElement>(container, "input[name=email]");
    assert.equal(input?.type, "email");
    assert.equal(input?.required, true);
    assert.equal(
      input?.closest("label")?.textContent?.startsWith("Email"),
      true,
    );
    assert.equal(
      q<HTMLButtonElement>(container, "button[type=submit]")?.disabled,
      false,
    );
    assert.equal(alert(container), null);
    assert.equal(input?.hasAttribute("aria-describedby"), false);
    // Opening the page doesn't steal focus.
    assert.notEqual(window.document.activeElement, q(container, "h1"));
    // An empty email never leaves the page.
    await interact(() =>
      q<HTMLButtonElement>(container, "button[type=submit]")?.click(),
    );
    assert.equal(sent.length, 0);
    await unmount();
  });

  it("tells the visitor when the link they followed no longer works", async () => {
    const { container, unmount } = await render(
      <SignInForm
        locale="en"
        returnTo="/en/start"
        linkFailed
        turnstileSiteKey={undefined}
        t={en.auth}
      />,
    );
    assert.equal(alert(container), en.auth.linkFailed);
    // The note is tied to the field, but opening the page doesn't move focus.
    const input = q<HTMLInputElement>(container, "input[name=email]");
    assert.equal(input?.getAttribute("aria-describedby"), "sign-in-error");
    assert.notEqual(window.document.activeElement, input);
    await unmount();
  });

  it("sends the link request and switches to 'check your inbox', focusing its heading", async () => {
    const { container, unmount } = await render(
      <SignInForm
        locale="uk"
        returnTo="/uk/intros?x=1"
        linkFailed={false}
        turnstileSiteKey={undefined}
        t={uk.auth}
      />,
    );
    await typeAndSend(container, "  jane@example.com ");
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.url, "/api/auth/sign-in/magic-link");
    assert.equal(sent[0]?.headers["x-captcha-response"], undefined);
    assert.deepEqual(sent[0]?.body, {
      email: "jane@example.com",
      callbackURL: "/uk/intros?x=1",
      errorCallbackURL: "/uk/sign-in?error=link&next=%2Fuk%2Fintros%3Fx%3D1",
      metadata: { locale: "uk" },
    });

    const heading = q(container, "h1");
    assert.equal(heading?.textContent, uk.auth.sentTitle);
    assert.equal(window.document.activeElement, heading);
    assert.ok(
      container.textContent?.includes(
        uk.auth.sentHint.replace("{email}", "jane@example.com"),
      ),
    );
    assert.equal(q(container, "form"), null);

    // "Use another email" brings the form back, focus on its heading.
    const another = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === uk.auth.another,
    );
    await interact(() => another?.click());
    assert.ok(q(container, "form"));
    assert.equal(q(container, "h1")?.textContent, uk.auth.title);
    assert.equal(window.document.activeElement, q(container, "h1"));
    assert.equal(alert(container), null);
    await unmount();
  });

  for (const [what, answer, message] of [
    [
      "too many tries",
      async () => new Response("{}", { status: 429 }),
      en.auth.tooMany,
    ],
    [
      "a failed bot check",
      async () => new Response("{}", { status: 403 }),
      en.auth.botCheck,
    ],
    [
      "a server error",
      async () => new Response("{}", { status: 500 }),
      en.auth.error,
    ],
    [
      "no network",
      async () => Promise.reject(new TypeError("offline")),
      en.auth.error,
    ],
  ] as const)
    it(`explains ${what} and keeps the form`, async () => {
      reply = answer;
      const { container, unmount } = await render(
        <SignInForm
          locale="en"
          returnTo="/en/start"
          linkFailed
          turnstileSiteKey={undefined}
          t={en.auth}
        />,
      );
      await typeAndSend(container, "jane@example.com");
      // The fresh error replaces the "link expired" note.
      assert.equal(alert(container), message);
      assert.ok(q(container, "form"));
      // The address is still there to retry, the field points at the error and has focus
      // (the button waits for a fresh bot check, so focus would otherwise drop to the page).
      const input = q<HTMLInputElement>(container, "input[name=email]");
      assert.equal(input?.value, "jane@example.com");
      assert.equal(input?.getAttribute("aria-describedby"), "sign-in-error");
      assert.equal(q(container, "#sign-in-error")?.textContent, message);
      // Not "invalid": these failures are not about the address itself.
      assert.equal(input?.hasAttribute("aria-invalid"), false);
      assert.equal(window.document.activeElement, input);
      await unmount();
      reply = async () => new Response("{}", { status: 200 });
    });
});

describe("sign-in form with the bot check", () => {
  const settings = window.happyDOM.settings as {
    handleDisabledFileLoadingAsSuccess: boolean;
  };
  const widgets: { callback: (token: string) => void }[] = [];
  const resets: string[] = [];
  beforeEach(() => {
    widgets.length = 0;
    resets.length = 0;
    settings.handleDisabledFileLoadingAsSuccess = true; // the script "loads"
    (window as unknown as { turnstile: unknown }).turnstile = {
      render: (
        _: HTMLElement,
        options: { callback: (token: string) => void },
      ) => {
        widgets.push(options);
        return `w${widgets.length}`;
      },
      reset: (id: string) => resets.push(id),
      remove: () => {},
    };
  });

  it("waits for a token, sends it once, then asks for a new one", async () => {
    const { container, unmount } = await render(
      <SignInForm
        locale="en"
        returnTo="/en/start"
        linkFailed={false}
        turnstileSiteKey="site-key"
        t={en.auth}
      />,
    );
    await interact(() => new Promise((r) => setTimeout(r, 0)));
    const button = () => q<HTMLButtonElement>(container, "button[type=submit]");
    assert.equal(widgets.length, 1);
    // The button says why it can't be pressed yet.
    assert.equal(button()?.disabled, true);
    assert.equal(button()?.textContent, en.auth.checking);
    assert.equal(button()?.getAttribute("aria-busy"), "true");

    await interact(() => widgets[0]?.callback("token-1"));
    assert.equal(button()?.disabled, false);
    assert.equal(button()?.textContent, en.auth.send);
    assert.equal(button()?.getAttribute("aria-busy"), "false");

    reply = async () => new Response("{}", { status: 403 });
    await typeAndSend(container, "jane@example.com");
    assert.equal(sent[0]?.headers["x-captcha-response"], "token-1");
    assert.equal(alert(container), en.auth.botCheck);
    // The token is spent: the widget is reset and the button waits again.
    assert.deepEqual(resets, ["w1"]);
    assert.equal(button()?.disabled, true);
    assert.equal(button()?.textContent, en.auth.checking);
    reply = async () => new Response("{}", { status: 200 });
    await unmount();
  });
});
