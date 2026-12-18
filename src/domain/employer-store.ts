import "server-only";
import type { Locale } from "@/i18n/config.ts";
import { getPool, withTransaction } from "@/shared/db/pool.ts";
import type { OpportunityInput, OpportunityStatus } from "./employer-form.ts";

const OPPORTUNITY_TTL = "60 days";

/** v1: one company per user (schema already allows teams via company_members). */
export async function loadCompany(userId: string) {
  const { rows } = await getPool().query<{
    id: string;
    name: string;
    website_url: string | null;
    verification_status: "unverified" | "verified";
  }>(
    `SELECT c.id, c.name, c.website_url, c.verification_status
       FROM company_members m JOIN companies c ON c.id = m.company_id
      WHERE m.user_id = $1 AND c.status = 'active'
      ORDER BY m.created_at LIMIT 1`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function createCompany(
  userId: string,
  input: { name: string; websiteUrl: string | null },
): Promise<"created" | "exists"> {
  return withTransaction(async (client) => {
    // Serialize per user so a double submit cannot create two companies.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `company:${userId}`,
    ]);
    const existing = await client.query(
      "SELECT 1 FROM company_members WHERE user_id = $1",
      [userId],
    );
    if (existing.rowCount) return "exists";
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO companies (name, website_url, created_by_user_id) VALUES ($1, $2, $3) RETURNING id",
      [input.name, input.websiteUrl, userId],
    );
    await client.query(
      "INSERT INTO company_members (company_id, user_id, role) VALUES ($1, $2, 'owner')",
      [rows[0]?.id, userId],
    );
    return "created";
  });
}

/**
 * Renames the company or changes its site. "Verified" vouched for the old name and site, so a
 * change to either drops it until someone checks again. Owners and admins only.
 */
export async function updateCompany(
  companyId: string,
  userId: string,
  input: { name: string; websiteUrl: string | null },
) {
  await getPool().query(
    `UPDATE companies c
        SET name = $3,
            website_url = $4,
            verification_status = CASE
              WHEN c.name IS DISTINCT FROM $3 OR c.website_url IS DISTINCT FROM $4
                THEN 'unverified'
              ELSE c.verification_status
            END
      WHERE c.id = $1
        AND EXISTS (SELECT 1 FROM company_members m
                     WHERE m.company_id = c.id AND m.user_id = $2
                       AND m.role IN ('owner', 'admin'))`,
    [companyId, userId, input.name, input.websiteUrl],
  );
}

export async function listOpportunities(companyId: string, locale: Locale) {
  const { rows } = await getPool().query<{
    id: string;
    profession: string;
    modes: string[];
    salary_min_amount: string | null;
    salary_max_amount: string | null;
    status: OpportunityStatus | "expired";
    expires_at: Date | null;
  }>(
    `SELECT o.id, coalesce(p.labels->>$2, p.labels->>'en') AS profession,
            coalesce(array_agg(coalesce(m.labels->>$2, m.labels->>'en') ORDER BY m.sort_order)
              FILTER (WHERE m.id IS NOT NULL), '{}') AS modes,
            o.salary_min_amount, o.salary_max_amount, o.status, o.expires_at
       FROM opportunities o
       JOIN professions p ON p.id = o.profession_id
       LEFT JOIN opportunity_workplace_options w ON w.opportunity_id = o.id
       LEFT JOIN workplace_modes m ON m.id = w.workplace_mode_id
      WHERE o.company_id = $1
      GROUP BY o.id, p.labels
      ORDER BY o.created_at DESC`,
    [companyId, locale],
  );
  return rows;
}

