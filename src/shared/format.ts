// Intl formatters are costly to build: one per locale and kind, reused across renders.
const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();

function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat>(
  key: string,
  make: () => T,
): T {
  let formatter = cache.get(key);
  if (!formatter) {
    formatter = make();
    cache.set(key, formatter);
  }
  return formatter as T;
}

/** Whole US dollars: "$3,000". */
export const usd = (locale: string) =>
  cached(
    `usd:${locale}`,
    () =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }),
  );

/** Odds like "12.5%". */
export const percent = (locale: string) =>
  cached(
    `percent:${locale}`,
    () =>
      new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 2,
      }),
  );

/** "Dec 18, 2026". */
export const date = (locale: string) =>
  cached(
    `date:${locale}`,
    () => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }),
  );

/** "Dec 18, 2026, 2:30 PM", in the server's zone or in UTC. */
export const dateTime = (locale: string, timeZone?: "UTC") =>
  cached(
    `dateTime:${locale}:${timeZone ?? ""}`,
    () =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }),
  );
