import { defaultLocale, isLocale, type Locale } from "../../i18n/config.ts";

const copy: Record<
  Locale,
  { subject: string; lead: string; button: string; ignore: string }
> = {
  en: {
    subject: "Your Jobcasino sign-in link",
    lead: "Tap to sign in. The link works once and expires in 15 minutes.",
    button: "Sign in",
    ignore: "Didn't ask for this? Ignore the email.",
  },
  uk: {
    subject: "Посилання для входу в Jobcasino",
    lead: "Натисніть, щоб увійти. Посилання одноразове й діє 15 хвилин.",
    button: "Увійти",
    ignore: "Не запитували? Просто ігноруйте лист.",
  },
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function magicLinkEmail(url: string, locale: unknown) {
  const t = copy[isLocale(locale) ? locale : defaultLocale];
  const href = escapeHtml(url);
  return {
    subject: t.subject,
    text: `${t.lead}\n\n${url}\n\n${t.ignore}`,
    html: `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#14302e">
  <p style="font-size:22px;font-weight:700;margin:0 0 16px">Jobcasino</p>
  <p style="font-size:16px;line-height:1.5;margin:0 0 24px">${escapeHtml(t.lead)}</p>
  <a href="${href}" style="display:inline-block;background:#1f5f66;color:#fffdf7;text-decoration:none;font-weight:600;padding:14px 28px;border-radius:999px">${escapeHtml(t.button)}</a>
  <p style="font-size:13px;color:#5b6b69;margin:32px 0 0">${escapeHtml(t.ignore)}</p>
</div>`,
  };
}
