-- One pending request per spinning side, across searches: "New search" must not let a
-- candidate (or an opportunity) send a second request while the first is still waiting.
-- Only requests the side itself sent count: requests it receives never block its own spin.
-- spin() checks this first; the indexes are the guarantee under concurrency (23505 -> retry).
CREATE UNIQUE INDEX introduction_requests_one_pending_per_candidate
  ON introduction_requests (candidate_id)
  WHERE status = 'pending' AND initiator_type = 'candidate';

CREATE UNIQUE INDEX introduction_requests_one_pending_per_opportunity
  ON introduction_requests (opportunity_id)
  WHERE status = 'pending' AND initiator_type = 'employer';
