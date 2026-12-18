// Pure parsing helpers for FormData values. No I/O, so they run under `node --test`.

export type FieldError =
  | "required"
  | "invalid"
  | "url"
  | "linkedin"
  | "domain"
  | "cityRequired"
  | "range"
  | "areasRequired"
  | "officesRequired";

export const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
};

export const many = (form: FormData, name: string) => [
  ...new Set(
    form
      .getAll(name)
      .filter((v): v is string => typeof v === "string" && v !== ""),
  ),
];

export const checked = (form: FormData, name: string) =>
  form.get(name) === "on";

/** Optional http(s) URL; adds https:// when the scheme is missing. */
export function parseUrl(
  raw: string,
): { value: string | null } | { error: FieldError } {
  if (!raw) return { value: null };
  if (raw.length > 300) return { error: "url" };
  try {
    // Any other scheme gets "https://" put in front, so the result is always http(s).
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!url.hostname.includes(".") || url.username || url.password)
      return { error: "url" };
    return { value: url.toString() };
  } catch {
    return { error: "url" };
  }
}

/** The only salary values a form may send: USD per month. Shared by candidates and opportunities. */
export const SALARY_STEPS = [
  500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000, 8000, 10000,
  12000, 15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000, 150000,
  200000, 300000, 500000, 750000, 1000000,
];

/** Years of experience a candidate may pick: 0 means "under a year", 30 means "30+". */
export const EXPERIENCE_STEPS = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30,
];

/** Optional choice from a fixed list: empty, or exactly one of `steps`. */
export function parseStep(
  raw: string,
  steps: number[],
): { value: number | null } | { error: FieldError } {
  if (!raw) return { value: null };
  const value = steps.find((step) => String(step) === raw);
  return value === undefined ? { error: "invalid" } : { value };
}

const LINKEDIN_PROFILE = "https://www.linkedin.com/in/";

/**
 * Optional LinkedIn handle. Accepts "jane-doe" or a pasted profile link;
 * the stored link is always built by us, so it cannot point elsewhere.
 */
export function parseLinkedin(
  raw: string,
): { value: string | null } | { error: FieldError } {
  if (!raw) return { value: null };
  const fromLink =
    /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(
      raw,
    );
  const handle = (fromLink?.[1] ?? raw).toLowerCase();
  return /^[a-z0-9-]{3,100}$/.test(handle)
    ? { value: `${LINKEDIN_PROFILE}${handle}` }
    : { error: "linkedin" };
}

/** The handle part of a stored LinkedIn link, for the form. */
export const linkedinHandle = (url: string | null) =>
  url?.startsWith(LINKEDIN_PROFILE) ? url.slice(LINKEDIN_PROFILE.length) : "";

/**
 * Optional company domain ("example.com"). Scheme and a trailing slash are tolerated;
 * a path, query, port, credentials or an IP address are not. Stored as https://host.
 */
export function parseDomain(
  raw: string,
): { value: string | null } | { error: FieldError } {
  if (!raw) return { value: null };
  if (raw.length > 253) return { error: "domain" };
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.replace(/^www\./, "");
    const clean =
      url.pathname === "/" &&
      !url.search &&
      !url.hash &&
      !url.port &&
      !url.username &&
      !url.password;
    // Last label must be a real TLD (letters or punycode), which also rules out IPs.
    const validHost = /^([a-z0-9-]+\.)+([a-z]{2,63}|xn--[a-z0-9-]+)$/.test(
      host,
    );
    return clean && validHost
      ? { value: `https://${host}` }
      : { error: "domain" };
  } catch {
    return { error: "domain" };
  }
}

/** One line of plain text: trimmed, no control characters, at most `max` chars. */
export function parseLine(
  raw: string,
  max: number,
): { value: string } | { error: FieldError } {
  if (!raw) return { error: "required" };
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (raw.length > max || /[\u0000-\u001f\u007f]/.test(raw))
    return { error: "invalid" };
  return { value: raw };
}
