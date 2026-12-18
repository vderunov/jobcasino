import "server-only";
import { withTransaction } from "@/shared/db/pool.ts";

/**
 * Deletes a user and everything that is theirs: sessions, candidate profile, intros, spins
 * (their lines leave the public log), blocks and reports. A company goes too when nobody else
 * is in it; otherwise it stays with the others, and so do the roles this user created there.
 */
export async function deleteAccount(userId: string) {
  await withTransaction(async (client) => {
    // Companies only this user can reach.
    await client.query(
      `DELETE FROM companies c
        WHERE (c.created_by_user_id = $1
               OR EXISTS (SELECT 1 FROM company_members m
                           WHERE m.company_id = c.id AND m.user_id = $1))
          AND NOT EXISTS (SELECT 1 FROM company_members m
                           WHERE m.company_id = c.id AND m.user_id <> $1)`,
      [userId],
    );
    // A shared company keeps working: hand what this user created to the next member in line.
    const heir = (company: string) =>
      `(SELECT m.user_id FROM company_members m
         WHERE m.company_id = ${company} AND m.user_id <> $1
         ORDER BY m.role = 'owner' DESC, m.role = 'admin' DESC, m.created_at
         LIMIT 1)`;
    await client.query(
      `UPDATE companies c SET created_by_user_id = ${heir("c.id")}
        WHERE c.created_by_user_id = $1`,
      [userId],
    );
    await client.query(
      `UPDATE opportunities o SET created_by_user_id = ${heir("o.company_id")}
        WHERE o.created_by_user_id = $1`,
      [userId],
    );
    // The rest hangs off the user row (ON DELETE CASCADE / SET NULL).
    await client.query("DELETE FROM users WHERE id = $1", [userId]);
  });
}
