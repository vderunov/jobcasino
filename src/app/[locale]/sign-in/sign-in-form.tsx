"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import styles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import { Turnstile } from "./turnstile.tsx";

type State =
  | { status: "idle" }
  // Failures keep the address: React clears the field after the action, retyping is a chore.
  | { status: "error" | "tooMany" | "bot"; email: string }
  | { status: "sent"; email: string };

export function SignInForm({
  locale,
  returnTo,
  linkFailed,
  turnstileSiteKey,
  t,
}: {
  locale: Locale;
  returnTo: string;
  linkFailed: boolean;
  /** Missing in local dev and CI: no bot check. */
  turnstileSiteKey: string | undefined;
  t: Dictionary["auth"];
}) {
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  // Posts to the Better Auth endpoint directly so its rate limit applies.
  const [state, action, pending] = useActionState(
    async (_: State, form: FormData | null): Promise<State> => {
      if (!form) return { status: "idle" };
      const email = String(form.get("email")).trim(); // the field is always in the form
      const response = await fetch("/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(captcha && { "x-captcha-response": captcha }),
        },
        body: JSON.stringify({
          email,
          callbackURL: returnTo,
          errorCallbackURL: `/${locale}/sign-in?error=link&next=${encodeURIComponent(returnTo)}`,
          metadata: { locale },
        }),
      }).catch(() => null);
      // A Turnstile token works once: drop it and ask the widget for a fresh one.
      setCaptcha(null);
      setCaptchaRound((round) => round + 1);
      if (response?.status === 429) return { status: "tooMany", email };
      if (response?.status === 403) return { status: "bot", email };
      if (!response?.ok) return { status: "error", email };
      return { status: "sent", email };
    },
    { status: "idle" },
  );

  // The form and "check your inbox" swap places: the button that was pressed disappears, so
  // move focus to the new heading (not on first load).
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(state.status === "sent");
  useEffect(() => {
    const sent = state.status === "sent";
    if (sent !== shown.current) heading.current?.focus();
    shown.current = sent;
  }, [state.status]);

  // After a failed try the button waits for a fresh bot check, so focus would drop to the page:
  // put it back in the field, which now points at the error.
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state.status !== "idle" && state.status !== "sent")
      field.current?.focus();
  }, [state]);

  if (state.status === "sent") {
    return (
      <div className={styles.stack} aria-live="polite">
        <span className={styles.badge}>
          <Icon name="mail" size={28} />
        </span>
        <h1 ref={heading} tabIndex={-1} className={styles.title}>
          {t.sentTitle}
        </h1>
        <p className={styles.hint}>
          {t.sentHint.replace("{email}", state.email)}
        </p>
        <button
          type="button"
          className={styles.ghost}
          onClick={() => startTransition(() => action(null))}
        >
          {t.another}
        </button>
      </div>
    );
  }

  const error =
    state.status === "tooMany"
      ? t.tooMany
      : state.status === "bot"
        ? t.botCheck
        : state.status === "error"
          ? t.error
          : linkFailed
            ? t.linkFailed
            : null;

  // Until the bot check hands over a token the button stays off; say why, or Enter seems dead.
  const checking = turnstileSiteKey !== undefined && !captcha;

  return (
    <form action={action} className={styles.stack}>
      <span className={styles.badge}>
        <Icon name="user" size={28} />
      </span>
      <h1 ref={heading} tabIndex={-1} className={styles.title}>
        {t.title}
      </h1>
      <label className={styles.field}>
        {t.email}
        <input
          ref={field}
          className={styles.input}
          type="email"
          name="email"
          defaultValue={state.status === "idle" ? undefined : state.email}
          aria-describedby={error ? "sign-in-error" : undefined}
          required
          autoComplete="email"
          inputMode="email"
          maxLength={254}
        />
      </label>
      {error && (
        <p id="sign-in-error" className={styles.error} role="alert">
          <Icon name="x" size={18} />
          {error}
        </p>
      )}
      {turnstileSiteKey && (
        <Turnstile
          siteKey={turnstileSiteKey}
          action="sign-in"
          language={locale}
          resetKey={captchaRound}
          onToken={setCaptcha}
        />
      )}
      <button
        type="submit"
        className={styles.primary}
        disabled={pending || checking}
        aria-busy={checking}
      >
        <Icon name="mail" size={20} />
        {checking ? t.checking : t.send}
      </button>
      <p className={styles.footnote}>
        <Icon name="lock" size={16} />
        {t.privacy}
      </p>
    </form>
  );
}
