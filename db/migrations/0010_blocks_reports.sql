-- Block and report (brief §16). A block always covers a candidate and a whole company:
-- a candidate blocks the company, a company blocks the candidate for all its roles.
CREATE TABLE blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES candidate_profiles (id) ON DELETE CASCADE,
  blocked_by text NOT NULL CHECK (blocked_by IN ('candidate', 'company')),
  created_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, candidate_id, blocked_by)
);
CREATE INDEX idx_blocks_candidate ON blocks (candidate_id);

-- A report also blocks the pair. Enough open reports from different users suspend the target
-- until someone reviews them by hand (no admin UI in v1).
CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('company', 'candidate')),
  company_id uuid REFERENCES companies (id) ON DELETE CASCADE,
  candidate_id uuid REFERENCES candidate_profiles (id) ON DELETE CASCADE,
  intro_id uuid REFERENCES introduction_requests (id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('spam', 'fake', 'abusive', 'other')),
  details text CHECK (length(details) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (target_type = 'company' AND company_id IS NOT NULL AND candidate_id IS NULL)
    OR (target_type = 'candidate' AND candidate_id IS NOT NULL AND company_id IS NULL)
  )
);
-- one report per user per target
CREATE UNIQUE INDEX uniq_reports_company ON reports (reporter_user_id, company_id)
  WHERE target_type = 'company';
CREATE UNIQUE INDEX uniq_reports_candidate ON reports (reporter_user_id, candidate_id)
  WHERE target_type = 'candidate';
CREATE INDEX idx_reports_open ON reports (status) WHERE status = 'open';

-- Set by reports, cleared by a manual review. Separate from is_active / status, which their
-- owners control, so a suspended side can't switch itself back on.
ALTER TABLE candidate_profiles ADD COLUMN suspended_at timestamptz;
ALTER TABLE companies ADD COLUMN suspended_at timestamptz;

-- Matching rules v2: same as v1 plus suspensions and blocks.
CREATE OR REPLACE VIEW eligible_pairs AS
SELECT c.id AS candidate_id, o.id AS opportunity_id
  FROM candidate_profiles c
  JOIN opportunities o ON o.profession_id = c.profession_id
  JOIN companies co ON co.id = o.company_id
 WHERE c.is_active
   AND c.open_to_intros
   AND c.availability_status = 'available'
   AND c.suspended_at IS NULL
   AND o.status = 'active'
   AND (o.expires_at IS NULL OR o.expires_at > now())
   AND co.status = 'active'
   AND co.suspended_at IS NULL
   -- either side blocked the other
   AND NOT EXISTS (
     SELECT 1 FROM blocks b WHERE b.company_id = co.id AND b.candidate_id = c.id)
   -- nobody draws themselves: a candidate never lands in a pool of their own company
   AND NOT EXISTS (
     SELECT 1 FROM company_members m
      WHERE m.company_id = o.company_id AND m.user_id = c.user_id)
   -- salary: only a known minimum above a known budget maximum (same currency and period) excludes;
   -- the budget minimum never excludes, a missing value is "unknown", not a mismatch
   AND NOT coalesce(
     c.salary_min_amount > o.salary_max_amount
       AND c.salary_currency_id = o.salary_currency_id
       AND c.salary_period_id = o.salary_period_id,
     false)
   -- a fully undisclosed budget is kept unless the candidate opted out
   AND (c.include_undisclosed_salary
        OR o.salary_min_amount IS NOT NULL
        OR o.salary_max_amount IS NOT NULL)
   -- workplace and geography: some option of the opportunity that the candidate accepts and can reach
   AND EXISTS (
     SELECT 1
       FROM opportunity_workplace_options opt
       JOIN workplace_modes wm ON wm.id = opt.workplace_mode_id
       JOIN candidate_workplace_preferences pref
         ON pref.candidate_id = c.id AND pref.workplace_mode_id = opt.workplace_mode_id
      WHERE opt.opportunity_id = o.id
        AND CASE
          WHEN wm.code = 'worldwide_remote' THEN true
          -- allowed countries/regions must cover the candidate's country
          WHEN wm.code = 'location_restricted_remote' THEN EXISTS (
            SELECT 1
              FROM opportunity_workplace_areas a
              JOIN geo_area_countries gc ON gc.area_id = a.geo_area_id
             WHERE a.workplace_option_id = opt.id AND gc.country_id = c.country_id)
          -- an office must be in the candidate's city
          WHEN wm.code IN ('hybrid', 'on_site') THEN EXISTS (
            SELECT 1
              FROM opportunity_workplace_areas a
             WHERE a.workplace_option_id = opt.id AND a.geo_area_id = c.city_id)
          ELSE false
        END);
