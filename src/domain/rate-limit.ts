import type { PoolClient } from "pg";

type Db = Pick<PoolClient, "query">;

/**
 * Counts one hit for `key` in a fixed window and says whether it is still within `max`.
 * Atomic under concurrency: a single upsert both resets an expired window and counts.
 */
export async function hit(
  db: Db,
  key: string,
  max: number,
  windowSeconds: number,
) {
  const { rows } = await db.query<{ hits: number }>(
    `INSERT INTO app_rate_limits (key, window_started_at, hits) VALUES ($1, now(), 1)
     ON CONFLICT (key) DO UPDATE SET
       hits = CASE WHEN app_rate_limits.window_started_at <= now() - make_interval(secs => $2)
                   THEN 1 ELSE app_rate_limits.hits + 1 END,
       window_started_at = CASE WHEN app_rate_limits.window_started_at <= now() - make_interval(secs => $2)
                   THEN now() ELSE app_rate_limits.window_started_at END
     RETURNING hits`,
    [key, windowSeconds],
  );
  // The upsert always returns the row it wrote.
  return (rows[0]?.hits as number) <= max;
}