export async function loadOpportunity(
  companyId: string,
  opportunityId: string,
) {
  const { rows } = await getPool().query<{
    profession_id: string;
    salary_min_amount: string | null;
    salary_max_amount: string | null;
    status: OpportunityStatus | "expired";
    mode_ids: string[];
    area_ids: string[];
    office_ids: string[];
  }>(
    // Cities are office locations (hybrid / on-site); countries and regions are remote restrictions.
    `SELECT o.profession_id, o.salary_min_amount, o.salary_max_amount, o.status,
            coalesce(array_agg(DISTINCT w.workplace_mode_id) FILTER (WHERE w.id IS NOT NULL), '{}') AS mode_ids,
            coalesce(array_agg(DISTINCT g.id) FILTER (WHERE g.type IN ('country', 'region')), '{}') AS area_ids,
            coalesce(array_agg(DISTINCT g.id) FILTER (WHERE g.type = 'city'), '{}') AS office_ids
       FROM opportunities o
       LEFT JOIN opportunity_workplace_options w ON w.opportunity_id = o.id
       LEFT JOIN opportunity_workplace_areas a ON a.workplace_option_id = w.id
       LEFT JOIN geo_areas g ON g.id = a.geo_area_id
      WHERE o.company_id = $1 AND o.id = $2
      GROUP BY o.id`,
    [companyId, opportunityId],
  );
  const row = rows[0];
  if (!row) return null;
  const money = (value: string | null) =>
    value === null ? "" : String(Number(value));
  return {
    profession: row.profession_id,
    modes: row.mode_ids,
    areas: row.area_ids,
    offices: row.office_ids,
    salaryMin: money(row.salary_min_amount),
    salaryMax: money(row.salary_max_amount),
    status: row.status === "expired" ? "draft" : row.status,
  };
}

export type OpportunityValues = NonNullable<
  Awaited<ReturnType<typeof loadOpportunity>>
>;

/** Roles one company may have live at once. */
export const MAX_ACTIVE_ROLES = 5; // also in form.errors.tooManyActive copy

/** Creates (id = null) or updates an opportunity of the company. */
export async function saveOpportunity(
  companyId: string,
  userId: string,
  opportunityId: string | null,
  input: OpportunityInput,
  modeCodes: Map<string, string>,
) {
  return withTransaction(async (client) => {
    // One save per company at a time, so two parallel saves can't both pass the limit.
    await client.query("SELECT 1 FROM companies WHERE id = $1 FOR UPDATE", [
      companyId,
    ]);
    if (input.status === "active") {
      const { rows } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM opportunities
          WHERE company_id = $1 AND status = 'active' AND expires_at > now()
            AND id IS DISTINCT FROM $2`,
        [companyId, opportunityId],
      );
      // count(*) always returns one row.
      if (Number(rows[0]?.n) >= MAX_ACTIVE_ROLES) return "tooManyActive";
    }
    const salaryKnown = input.salaryMin !== null || input.salaryMax !== null;
    const params = [
      input.professionId,
      input.salaryMin,
      input.salaryMax,
      salaryKnown,
      input.status,
    ];
    const currency =
      "CASE WHEN $4 THEN (SELECT id FROM salary_currencies WHERE code = 'USD') END";
    const period =
      "CASE WHEN $4 THEN (SELECT id FROM salary_periods WHERE code = 'monthly') END";

    let id = opportunityId;
    if (id === null) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO opportunities (profession_id, salary_min_amount, salary_max_amount,
           salary_currency_id, salary_period_id, status, company_id, created_by_user_id, expires_at)
         VALUES ($1, $2, $3, ${currency}, ${period}, $5, $6, $7, now() + interval '${OPPORTUNITY_TTL}')
         RETURNING id`,
        [...params, companyId, userId],
      );
      id = rows[0]?.id as string; // INSERT … RETURNING always returns the row
    } else {
      const { rowCount } = await client.query(
        `UPDATE opportunities SET profession_id = $1, salary_min_amount = $2, salary_max_amount = $3,
           salary_currency_id = ${currency}, salary_period_id = ${period},
           status = $5,
           expires_at = CASE WHEN $5 = 'active' THEN now() + interval '${OPPORTUNITY_TTL}' ELSE expires_at END
         WHERE id = $6 AND company_id = $7`,
        [...params, id, companyId],
      );
      if (!rowCount) return "notFound";
      await client.query(
        "DELETE FROM opportunity_workplace_options WHERE opportunity_id = $1",
        [id],
      );
    }

    for (const modeId of input.modeIds) {
      const code = modeCodes.get(modeId);
      const areas =
        code === "location_restricted_remote"
          ? input.areaIds
          : code === "hybrid" || code === "on_site"
            ? input.officeIds
            : [];
      const { rows } = await client.query<{ id: string }>(
        "INSERT INTO opportunity_workplace_options (opportunity_id, workplace_mode_id) VALUES ($1, $2) RETURNING id",
        [id, modeId],
      );
      if (areas.length > 0) {
        await client.query(
          `INSERT INTO opportunity_workplace_areas (workplace_option_id, geo_area_id)
           SELECT $1, unnest($2::uuid[])`,
          [rows[0]?.id, areas],
        );
      }
    }
    return "ok";
  });
}
