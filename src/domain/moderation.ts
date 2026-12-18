// Block and report. A block covers a candidate and a whole company, both ways:
// the pair never meets again in either roulette (view eligible_pairs).
// No "server-only": integration tests import this module with their own database.
import type { PoolClient } from "pg";

type Db = Pick<PoolClient, "query">;
/** Runs `fn` in one READ COMMITTED transaction: locks taken in it make later reads fresh. */
export type RunTx = <T>(fn: (db: Db) => Promise<T>) => Promise<T>;

/** Open reports from different trusted users that take the target out of the roulette. */
export const REPORTS_TO_SUSPEND = 3;
/**
 * A report counts toward suspension only if its author has had an account this long and has
 * met someone other than the target: throwaway accounts can't gang up on a user.
 */
export const REPORTER_MIN_AGE_DAYS = 7;
export const REPORT_REASONS = ["spam", "fake", "abusive", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** The pair behind an introduction, seen from the user's side; null if it isn't theirs. */
async function pairOf(db: Db, introId: string, userId: string) {
  const { rows } = await db.query<{
    company_id: string;
    candidate_id: string;
    is_candidate: boolean;
  }>(
    `SELECT o.company_id, i.candidate_id, c.user_id = $2 AS is_candidate
       FROM introduction_requests i
       JOIN candidate_profiles c ON c.id = i.candidate_id
       JOIN opportunities o ON o.id = i.opportunity_id
      WHERE i.id = $1
        AND (c.user_id = $2 OR EXISTS (
          SELECT 1 FROM company_members m WHERE m.company_id = o.company_id AND m.user_id = $2))`,
    [introId, userId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    companyId: row.company_id,
    candidateId: row.candidate_id,
    by: row.is_candidate ? ("candidate" as const) : ("company" as const),
  };
}

type Pair = NonNullable<Awaited<ReturnType<typeof pairOf>>>;

/** Records the block and closes requests between the pair that still wait for an answer. */
async function blockPair(db: Db, pair: Pair, userId: string) {
  await db.query(
    `INSERT INTO blocks (company_id, candidate_id, blocked_by, created_by_user_id)
     VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
    [pair.companyId, pair.candidateId, pair.by, userId],
  );
  await db.query(
    `UPDATE introduction_requests i
        SET status = 'declined', responded_at = now(), responder_user_id = $3
       FROM opportunities o
      WHERE o.id = i.opportunity_id AND o.company_id = $1 AND i.candidate_id = $2
        AND i.status = 'pending'`,
    [pair.companyId, pair.candidateId, userId],
  );
}

/** Blocks the other side of the introduction. */
export async function block(
  runTx: RunTx,
  input: { introId: string; userId: string },
) {
  return runTx(async (db) => {
    const pair = await pairOf(db, input.introId, input.userId);
    if (!pair) return "not_found" as const;
    await blockPair(db, pair, input.userId);
    return "ok" as const;
  });
}

/**
 * Reports and blocks the other side of the introduction. A user reports a target once.
 * At REPORTS_TO_SUSPEND open reports from different trusted users (REPORTER_MIN_AGE_DAYS)
 * the target is suspended; other reports wait for manual review.
 */
export async function report(
  runTx: RunTx,
  input: {
    introId: string;
    userId: string;
    reason: ReportReason;
    details: string | null;
  },
) {
  return runTx(async (db) => {
    const pair = await pairOf(db, input.introId, input.userId);
    if (!pair) return "not_found" as const;
    const target =
      pair.by === "candidate"
        ? { type: "company", table: "companies", id: pair.companyId }
        : {
            type: "candidate",
            table: "candidate_profiles",
            id: pair.candidateId,
          };
    const column = target.type === "company" ? "company_id" : "candidate_id";

    // Reports on one target run one at a time, so the count below sees all of them.
    await db.query(`SELECT 1 FROM ${target.table} WHERE id = $1 FOR UPDATE`, [
      target.id,
    ]);
    await blockPair(db, pair, input.userId);
    await db.query(
      `INSERT INTO reports (reporter_user_id, target_type, ${column}, intro_id, reason, details)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [
        input.userId,
        target.type,
        target.id,
        input.introId,
        input.reason,
        input.details,
      ],
    );
    // "Someone other than the target": an intro of the reporter with another company
    // (candidate reporter) or another candidate (employer reporter).
    const otherSide =
      target.type === "company"
        ? "o2.company_id <> $1"
        : "i2.candidate_id <> $1";
    await db.query(
      `UPDATE ${target.table} SET suspended_at = now()
        WHERE id = $1 AND suspended_at IS NULL
          AND (SELECT count(DISTINCT r.reporter_user_id)
                 FROM reports r
                 JOIN users u ON u.id = r.reporter_user_id
                WHERE r.${column} = $1 AND r.status = 'open'
                  AND u.created_at <= now() - make_interval(days => $3)
                  AND EXISTS (
                    SELECT 1 FROM introduction_requests i2
                      JOIN candidate_profiles c2 ON c2.id = i2.candidate_id
                      JOIN opportunities o2 ON o2.id = i2.opportunity_id
                     WHERE ${otherSide}
                       AND (c2.user_id = r.reporter_user_id OR EXISTS (
                         SELECT 1 FROM company_members m2
                          WHERE m2.company_id = o2.company_id
                            AND m2.user_id = r.reporter_user_id)))) >= $2`,
      [target.id, REPORTS_TO_SUSPEND, REPORTER_MIN_AGE_DAYS],
    );
    return "ok" as const;
  });
}
