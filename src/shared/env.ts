import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

/** Server-side environment. Read lazily so builds without secrets still succeed. */
export const env = {
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get authSecret() {
    return required("BETTER_AUTH_SECRET");
  },
  /** Missing in local dev: magic links are printed to the server console instead. */
  get resendApiKey() {
    return process.env.RESEND_API_KEY;
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? "Jobcasino <onboarding@resend.dev>";
  },
  /**
   * Cloudflare Turnstile. Required on Vercel production, so a lost variable can't switch the
   * bot check off unnoticed. Elsewhere (local dev, CI, previews) missing means no bot check.
   */
  get turnstileSecretKey() {
    if (process.env.VERCEL_ENV === "production")
      return required("TURNSTILE_SECRET_KEY");
    return process.env.TURNSTILE_SECRET_KEY || undefined;
  },
  isProduction: process.env.NODE_ENV === "production",
};
