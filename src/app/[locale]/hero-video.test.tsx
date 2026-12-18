import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { interact, render, window } from "../../../test/dom.ts";
import { HeroVideo } from "./hero-video.tsx";

type Media = {
  dispatchEvent: (event: unknown) => boolean;
  getAttribute: (name: string) => string | null;
  muted: boolean;
};

/**
 * The browser's side of the video: what it reports for reduced motion and Save-Data, and
 * play()/pause() that fire the media events a real <video> fires.
 */
function browser({
  reduced = false,
  saveData = false,
  effectiveType = "4g",
  autoplay = true,
}: {
  reduced?: boolean;
  saveData?: boolean;
  effectiveType?: string;
  autoplay?: boolean;
} = {}) {
  const motion = {
    matches: reduced,
    listeners: new Set<() => void>(),
    addEventListener: (_: string, fn: () => void) => motion.listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) =>
      motion.listeners.delete(fn),
  };
  mock.method(window, "matchMedia", (query: string) => {
    assert.equal(query, "(prefers-reduced-motion: reduce)");
    return motion;
  });
  Object.defineProperty(window.navigator, "connection", {
    configurable: true,
    value: { saveData, effectiveType },
  });
  const proto = window.HTMLMediaElement.prototype;
  const play = mock.method(proto, "play", function (this: Media) {
    if (!autoplay) return Promise.reject(new Error("NotAllowedError"));
    this.dispatchEvent(new window.Event("play"));
    return Promise.resolve();
  });
  const pause = mock.method(proto, "pause", function (this: Media) {
    this.dispatchEvent(new window.Event("pause"));
  });
  return {
    play,
    pause,
    /** The user flips the reduced-motion setting while the page is open. */
    setReduced: (value: boolean) =>
      interact(() => {
        motion.matches = value;
        for (const fn of motion.listeners) fn();
      }),
    listeners: motion.listeners,
  };
}

const video = (c: { querySelector: (s: string) => unknown }) =>
  c.querySelector("video") as Media;
const toggle = (c: { querySelector: (s: string) => unknown }) =>
  c.querySelector("button") as {
    getAttribute: (n: string) => string | null;
    click: () => void;
  } | null;

const hero = () =>
  render(
    <HeroVideo pause="Pause background video" play="Play background video" />,
  );

describe("HeroVideo", () => {
  afterEach(() => {
    mock.restoreAll();
    delete (window.navigator as { connection?: unknown }).connection;
  });

  it("is a muted, looping background, hidden from screen readers", async () => {
    browser({ autoplay: false });
    const { container, unmount } = await hero();
    const v = video(container);
    assert.equal(v.getAttribute("aria-hidden"), "true");
    assert.equal(v.getAttribute("preload"), "none");
    assert.equal(v.muted, true);
    // The page draws the poster as an optimized image underneath: no poster download here.
    assert.equal(v.getAttribute("poster"), null);
    assert.equal(v.getAttribute("data-playing"), "false");
    await unmount();
  });

  it("serves portrait screens the cropped, lighter file", async () => {
    browser();
    const { container, unmount } = await hero();
    const sources = [...container.querySelectorAll("source")].map((s) => [
      s.getAttribute("src"),
      s.getAttribute("media"),
    ]);
    assert.deepEqual(sources, [
      ["/media/palm-portrait.mp4", "(max-aspect-ratio: 1/1)"],
      ["/media/palm.mp4", null],
    ]);
    await unmount();
  });

  it("plays, and can be paused and played again by the visitor", async () => {
    const media = browser();
    const { container, unmount } = await hero();
    assert.equal(media.play.mock.callCount(), 1);
    // Shown over the poster only while it plays.
    assert.equal(video(container).getAttribute("data-playing"), "true");
    assert.equal(
      toggle(container)?.getAttribute("aria-label"),
      "Pause background video",
    );

    await interact(() => toggle(container)?.click());
    assert.equal(media.pause.mock.callCount(), 1);
    const button = toggle(container);
    assert.equal(button?.getAttribute("aria-label"), "Play background video");
    assert.equal(button?.getAttribute("title"), "Play background video");

    await interact(() => toggle(container)?.click());
    assert.equal(media.play.mock.callCount(), 2);
    assert.equal(
      toggle(container)?.getAttribute("aria-label"),
      "Pause background video",
    );
    await unmount();
  });

  it("keeps the still poster with reduced motion: nothing to pause", async () => {
    const media = browser({ reduced: true });
    const { container, unmount } = await hero();
    assert.equal(media.play.mock.callCount(), 0);
    assert.equal(toggle(container), null);
    await unmount();
  });

  it("keeps the poster on Save-Data", async () => {
    const media = browser({ saveData: true });
    const { container, unmount } = await hero();
    assert.equal(media.play.mock.callCount(), 0);
    assert.equal(toggle(container), null);
    await unmount();
  });

  for (const effectiveType of ["2g", "slow-2g"])
    it(`keeps the poster on a ${effectiveType} connection`, async () => {
      const media = browser({ effectiveType });
      const { container, unmount } = await hero();
      assert.equal(media.play.mock.callCount(), 0);
      assert.equal(toggle(container), null);
      await unmount();
    });

  it("works where the browser has no connection info", async () => {
    const media = browser();
    delete (window.navigator as { connection?: unknown }).connection;
    const { unmount } = await hero();
    assert.equal(media.play.mock.callCount(), 1);
    await unmount();
  });

  it("stays on the poster when the browser blocks autoplay", async () => {
    browser({ autoplay: false });
    const { container, unmount } = await hero();
    await interact(() => new Promise((resolve) => setTimeout(resolve, 0)));
    assert.equal(toggle(container), null);
    await unmount();
  });

  it("follows a reduced-motion change made while the page is open", async () => {
    const media = browser();
    const { container, unmount } = await hero();
    await media.setReduced(true);
    assert.equal(media.pause.mock.callCount(), 1);
    // Paused by the setting, not by the visitor: the poster rests, no control needed.
    assert.equal(toggle(container), null);
    await media.setReduced(false);
    assert.equal(media.play.mock.callCount(), 2);
    await unmount();
    assert.equal(media.listeners.size, 0);
  });
});
