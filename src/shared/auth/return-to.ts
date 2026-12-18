/**
 * Keeps post-sign-in redirects inside this site and locale.
 * Anything else (absolute URLs, `//host`, backslashes) falls back to the hub.
 */
export function safeReturnTo(value: unknown, locale: string): string {
  const fallback = `/${locale}/start`;
  if (typeof value !== "string") return fallback;
  if (value.includes("\\") || value.startsWith("//")) return fallback;
  if (value !== `/${locale}` && !value.startsWith(`/${locale}/`))
    return fallback;
  return value;
}
