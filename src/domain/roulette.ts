// Roulette spins and introduction answers.
// The winner is picked here, on the server, with crypto.randomInt; the UI only animates the result.
// No "server-only": integration tests import this module with their own database.
import { createHash, randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { candidatePool, opportunityPool } from "./matching.ts";
import { hit } from "./rate-limit.ts";

type Db = Pick<PoolClient, "query">;
/** Runs `fn` in one REPEATABLE READ transaction (see withTransaction). */
export type RunTx = <T>(fn: (db: Db) => Promise<T>) => Promise<T>;

/** Bump when the matching rules (view eligible_pairs) change meaning. */
export const RULES_VERSION = 3; // v2: blocks and suspensions (0010); v3: no availability (0012)
/** How long a request waits for an answer. Expiry is applied on access, no background jobs. */
export const INTRO_TTL = "3 days";
/** Spins one company may make across all its roles, per 24-hour window. */
export const COMPANY_DAILY_SPINS = 20; // also in roulette.outOfSpins copy
const DAY_SECONDS = 24 * 60 * 60;

/** The side that spins: a candidate draws opportunities, an opportunity draws candidates. */
export type Side =
  | { kind: "candidate"; candidateId: string }
  | { kind: "opportunity"; opportunityId: string };

export type SpinResult =
  | {
      kind: "spun";
      spinId: string;
      introId: string;
      eligibleCount: number;
      selectedIndex: number;
      entityId: string;
    }
  | { kind: "waiting"; introId: string }
  | { kind: "empty" }
  | { kind: "limit" };

/** sha256 over the rules version and the sorted pool. Ids are opaque, no personal data. */
export function poolHash(ids: string[]) {
  return createHash("sha256")
    .update(`jobcasino-pool-v${RULES_VERSION}\n${ids.join("\n")}`)
    .digest("hex");
}

/** Flips pending requests past their deadline to 'expired'. */
export async function expireIntros(db: Db) {
  await db.query(
    "UPDATE introduction_requests SET status = 'expired' WHERE status = 'pending' AND expires_at <= now()",
  );
}

/** The candidate profile of the user, as a spinning side. */
export async function candidateSide(
  db: Db,
  userId: string,
): Promise<Side | null> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM candidate_profiles WHERE user_id = $1",
    [userId],
  );
  return rows[0] ? { kind: "candidate", candidateId: rows[0].id } : null;
}

/** The opportunity as a spinning side, only for members of its company. */
export async function opportunitySide(
  db: Db,
  userId: string,
  opportunityId: string,
): Promise<Side | null> {
  const { rows } = await db.query(
    `SELECT 1 FROM opportunities o
       JOIN company_members m ON m.company_id = o.company_id AND m.user_id = $1
      WHERE o.id = $2`,
    [userId, opportunityId],
  );
  return rows.length > 0 ? { kind: "opportunity", opportunityId } : null;
}

const sideColumn = (side: Side) =>
  side.kind === "candidate" ? "candidate_id" : "opportunity_id";
const sideId = (side: Side) =>
  side.kind === "candidate" ? side.candidateId : side.opportunityId;

async function findOpenSearch(db: Db, side: Side) {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM roulette_searches WHERE ${sideColumn(side)} = $1 AND status = 'open'`,
    [sideId(side)],
  );
  return rows[0]?.id ?? null;
}

/** Ids that must not be drawn: already drawn in this search, or already pending / accepted with this side. */
async function excludedIds(db: Db, side: Side, searchId: string | null) {
  const other = side.kind === "candidate" ? "opportunity_id" : "candidate_id";
  const { rows } = await db.query<{ id: string }>(
    `SELECT selected_entity_id AS id FROM roulette_spins WHERE search_id = $1
     UNION
     SELECT ${other} FROM introduction_requests
      WHERE ${sideColumn(side)} = $2 AND status IN ('pending', 'accepted')`,
    [searchId, sideId(side)],
  );
  return rows.map((r) => r.id);
}

/** The request this side sent that is still waiting, from any search: at most one exists. */
async function pendingOfSide(db: Db, side: Side) {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM introduction_requests
      WHERE ${sideColumn(side)} = $1 AND initiator_type = $2 AND status = 'pending'`,
    [sideId(side), side.kind === "candidate" ? "candidate" : "employer"],
  );
  return rows[0]?.id ?? null;
}

