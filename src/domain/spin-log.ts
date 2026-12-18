// Public spin log: recent spins with what anyone needs to check the odds,
// nothing that points at a person. No ids, no names, time rounded to the minute.
// No "server-only": integration tests import this module with their own database.
import type { PoolClient } from "pg";
import type { Locale } from "../i18n/config.ts";

type Db = Pick<PoolClient, "query">;

export const SPIN_LOG_SIZE = 100;

export async function loadSpinLog(db: Db, locale: Locale) {
  const { rows } = await db.query<{
    minute: Date;
    side: "candidate" | "employer";
    profession: string;
    eligible_count: number;
    selected_index: number;
    pool_hash: string;
    rules_version: number;
  }>(
    `SELECT date_trunc('minute', s.created_at) AS minute,
            CASE r.direction WHEN 'candidate_to_opportunity' THEN 'candidate' ELSE 'employer' END AS side,
            coalesce(p.labels ->> $1, p.labels ->> 'en') AS profession,
            s.eligible_count, s.selected_index, s.pool_hash, r.rules_version
       FROM roulette_spins s
       JOIN roulette_searches r ON r.id = s.search_id
       LEFT JOIN candidate_profiles c ON c.id = r.candidate_id
       LEFT JOIN opportunities o ON o.id = r.opportunity_id
       JOIN professions p ON p.id = coalesce(c.profession_id, o.profession_id)
      ORDER BY s.created_at DESC
      LIMIT $2`,
    [locale, SPIN_LOG_SIZE],
  );
  return rows;
}

/**
 * Mean of (index + 0.5) / N over the spins: a uniform pick lands near 0.5.
 * A rough sanity check anyone can read, not a statistical test.
 */
export function meanPosition(
  spins: { eligible_count: number; selected_index: number }[],
) {
  if (spins.length === 0) return null;
  const sum = spins.reduce(
    (acc, s) => acc + (s.selected_index + 0.5) / s.eligible_count,
    0,
  );
  return sum / spins.length;
}
