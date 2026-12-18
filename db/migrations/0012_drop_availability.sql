-- Matching rules v3: "Can start now" is gone. It hid a candidate from every pool while
-- reading like a note for the employer; the details are for the two sides to settle once
-- they match. The view no longer reads the column, then the column goes.
CREATE OR REPLACE VIEW eligible_pairs AS
SELECT c.id AS candidate_id, o.id AS opportunity_id, c.profession_id
  FROM candidate_profiles c
  JOIN opportunities o ON o.profession_id = c.profession_id
  JOIN companies co ON co.id = o.company_id
 WHERE c.is_active
   AND c.open_to_intros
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

-- The two pool indexes (0005) filter on the column: rebuild them without it.
DROP INDEX idx_candidate_pool_profession_country;
DROP INDEX idx_candidate_pool_city;
ALTER TABLE candidate_profiles DROP COLUMN availability_status;
CREATE INDEX idx_candidate_pool_profession_country
  ON candidate_profiles (profession_id, country_id, id)
  WHERE is_active AND open_to_intros;
CREATE INDEX idx_candidate_pool_city
  ON candidate_profiles (city_id, id)
  WHERE city_id IS NOT NULL AND is_active AND open_to_intros;