/** Counter key of the company that owns the spinning opportunity; null for candidates. */
async function companySpinKey(db: Db, side: Side) {
  if (side.kind === "candidate") return null;
  const { rows } = await db.query<{ company_id: string }>(
    "SELECT company_id FROM opportunities WHERE id = $1",
    [side.opportunityId],
  );
  return rows[0] ? `company-spins:${rows[0].company_id}` : null;
}

/** True when the company has used up its spins for the current window. Reads, never counts. */
async function companyOutOfSpins(db: Db, side: Side) {
  const key = await companySpinKey(db, side);
  if (!key) return false;
  const { rows } = await db.query(
    `SELECT 1 FROM app_rate_limits
      WHERE key = $1 AND hits >= $2 AND window_started_at > now() - make_interval(secs => $3)`,
    [key, COMPANY_DAILY_SPINS, DAY_SECONDS],
  );
  return rows.length > 0;
}

const poolFor = (db: Db, side: Side, exclude: string[]) =>
  side.kind === "candidate"
    ? opportunityPool(db, side.candidateId, exclude)
    : candidatePool(db, side.opportunityId, exclude);

/** What the spinner sees before a spin: pool size (for "1 / N") or the request still waiting. */
export async function previewSpin(runTx: RunTx, side: Side) {
  return runTx(async (db) => {
    await expireIntros(db);
    const searchId = await findOpenSearch(db, side);
    const waitingIntroId = await pendingOfSide(db, side);
    const pool = await poolFor(db, side, await excludedIds(db, side, searchId));
    const outOfSpins = await companyOutOfSpins(db, side);
    return { eligibleCount: pool.length, waitingIntroId, outOfSpins };
  });
}

/** Closes the open search, so earlier draws may come up again ("New search"). */
export async function startNewSearch(runTx: RunTx, side: Side) {
  await runTx((db) =>
    db.query(
      `UPDATE roulette_searches SET status = 'closed', closed_at = now()
        WHERE ${sideColumn(side)} = $1 AND status = 'open'`,
      [sideId(side)],
    ),
  );
}

// Serialization failure, deadlock, unique violation: a concurrent spin won; try again on fresh data.
const RETRYABLE = new Set(["40001", "40P01", "23505"]);

/**
 * One spin: fixes the pool, picks an index with `random` (crypto.randomInt by default),
 * stores the spin and sends the introduction request, all in one transaction.
 * The same idempotency key returns the first result instead of spinning again.
 */
export async function spin(
  runTx: RunTx,
  input: {
    side: Side;
    actorUserId: string;
    idempotencyKey: string;
    random?: (max: number) => number;
  },
): Promise<SpinResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runTx((db) => spinOnce(db, input));
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (attempt >= 3 || !code || !RETRYABLE.has(code)) throw error;
    }
  }
}

