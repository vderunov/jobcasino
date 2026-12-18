// Eligible pools for both roulettes. The rules live in the `eligible_pairs` view (0006).
// Pools are sorted by id so the same data always gives the same pool (for the pool hash).
// Both queries pin the profession of the spinning side: the planner then reads only that
// profession through its index instead of every candidate or role (0011).
// No "server-only": integration tests import this module directly.
import type { PoolClient } from "pg";

type Db = Pick<PoolClient, "query">;

/** Candidate Roulette: opportunities the candidate may draw. */
export async function opportunityPool(
  db: Db,
  candidateId: string,
  excludeIds: string[] = [],
) {
  const { rows } = await db.query<{ id: string }>(
    `SELECT opportunity_id AS id FROM eligible_pairs
      WHERE candidate_id = $1 AND opportunity_id <> ALL ($2::uuid[])
        AND profession_id = (SELECT profession_id FROM candidate_profiles WHERE id = $1)
      ORDER BY opportunity_id`,
    [candidateId, excludeIds],
  );
  return rows.map((r) => r.id);
}

/** Employer Roulette: candidates the opportunity may draw. */
export async function candidatePool(
  db: Db,
  opportunityId: string,
  excludeIds: string[] = [],
) {
  const { rows } = await db.query<{ id: string }>(
    `SELECT candidate_id AS id FROM eligible_pairs
      WHERE opportunity_id = $1 AND candidate_id <> ALL ($2::uuid[])
        AND profession_id = (SELECT profession_id FROM opportunities WHERE id = $1)
      ORDER BY candidate_id`,
    [opportunityId, excludeIds],
  );
  return rows.map((r) => r.id);
}
