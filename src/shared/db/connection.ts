import type { ClientConfig } from "pg";

/**
 * Turns a connection URL into pg config with explicit TLS settings.
 * `sslmode` in the URL is replaced by full certificate verification (verify-full),
 * unless it is `disable` (local Postgres).
 */
export function pgConfig(url: string): ClientConfig {
  const parsed = new URL(url);
  const mode = parsed.searchParams.get("sslmode");
  parsed.searchParams.delete("sslmode");
  const ssl =
    mode === null || mode === "disable"
      ? undefined
      : { rejectUnauthorized: true };
  return { connectionString: parsed.toString(), ssl };
}