async function spinOnce(
  db: Db,
  {
    side,
    actorUserId,
    idempotencyKey,
    random = (max: number) => randomInt(0, max),
  }: Parameters<typeof spin>[1],
): Promise<SpinResult> {
  await expireIntros(db);

  let searchId = await findOpenSearch(db, side);
  if (!searchId) {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO roulette_searches (actor_user_id, direction, ${sideColumn(side)}, rules_version)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [
        actorUserId,
        side.kind === "candidate"
          ? "candidate_to_opportunity"
          : "employer_to_candidate",
        sideId(side),
        RULES_VERSION,
      ],
    );
    searchId = rows[0]?.id as string; // INSERT … RETURNING always returns the row
  }
  // Spins of one search run one at a time.
  await db.query("SELECT 1 FROM roulette_searches WHERE id = $1 FOR UPDATE", [
    searchId,
  ]);

  const repeat = await db.query<{
    spin_id: string;
    intro_id: string;
    eligible_count: number;
    selected_index: number;
    selected_entity_id: string;
  }>(
    `SELECT s.id AS spin_id, i.id AS intro_id, s.eligible_count, s.selected_index, s.selected_entity_id
       FROM roulette_spins s JOIN introduction_requests i ON i.spin_id = s.id
      WHERE s.search_id = $1 AND s.idempotency_key = $2`,
    [searchId, idempotencyKey],
  );
  const done = repeat.rows[0];
  if (done) {
    return {
      kind: "spun",
      spinId: done.spin_id,
      introId: done.intro_id,
      eligibleCount: done.eligible_count,
      selectedIndex: done.selected_index,
      entityId: done.selected_entity_id,
    };
  }

  const waiting = await pendingOfSide(db, side);
  if (waiting) return { kind: "waiting", introId: waiting };

  const pool = await poolFor(db, side, await excludedIds(db, side, searchId));
  if (pool.length === 0) return { kind: "empty" };

  // Counted in this transaction: a rolled-back spin does not use one up. Concurrent spins of
  // one company update the same counter row, so the loser retries on fresh data.
  const companyKey = await companySpinKey(db, side);
  if (
    companyKey &&
    !(await hit(db, companyKey, COMPANY_DAILY_SPINS, DAY_SECONDS))
  )
    return { kind: "limit" };

  const selectedIndex = random(pool.length);
  const entityId = pool[selectedIndex];
  if (!entityId) throw new Error("random index outside the pool");

  const candidateId = side.kind === "candidate" ? side.candidateId : entityId;
  const opportunityId =
    side.kind === "opportunity" ? side.opportunityId : entityId;
  // Lock both rows: a concurrent change of visibility or status fails this
  // transaction instead of sending a request the other side has just switched off.
  await db.query("SELECT 1 FROM candidate_profiles WHERE id = $1 FOR SHARE", [
    candidateId,
  ]);
  await db.query("SELECT 1 FROM opportunities WHERE id = $1 FOR SHARE", [
    opportunityId,
  ]);

  const { rows: spinRows } = await db.query<{ id: string }>(
    `INSERT INTO roulette_spins (search_id, spin_number, idempotency_key, eligible_count,
       selected_index, selected_entity_id, pool_hash, random_source)
     VALUES ($1, (SELECT coalesce(max(spin_number), 0) + 1 FROM roulette_spins WHERE search_id = $1),
       $2, $3, $4, $5, $6, 'node_crypto_v1')
     RETURNING id`,
    [
      searchId,
      idempotencyKey,
      pool.length,
      selectedIndex,
      entityId,
      poolHash(pool),
    ],
  );
  const spinId = spinRows[0]?.id as string;
  const { rows: introRows } = await db.query<{ id: string }>(
    `INSERT INTO introduction_requests (spin_id, opportunity_id, candidate_id, initiator_type,
       initiator_user_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + $6::interval)
     RETURNING id`,
    [
      spinId,
      opportunityId,
      candidateId,
      side.kind === "candidate" ? "candidate" : "employer",
      actorUserId,
      INTRO_TTL,
    ],
  );
  return {
    kind: "spun",
    spinId,
    introId: introRows[0]?.id as string,
    eligibleCount: pool.length,
    selectedIndex,
    entityId,
  };
}

export type IntroAction = "accept" | "decline" | "not_a_fit";

/**
 * Answers a request. Only the receiving side may accept or decline a pending request;
 * either side may mark an accepted one as "not a fit".
 */
export async function respondToIntro(
  runTx: RunTx,
  input: { introId: string; userId: string; action: IntroAction },
): Promise<"ok" | "not_found" | "not_allowed"> {
  return runTx(async (db) => {
    await expireIntros(db);
    const { rows } = await db.query<{
      status: string;
      initiator_type: "candidate" | "employer";
      is_candidate: boolean;
      is_employer: boolean;
    }>(
      `SELECT i.status, i.initiator_type,
              c.user_id = $2 AS is_candidate,
              EXISTS (SELECT 1 FROM company_members m
                       WHERE m.company_id = o.company_id AND m.user_id = $2) AS is_employer
         FROM introduction_requests i
         JOIN candidate_profiles c ON c.id = i.candidate_id
         JOIN opportunities o ON o.id = i.opportunity_id
        WHERE i.id = $1
        FOR UPDATE OF i`,
      [input.introId, input.userId],
    );
    const intro = rows[0];
    if (!intro || !(intro.is_candidate || intro.is_employer))
      return "not_found";

    const isRecipient =
      intro.initiator_type === "candidate"
        ? intro.is_employer
        : intro.is_candidate;
    if (input.action === "not_a_fit") {
      if (intro.status !== "accepted") return "not_allowed";
      await db.query(
        "UPDATE introduction_requests SET status = 'not_a_fit' WHERE id = $1",
        [input.introId],
      );
      return "ok";
    }
    if (intro.status !== "pending" || !isRecipient) return "not_allowed";
    await db.query(
      `UPDATE introduction_requests
          SET status = $2, responded_at = now(), responder_user_id = $3
        WHERE id = $1`,
      [
        input.introId,
        input.action === "accept" ? "accepted" : "declined",
        input.userId,
      ],
    );
    return "ok";
  });
}
