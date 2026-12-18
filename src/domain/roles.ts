import "server-only";
import { getPool } from "@/shared/db/pool.ts";
import { countUnseenIntros } from "./intros.ts";

/** Which sides of the roulette the user has set up. */
export async function loadRoles(userId: string) {
  const { rows } = await getPool().query<{
    candidate: boolean;
    employer: boolean;
  }>(
    `SELECT EXISTS (SELECT 1 FROM candidate_profiles WHERE user_id = $1) AS candidate,
            EXISTS (SELECT 1 FROM company_members WHERE user_id = $1) AS employer`,
    [userId],
  );
  // A SELECT without FROM always returns exactly one row.
  return rows[0] as { candidate: boolean; employer: boolean };
}

/** Header data: where "Spin" and "Profile" lead for this user, and unseen requests (badge). */
export async function loadNav(userId: string) {
  const [roles, unseen] = await Promise.all([
    loadRoles(userId),
    countUnseenIntros(getPool(), userId),
  ]);
  return { ...roles, unseen };
}
