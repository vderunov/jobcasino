-- Roulette and introductions (brief §11, §12, §17.6).
-- A search is a series of spins with one target; each spin draws one entity
-- with crypto.randomInt and immediately sends an introduction request.

CREATE TABLE roulette_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  direction text NOT NULL
    CHECK (direction IN ('candidate_to_opportunity', 'employer_to_candidate')),
  -- the side that spins: a candidate profile, or an opportunity of the employer
  candidate_id uuid REFERENCES candidate_profiles (id) ON DELETE CASCADE,
  opportunity_id uuid REFERENCES opportunities (id) ON DELETE CASCADE,
  rules_version integer NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CHECK (
    (direction = 'candidate_to_opportunity' AND candidate_id IS NOT NULL AND opportunity_id IS NULL)
    OR (direction = 'employer_to_candidate' AND opportunity_id IS NOT NULL AND candidate_id IS NULL)
  )
);
-- At most one open search per spinning side; "New search" closes the old one.
CREATE UNIQUE INDEX roulette_searches_open_candidate
  ON roulette_searches (candidate_id) WHERE status = 'open';
CREATE UNIQUE INDEX roulette_searches_open_opportunity
  ON roulette_searches (opportunity_id) WHERE status = 'open';

CREATE TABLE roulette_spins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  search_id uuid NOT NULL REFERENCES roulette_searches (id) ON DELETE CASCADE,
  spin_number integer NOT NULL CHECK (spin_number > 0),
  -- one user action = one spin, even if the request is sent twice
  idempotency_key uuid NOT NULL,
  eligible_count integer NOT NULL CHECK (eligible_count > 0),
  selected_index integer NOT NULL CHECK (selected_index >= 0 AND selected_index < eligible_count),
  selected_entity_id uuid NOT NULL,
  -- sha256 over the rules version and the sorted pool ids (no personal data)
  pool_hash text NOT NULL,
  random_source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (search_id, spin_number),
  UNIQUE (search_id, idempotency_key)
);

CREATE TABLE introduction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  spin_id uuid UNIQUE REFERENCES roulette_spins (id) ON DELETE SET NULL,
  opportunity_id uuid NOT NULL REFERENCES opportunities (id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES candidate_profiles (id) ON DELETE CASCADE,
  initiator_type text NOT NULL CHECK (initiator_type IN ('candidate', 'employer')),
  initiator_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- set on accept / decline: for employer-side answers, the member who answered
  responder_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'not_a_fit')),
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  -- when the receiving side first opened it (in-app badge)
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER introduction_requests_updated_at BEFORE UPDATE ON introduction_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- A pair never has two pending requests at once (brief §19.7).
CREATE UNIQUE INDEX introduction_requests_one_pending_pair
  ON introduction_requests (opportunity_id, candidate_id) WHERE status = 'pending';
CREATE INDEX idx_intros_candidate_status ON introduction_requests (candidate_id, status);
CREATE INDEX idx_intros_opportunity_status ON introduction_requests (opportunity_id, status);
-- Lazy expiry: pending requests past expires_at are flipped to 'expired' on access.
CREATE INDEX idx_intros_pending_expiry ON introduction_requests (expires_at) WHERE status = 'pending';
