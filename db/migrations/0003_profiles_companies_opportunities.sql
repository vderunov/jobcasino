-- Candidates, companies and opportunities (brief §5–§7, §17.3–§17.5).
-- No name, age, gender, photo or tech stack is stored for candidates.

CREATE TABLE candidate_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  profession_id uuid NOT NULL REFERENCES professions (id),
  country_id uuid NOT NULL REFERENCES geo_areas (id),
  -- required by the app only when Hybrid / On-site is accepted
  city_id uuid REFERENCES geo_areas (id),
  -- informational only: never used for matching, ranking or probability
  experience_years numeric(4, 1) CHECK (experience_years BETWEEN 0 AND 60),
  salary_min_amount numeric(12, 2) CHECK (salary_min_amount >= 0),
  salary_currency_id uuid REFERENCES salary_currencies (id),
  salary_period_id uuid REFERENCES salary_periods (id),
  include_undisclosed_salary boolean NOT NULL DEFAULT true,
  linkedin_url text,
  website_url text,
  is_active boolean NOT NULL DEFAULT true,
  open_to_intros boolean NOT NULL DEFAULT false,
  availability_status text NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'unavailable')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (salary_min_amount IS NULL OR (salary_currency_id IS NOT NULL AND salary_period_id IS NOT NULL))
);
CREATE TRIGGER candidate_profiles_updated_at BEFORE UPDATE ON candidate_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE candidate_workplace_preferences (
  candidate_id uuid NOT NULL REFERENCES candidate_profiles (id) ON DELETE CASCADE,
  workplace_mode_id uuid NOT NULL REFERENCES workplace_modes (id),
  PRIMARY KEY (candidate_id, workplace_mode_id)
);

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  website_url text,
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'verified')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_by_user_id uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER companies_updated_at BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE company_members (
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'recruiter')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
CREATE INDEX company_members_user_idx ON company_members (user_id);

-- One opportunity = one roulette ticket, independent of other opportunities of the same company.
CREATE TABLE opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  created_by_user_id uuid NOT NULL REFERENCES users (id),
  profession_id uuid NOT NULL REFERENCES professions (id),
  salary_min_amount numeric(12, 2) CHECK (salary_min_amount >= 0),
  salary_max_amount numeric(12, 2) CHECK (salary_max_amount >= 0),
  salary_currency_id uuid REFERENCES salary_currencies (id),
  salary_period_id uuid REFERENCES salary_periods (id),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused', 'closed', 'expired')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (salary_min_amount IS NULL OR salary_max_amount IS NULL OR salary_min_amount <= salary_max_amount),
  CHECK (
    (salary_min_amount IS NULL AND salary_max_amount IS NULL)
    OR (salary_currency_id IS NOT NULL AND salary_period_id IS NOT NULL)
  )
);
CREATE INDEX opportunities_company_idx ON opportunities (company_id);
CREATE TRIGGER opportunities_updated_at BEFORE UPDATE ON opportunities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE opportunity_workplace_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities (id) ON DELETE CASCADE,
  workplace_mode_id uuid NOT NULL REFERENCES workplace_modes (id),
  UNIQUE (opportunity_id, workplace_mode_id)
);

-- Worldwide Remote: no rows. Location-restricted Remote: allowed countries/regions.
-- Hybrid / On-site: office cities.
CREATE TABLE opportunity_workplace_areas (
  workplace_option_id uuid NOT NULL REFERENCES opportunity_workplace_options (id) ON DELETE CASCADE,
  geo_area_id uuid NOT NULL REFERENCES geo_areas (id),
  PRIMARY KEY (workplace_option_id, geo_area_id)
);
