import "server-only";
import { getPool, withTransaction } from "@/shared/db/pool.ts";
import type { CandidateInput } from "./candidate-form.ts";
import { linkedinHandle } from "./form-values.ts";

export async function loadCandidate(userId: string) {
  const { rows } = await getPool().query<{
    profession_id: string;
    country_id: string;
    city_id: string | null;
    salary_min_amount: string | null;
    include_undisclosed_salary: boolean;
    experience_years: string | null;
    linkedin_url: string | null;
    website_url: string | null;
    open_to_intros: boolean;
    availability_status: "available" | "unavailable";
    mode_ids: string[];
  }>(
    `SELECT p.profession_id, p.country_id, p.city_id, p.salary_min_amount, p.include_undisclosed_salary,
            p.experience_years, p.linkedin_url, p.website_url, p.open_to_intros, p.availability_status,
            coalesce(array_agg(w.workplace_mode_id) FILTER (WHERE w.workplace_mode_id IS NOT NULL), '{}') AS mode_ids
       FROM candidate_profiles p
       LEFT JOIN candidate_workplace_preferences w ON w.candidate_id = p.id
      WHERE p.user_id = $1
      GROUP BY p.id`,
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    profession: row.profession_id,
    country: row.country_id,
    city: row.city_id ?? "",
    modes: row.mode_ids,
    salary:
      row.salary_min_amount === null
        ? ""
        : String(Number(row.salary_min_amount)),
    includeUndisclosed: row.include_undisclosed_salary,
    experience:
      row.experience_years === null ? "" : String(Number(row.experience_years)),
    linkedin: linkedinHandle(row.linkedin_url),
    website: row.website_url ?? "",
    openToIntros: row.open_to_intros,
    available: row.availability_status === "available",
  };
}

export type CandidateValues = NonNullable<
  Awaited<ReturnType<typeof loadCandidate>>
>;

export async function saveCandidate(userId: string, input: CandidateInput) {
  await withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO candidate_profiles AS p (
         user_id, profession_id, country_id, city_id, experience_years,
         salary_min_amount, salary_currency_id, salary_period_id, include_undisclosed_salary,
         linkedin_url, website_url, open_to_intros, availability_status)
       VALUES ($1, $2, $3, $4, $5, $6::numeric,
         CASE WHEN $6::numeric IS NULL THEN NULL ELSE (SELECT id FROM salary_currencies WHERE code = 'USD') END,
         CASE WHEN $6::numeric IS NULL THEN NULL ELSE (SELECT id FROM salary_periods WHERE code = 'monthly') END,
         $7, $8, $9, $10, $11)
       ON CONFLICT (user_id) DO UPDATE SET
         profession_id = EXCLUDED.profession_id, country_id = EXCLUDED.country_id, city_id = EXCLUDED.city_id,
         experience_years = EXCLUDED.experience_years, salary_min_amount = EXCLUDED.salary_min_amount,
         salary_currency_id = EXCLUDED.salary_currency_id, salary_period_id = EXCLUDED.salary_period_id,
         include_undisclosed_salary = EXCLUDED.include_undisclosed_salary, linkedin_url = EXCLUDED.linkedin_url,
         website_url = EXCLUDED.website_url, open_to_intros = EXCLUDED.open_to_intros,
         availability_status = EXCLUDED.availability_status
       RETURNING id`,
      [
        userId,
        input.professionId,
        input.countryId,
        input.cityId,
        input.experienceYears,
        input.salaryMin,
        input.includeUndisclosedSalary,
        input.linkedinUrl,
        input.websiteUrl,
        input.openToIntros,
        input.available ? "available" : "unavailable",
      ],
    );
    const candidateId = rows[0]?.id;
    await client.query(
      "DELETE FROM candidate_workplace_preferences WHERE candidate_id = $1",
      [candidateId],
    );
    await client.query(
      `INSERT INTO candidate_workplace_preferences (candidate_id, workplace_mode_id)
       SELECT $1, unnest($2::uuid[])`,
      [candidateId, input.modeIds],
    );
  });
}
