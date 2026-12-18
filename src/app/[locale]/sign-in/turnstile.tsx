"use client";

import { useEffect, useEffectEvent, useRef } from "react";

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      theme: "light";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | undefined;

/** Loads Cloudflare's script once per page, on the sign-in screen only. */
function loadTurnstile() {
  if (loading) return loading;
  const script = document.createElement("script");
  script.src = SCRIPT;
  script.async = true;
  const promise = new Promise<TurnstileApi>((resolve, reject) => {
    // A failed load is forgotten, so the next mount tries again.
    const fail = () => {
      loading = undefined;
      reject();
    };
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : fail();
    script.onerror = fail;
  });
  // Cache before appending: the handlers above may clear it again.
  loading = promise;
  document.head.append(script);
  return promise;
}

/**
 * Cloudflare Turnstile bot check. Reports a token (or null when it expires or fails);
 * a token is single-use, so after each submit drop it and bump `resetKey` for a fresh one.
 */
export function Turnstile({
  siteKey,
  action,
  language,
  resetKey,
  onToken,
}: {
  siteKey: string;
  action: string;
  language: string;
  resetKey: number;
  onToken: (token: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const report = useEffectEvent((token: string | null) => onToken(token));

  useEffect(() => {
    // Effects run once the div is in the DOM; leaving the page sets `cancelled` first.
    const element = box.current as HTMLDivElement;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled) return;
        const id = api.render(element, {
          sitekey: siteKey,
          action,
          language,
          theme: "light",
          callback: (token) => report(token),
          "expired-callback": () => report(null),
          "error-callback": () => report(null),
        });
        widget.current = { api, id };
      })
      .catch(() => report(null));
    return () => {
      cancelled = true;
      if (widget.current) widget.current.api.remove(widget.current.id);
      widget.current = null;
    };
  }, [siteKey, action, language]);

  useEffect(() => {
    if (resetKey === 0 || !widget.current) return;
    widget.current.api.reset(widget.current.id);
  }, [resetKey]);

  return <div ref={box} />;
}
