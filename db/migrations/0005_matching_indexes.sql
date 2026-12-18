-- Matching indexes (brief §18), adapted to the actual schema.
-- Introduction indexes come with the introduction tables (Phase 3).

-- Candidate pool: equality on profession + country, only candidates who can be drawn.
CREATE INDEX idx_candidate_pool_profession_country
  ON candidate_profiles (profession_id, country_id, id)
  WHERE is_active AND open_to_intros AND availability_status = 'available';

-- Hybrid / on-site matching by city (brief's candidate_preferred_geo_areas is a single city_id here).
CREATE INDEX idx_candidate_pool_city
  ON candidate_profiles (city_id, id)
  WHERE city_id IS NOT NULL AND is_active AND open_to_intros AND availability_status = 'available';

CREATE INDEX idx_candidate_workplace_mode
  ON candidate_workplace_preferences (workplace_mode_id, candidate_id);

-- Opportunity pool.
CREATE INDEX idx_active_opportunities_profession
  ON opportunities (profession_id, id)
  WHERE status = 'active';

CREATE INDEX idx_opportunity_workplace_mode
  ON opportunity_workplace_options (workplace_mode_id, opportunity_id);

CREATE INDEX idx_opportunity_workplace_geo
  ON opportunity_workplace_areas (geo_area_id, workplace_option_id);
