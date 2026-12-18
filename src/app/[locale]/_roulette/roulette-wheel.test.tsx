import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { interact, render, window } from "../../../../test/dom.ts";
import { RouletteWheel } from "./roulette-wheel.tsx";

// happy-dom has no WebGL: Pixi fails to start and the flat SVG wheel stays, as on a device
// without WebGL. The Pixi scene itself is checked in a real browser.

/** Lets the Pixi import fail and the fallback settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

const reducedMotion = (reduce: boolean) =>
  mock.method(window, "matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
  }));

/** Captures the wheel's landing timer instead of waiting 5 seconds for it. */
function captureTimers() {
  const timers: { run: () => void; ms: number }[] = [];
  mock.method(window, "setTimeout", (run: () => void, ms: number) => {
    timers.push({ run, ms });
    return timers.length;
  });
  const cleared: number[] = [];
  mock.method(window, "clearTimeout", (id: number) => cleared.push(id));
  return { timers, cleared };
}

const svgOf = (container: { querySelector: (s: string) => unknown }) =>
  container.querySelector("svg") as unknown as {
    getAttribute: (name: string) => string | null;
    style: { transform: string; transition: string };
    querySelectorAll: (s: string) => { length: number };
  };

describe("RouletteWheel (no WebGL)", () => {
  afterEach(() => mock.restoreAll());

  it("is one labelled image with a flat wheel of one sector per participant", async () => {
    const { container, unmount } = await render(
      <RouletteWheel count={6} spin={null} label="6 in the pool" />,
    );
    await settle();
    const wheel = container.querySelector('[role="img"]');
    assert.equal(wheel?.getAttribute("aria-label"), "6 in the pool");
    const svg = svgOf(container);
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    assert.equal(svg.querySelectorAll("path").length, 6);
    assert.equal(svg.style.transform, "rotate(0rad)");
    await unmount();
  });

  it("draws a single disc, not sectors, for one participant", async () => {
    const { container, unmount } = await render(
      <RouletteWheel count={1} spin={null} label="1" />,
    );
    await settle();
    const svg = svgOf(container);
    assert.equal(svg.querySelectorAll("path").length, 0);
    // rim, felt disc, hub
    assert.equal(svg.querySelectorAll("circle").length, 3);
    await unmount();
  });

  it("caps the drawn sectors for a big pool", async () => {
    const { container, unmount } = await render(
      <RouletteWheel count={5000} spin={null} label="5000" />,
    );
    await settle();
    const drawn = svgOf(container).querySelectorAll("path").length;
    assert.ok(drawn > 1 && drawn < 5000, `drawn ${drawn}`);
    await unmount();
  });

  it("turns to the server's pick, then reports the end of the spin once", async () => {
    reducedMotion(false);
    const onSpinEnd = mock.fn();
    const { container, rerender, unmount } = await render(
      <RouletteWheel count={4} spin={null} label="4" onSpinEnd={onSpinEnd} />,
    );
    await settle();
    const { timers } = captureTimers();
    await rerender(
      <RouletteWheel
        count={4}
        spin={{ id: "s1", index: 2, count: 4 }}
        label="4"
        onSpinEnd={onSpinEnd}
      />,
    );
    const svg = svgOf(container);
    assert.notEqual(svg.style.transform, "rotate(0rad)");
    assert.match(svg.style.transition, /^transform 5200ms/);
    assert.equal(timers.length, 1);
    assert.equal(timers[0]?.ms, 5200);
    assert.equal(onSpinEnd.mock.callCount(), 0);

    await interact(() => timers[0]?.run());
    assert.equal(onSpinEnd.mock.callCount(), 1);
    assert.deepEqual(onSpinEnd.mock.calls[0]?.arguments, ["s1"]);
    await unmount();
  });

  it("lands at once with reduced motion", async () => {
    reducedMotion(true);
    const { container, rerender, unmount } = await render(
      <RouletteWheel count={3} spin={null} label="3" />,
    );
    await settle();
    const { timers } = captureTimers();
    await rerender(
      <RouletteWheel
        count={3}
        spin={{ id: "s1", index: 0, count: 3 }}
        label="3"
      />,
    );
    assert.match(svgOf(container).style.transition, /^transform 0ms/);
    assert.equal(timers[0]?.ms, 0);
    // No onSpinEnd given: landing is still fine.
    await interact(() => timers[0]?.run());
    await unmount();
  });

  it("shows the pool size of the spin, and keeps turning forward on the next spin", async () => {
    reducedMotion(false);
    const { container, rerender, unmount } = await render(
      <RouletteWheel count={2} spin={null} label="2" />,
    );
    await settle();
    captureTimers();
    await rerender(
      <RouletteWheel
        count={2}
        spin={{ id: "s1", index: 1, count: 7 }}
        label="7"
      />,
    );
    const svg = svgOf(container);
    // The wheel shows the pool the server drew from, not the stale count.
    assert.equal(svg.querySelectorAll("path").length, 7);
    const first = Number.parseFloat(svg.style.transform.slice(7));
    await rerender(
      <RouletteWheel
        count={2}
        spin={{ id: "s2", index: 3, count: 7 }}
        label="7"
      />,
    );
    const second = Number.parseFloat(svg.style.transform.slice(7));
    assert.ok(second > first, `${second} > ${first}`);
    await unmount();
  });

  it("cancels the landing timer when the screen goes away mid-spin", async () => {
    reducedMotion(false);
    const onSpinEnd = mock.fn();
    const { rerender, unmount } = await render(
      <RouletteWheel count={3} spin={null} label="3" onSpinEnd={onSpinEnd} />,
    );
    await settle();
    const { cleared } = captureTimers();
    await rerender(
      <RouletteWheel
        count={3}
        spin={{ id: "s1", index: 1, count: 3 }}
        label="3"
        onSpinEnd={onSpinEnd}
      />,
    );
    await unmount();
    assert.deepEqual(cleared, [1]);
    assert.equal(onSpinEnd.mock.callCount(), 0);
  });
});
