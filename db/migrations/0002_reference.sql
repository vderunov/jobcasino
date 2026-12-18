-- Reference data. Rows are managed by `pnpm db:seed` (upsert by code), not by migrations.
-- Labels are per-locale JSON ({"en": "...", "uk": "..."}): display only, never used in matching.

CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TABLE professions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  labels jsonb NOT NULL CHECK (labels ? 'en'),
  parent_id uuid REFERENCES professions (id),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workplace_modes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  labels jsonb NOT NULL CHECK (labels ? 'en'),
  -- true when the mode is bound to a place (office city or allowed countries)
  requires_area boolean NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE geo_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- countries: ISO 3166-1 alpha-2 ("DE"); regions: "EU"; cities: "DE-BERLIN"
  code text NOT NULL UNIQUE,
  type text NOT NULL CHECK (type IN ('country', 'region', 'city')),
  labels jsonb NOT NULL CHECK (labels ? 'en'),
  -- cities point to their country
  parent_id uuid REFERENCES geo_areas (id),
  is_active boolean NOT NULL DEFAULT true,
  CHECK ((type = 'city') = (parent_id IS NOT NULL))
);
CREATE INDEX geo_areas_type_idx ON geo_areas (type) WHERE is_active;

-- Flattened "area -> countries it covers": a region lists its member countries,
-- a country lists itself. Lets matching avoid walking the tree on every spin.
CREATE TABLE geo_area_countries (
  area_id uuid NOT NULL REFERENCES geo_areas (id) ON DELETE CASCADE,
  country_id uuid NOT NULL REFERENCES geo_areas (id) ON DELETE CASCADE,
  PRIMARY KEY (area_id, country_id)
);
CREATE INDEX geo_area_countries_country_idx ON geo_area_countries (country_id, area_id);

CREATE TABLE salary_currencies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  label text NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE salary_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  labels jsonb NOT NULL CHECK (labels ? 'en'),
  is_active boolean NOT NULL DEFAULT true
);
