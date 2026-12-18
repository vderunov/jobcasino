import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { useState } from "react";
import type { SpinResult } from "@/domain/roulette.ts";
import { interact, render, window } from "../../../../test/dom.ts";

// The stage talks to the server through spinAction (tested with the database elsewhere) and
// refreshes the page through the router. Both are the edges of this component: stand in for
// them and check what the player sees.
const router = { refresh: mock.fn() };
mock.module("next/navigation", {
  namedExports: { useRouter: () => router },
});
let answer: () => Promise<SpinResult | null> = async () => null;
const spinAction = mock.fn((_prev: SpinResult | null, _form: FormData) =>
  answer(),
);
const { SpinStage } = await import("./spin-stage.tsx");
const { SPIN_RESULT_ID } = await import("./spin-result.ts");

const KEY = "22222222-2222-4222-8222-222222222222";
const t = {
  spin: "Spin",
  spinning: "Spinning…",
  wheel: "Wheel, {count} sectors",
};

function stage(props: { count?: number; disabled?: boolean } = {}) {
  return render(
    <SpinStage
      submit={spinAction}
      count={props.count ?? 4}
      idempotencyKey={KEY}
      disabled={props.disabled ?? false}
      t={t}
    />,
  );
}

const buttonOf = (container: { querySelector: (s: string) => unknown }) =>
  container.querySelector("button") as {
    textContent: string;
    disabled: boolean;
    getAttribute: (n: string) => string | null;
    click: () => void;
  };

/** Wheel landing timers, run on demand instead of after 5 seconds. */
function captureTimers() {
  const timers: (() => void)[] = [];
  mock.method(window, "setTimeout", (run: () => void) => {
    timers.push(run);
    return timers.length;
  });
  mock.method(window, "clearTimeout", () => {});
  return timers;
}

/** Waits for the Pixi attempt to fail so the flat wheel is in charge. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("SpinStage", () => {
  beforeEach(() => {
    router.refresh.mock.resetCalls();
    spinAction.mock.resetCalls();
  });
  afterEach(() => mock.restoreAll());

  it("offers a spin and labels the wheel with the pool size", async () => {
    const { container, unmount } = await stage();
    const button = buttonOf(container);
    assert.equal(button.textContent, "Spin");
    assert.equal(button.disabled, false);
    assert.equal(button.getAttribute("aria-busy"), "false");
    assert.equal(
      container.querySelector('[role="img"]')?.getAttribute("aria-label"),
      "Wheel, 4 sectors",
    );
    await unmount();
  });

  it("can't spin an empty pool, or while the page says no", async () => {
    for (const props of [{ count: 0 }, { disabled: true }]) {
      const { container, unmount } = await stage(props);
      assert.equal(buttonOf(container).disabled, true);
      await unmount();
    }
  });

  it("sends the form's key, turns the wheel to the pick, then refreshes the page", async () => {
    const { container, unmount } = await stage();
    await settle();
    const timers = captureTimers();
    answer = async () => ({
      kind: "spun",
      spinId: "s1",
      introId: "i1",
      eligibleCount: 4,
      selectedIndex: 2,
      entityId: "e1",
    });
    await interact(() => buttonOf(container).click());

    assert.equal(spinAction.mock.callCount(), 1);
    const [, form] = spinAction.mock.calls[0]?.arguments ?? [];
    assert.equal(form?.get("idempotencyKey"), KEY);

    // While the wheel turns: busy, no second spin, page not refreshed yet.
    const button = buttonOf(container);
    assert.equal(button.textContent, "Spinning…");
    assert.equal(button.getAttribute("aria-busy"), "true");
    assert.equal(button.disabled, true);
    assert.equal(router.refresh.mock.callCount(), 0);

    await interact(() => timers[0]?.());
    assert.equal(router.refresh.mock.callCount(), 1);
    assert.equal(buttonOf(container).textContent, "Spin");
    // The pool is still open: focus is back on the button for another go.
    assert.equal(window.document.activeElement, buttonOf(container));
    await unmount();
  });

  it("keeps the spun pool on the wheel until the refreshed page brings the new one", async () => {
    // The page around the stage: the refresh takes the drawn entry out of the pool.
    let shrink = () => {};
    function Page() {
      const [count, setCount] = useState(4);
      shrink = () => setCount(3);
      return (
        <SpinStage
          submit={spinAction}
          count={count}
          idempotencyKey={KEY}
          disabled={false}
          t={t}
        />
      );
    }
    router.refresh.mock.mockImplementationOnce(() => {
      shrink();
    });
    const { container, unmount } = await render(<Page />);
    await settle();
    const timers = captureTimers();
    answer = async () => ({
      kind: "spun",
      spinId: "s1",
      introId: "i1",
      eligibleCount: 4,
      selectedIndex: 2,
      entityId: "e1",
    });
    const sectors = () =>
      container.querySelectorAll("[role=img] svg path").length;
    await interact(() => buttonOf(container).click());
    assert.equal(sectors(), 4);
    await interact(() => timers[0]?.());
    assert.equal(sectors(), 3);
    await unmount();
  });

  it("with nothing to animate, just shows the new state", async () => {
    for (const result of [
      { kind: "empty" },
      { kind: "limit" },
      { kind: "waiting", introId: "i1" },
    ] as const) {
      router.refresh.mock.resetCalls();
      const { container, unmount } = await stage();
      answer = async () => result;
      await interact(() => buttonOf(container).click());
      assert.equal(router.refresh.mock.callCount(), 1, result.kind);
      assert.equal(buttonOf(container).textContent, "Spin");
      await unmount();
    }
  });

  it("once the refreshed page closes spinning, focus goes to the note that says why", async () => {
    // The page around the stage: the refresh brings a waiting request, so SPIN is off.
    let close = () => {};
    function Page() {
      const [disabled, setDisabled] = useState(false);
      close = () => setDisabled(true);
      return (
        <>
          <SpinStage
            submit={spinAction}
            count={4}
            idempotencyKey={KEY}
            disabled={disabled}
            t={t}
          />
          <p id={SPIN_RESULT_ID} tabIndex={-1}>
            Waiting for a reply
          </p>
        </>
      );
    }
    router.refresh.mock.mockImplementationOnce(() => {
      close();
    });
    const { container, unmount } = await render(<Page />);
    answer = async () => ({ kind: "waiting", introId: "i1" });
    await interact(() => buttonOf(container).click());
    assert.equal(buttonOf(container).disabled, true);
    assert.equal(
      window.document.activeElement,
      container.querySelector(`#${SPIN_RESULT_ID}`),
    );
    await unmount();
  });

  it("does nothing when the server refused the spin", async () => {
    const { container, unmount } = await stage();
    answer = async () => null;
    await interact(() => buttonOf(container).click());
    assert.equal(router.refresh.mock.callCount(), 0);
    assert.equal(buttonOf(container).textContent, "Spin");
    await unmount();
  });
});
