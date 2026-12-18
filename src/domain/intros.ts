// Introductions as one user sees them: both directions, both roles.
// Contacts come out of SQL only for accepted requests.
// No "server-only": integration tests import this module with their own database.
import type { PoolClient } from "pg";
import type { Locale } from "../i18n/config.ts";

type Db = Pick<PoolClient, "query">;

// A user's intros are found per side through indexes: as a candidate by candidate_id, as an
// employer by the roles of their companies. A single "c.user_id = $1 OR member" condition
// can't use an index and reads every introduction.
const MY_CANDIDATES = "SELECT id FROM candidate_profiles WHERE user_id = $1";
const MY_ROLES = `SELECT o.id FROM opportunities o
  JOIN company_members m ON m.company_id = o.company_id WHERE m.user_id = $1`;

/** The user is the receiving side: the candidate of an employer request, or a member of the company of a candidate request. */
const RECEIVER = `(
  (i.initiator_type = 'employer' AND i.candidate_id IN (${MY_CANDIDATES}))
  OR (i.initiator_type = 'candidate' AND i.opportunity_id IN (${MY_ROLES})))`;

const label = (alias: string) =>
  `coalesce(${alias}.labels ->> $2, ${alias}.labels ->> 'en')`;

/** Contacts are shared once accepted, and taken back if either side blocks the other. */
const SHARED = `i.status = 'accepted' AND NOT EXISTS (
  SELECT 1 FROM blocks b WHERE b.company_id = o.company_id AND b.candidate_id = c.id)`;

export async function loadIntros(db: Db, userId: string, locale: Locale) {
  const { rows } = await db.query<{
    id: string;
    status: "pending" | "accepted" | "declined" | "expired" | "not_a_fit";
    initiator_type: "candidate" | "employer";
    as_candidate: boolean;
    received: boolean;
    created_at: Date;
    expires_at: Date;
    company_name: string;
    company_website: string | null;
    profession: string;
    opportunity_salary_min: string | null;
    opportunity_salary_max: string | null;
    mode_codes: string[];
    country: string;
    city: string | null;
    experience_years: string | null;
    candidate_salary_min: string | null;
    candidate_email: string | null;
    candidate_linkedin: string | null;
    candidate_website: string | null;
    employer_email: string | null;
    blocked: boolean;
  }>(
    `SELECT i.id, i.status, i.initiator_type, i.created_at, i.expires_at,
            c.user_id = $1 AS as_candidate,
            ${RECEIVER} AS received,
            co.name AS company_name, co.website_url AS company_website,
            ${label("pr")} AS profession,
            o.salary_min_amount AS opportunity_salary_min, o.salary_max_amount AS opportunity_salary_max,
            ARRAY(SELECT wm.code FROM opportunity_workplace_options opt
                    JOIN workplace_modes wm ON wm.id = opt.workplace_mode_id
                   WHERE opt.opportunity_id = o.id ORDER BY wm.sort_order) AS mode_codes,
            ${label("cc")} AS country, ${label("ci")} AS city,
            c.experience_years, c.salary_min_amount AS candidate_salary_min,
            CASE WHEN ${SHARED} THEN cu.email END AS candidate_email,
            CASE WHEN ${SHARED} THEN c.linkedin_url END AS candidate_linkedin,
            CASE WHEN ${SHARED} THEN c.website_url END AS candidate_website,
            CASE WHEN ${SHARED} THEN eu.email END AS employer_email,
            EXISTS (SELECT 1 FROM blocks b
                     WHERE b.company_id = o.company_id AND b.candidate_id = c.id
                       AND b.blocked_by = CASE WHEN c.user_id = $1 THEN 'candidate' ELSE 'company' END
                   ) AS blocked
       FROM introduction_requests i
       JOIN candidate_profiles c ON c.id = i.candidate_id
       JOIN users cu ON cu.id = c.user_id
       JOIN opportunities o ON o.id = i.opportunity_id
       JOIN companies co ON co.id = o.company_id
       JOIN professions pr ON pr.id = o.profession_id
       JOIN geo_areas cc ON cc.id = c.country_id
       LEFT JOIN geo_areas ci ON ci.id = c.city_id
       LEFT JOIN users eu ON eu.id = CASE WHEN i.initiator_type = 'employer'
                                          THEN i.initiator_user_id ELSE i.responder_user_id END
      WHERE i.id IN (
              SELECT id FROM introduction_requests WHERE candidate_id IN (${MY_CANDIDATES})
              UNION
              SELECT id FROM introduction_requests WHERE opportunity_id IN (${MY_ROLES}))
      ORDER BY i.created_at DESC
      LIMIT 100`,
    [userId, locale],
  );
  return rows;
}

export type IntroRow = Awaited<ReturnType<typeof loadIntros>>[number];

/** Pending requests the user has to answer and has not opened yet (in-app badge). */
export async function countUnseenIntros(db: Db, userId: string) {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n
       FROM introduction_requests i
      WHERE i.status = 'pending' AND i.expires_at > now() AND i.seen_at IS NULL
        AND ${RECEIVER}`,
    [userId],
  );
  return rows[0]?.n as number; // count(*) always returns one row
}

/** Marks the waiting requests the user receives as seen (only waiting ones feed the badge). */
export async function markIntrosSeen(db: Db, userId: string) {
  await db.query(
    `UPDATE introduction_requests i SET seen_at = now()
      WHERE i.status = 'pending' AND i.seen_at IS NULL AND ${RECEIVER}`,
    [userId],
  );
}
