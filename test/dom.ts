// A browser for component tests: happy-dom's window installed as the global scope, plus a
// tiny render helper on react-dom/client. Import it before React DOM code runs.
import { after } from "node:test";
import { Window } from "happy-dom";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";

const window = new Window({ url: "http://localhost:3000/en" });
const scope = globalThis as Record<string, unknown>;
for (const key of Object.getOwnPropertyNames(window)) {
  if (key === "window") continue;
  // Node has its own Event, EventTarget and FormData: DOM code needs the window's ones.
  const domOwned = [
    "navigator",
    "location",
    "Event",
    "CustomEvent",
    "EventTarget",
    "FormData",
  ];
  if (key in scope && !domOwned.includes(key)) continue;
  Object.defineProperty(scope, key, {
    configurable: true,
    get: () => (window as unknown as Record<string, unknown>)[key],
  });
}
Object.defineProperty(scope, "window", { configurable: true, value: window });
scope.IS_REACT_ACT_ENVIRONMENT = true;
// Open handles of the window (timers, observers) would keep the test process alive.
after(() => window.happyDOM.close());

export { window };

/** Mounts `ui` in a fresh container; `unmount` removes it. Updates run inside act(). */
export async function render(ui: ReactNode) {
  // Typed as the standard DOM, so tests read like browser code.
  const container = window.document.createElement(
    "div",
  ) as unknown as HTMLElement;
  document.body.append(container);
  // Loaded here, after the globals above: React DOM checks for `window` when it loads.
  const { createRoot } = await import("react-dom/client");
  let root: Root | undefined;
  await act(async () => {
    root = createRoot(container);
    root.render(ui);
  });
  return {
    container,
    rerender: (next: ReactNode) => act(async () => root?.render(next)),
    unmount: async () => {
      await act(async () => root?.unmount());
      container.remove();
    },
  };
}

/** Runs a DOM interaction inside act(), so React flushes the resulting updates. */
export const interact = (fn: () => unknown) =>
  act(async () => {
    await fn();
  });
