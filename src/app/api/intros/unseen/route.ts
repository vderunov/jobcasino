import { countUnseenIntros } from "@/domain/intros.ts";
import { getSession } from "@/shared/auth/session.ts";
import { getPool } from "@/shared/db/pool.ts";

/**
 * Unseen introduction requests of the signed-in user, for the header badge.
 * Called only when the user comes back to the tab: no timers, so Neon can sleep.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ count: 0 }, { status: 401 });
  const count = await countUnseenIntros(getPool(), session.user.id);
  return Response.json(
    { count },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
