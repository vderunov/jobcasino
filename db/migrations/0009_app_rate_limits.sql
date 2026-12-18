-- Fixed-window counters for app actions (spins, answers, saves). Postgres, not Redis:
-- one row per key, bumped atomically with an upsert; stale rows are harmless and tiny.
CREATE TABLE app_rate_limits (
  key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  hits integer NOT NULL
);
