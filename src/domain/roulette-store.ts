import "server-only";
import type { Locale } from "@/i18n/config.ts";
import { getPool, withTransaction } from "@/shared/db/pool.ts";
import { loadIntros } from "./intros.ts";
import { previewSpin, type Side } from "./roulette.ts";

/** Odds and the request still waiting, for the spin screen. */
export async function loadRouletteScreen(
  side: Side,
  userId: string,
  locale: Locale,
) {
  const preview = await previewSpin(
    (fn) => withTransaction(fn, "REPEATABLE READ"),
    side,
  );
  const waitingIntro = preview.waitingIntroId
    ? (await loadIntros(getPool(), userId, locale)).find(
        (intro) => intro.id === preview.waitingIntroId,
      )
    : undefined;
  return { preview, waitingIntro };
}
