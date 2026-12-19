import { randomUUID } from "node:crypto";
import type { IntroRow } from "@/domain/intros.ts";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import { plural } from "@/i18n/plural.ts";
import { percent } from "@/shared/format.ts";
import { Icon } from "@/shared/ui/icon.tsx";
import { IntroCard } from "./intro-card.tsx";
import { newSearchAction, spinAction } from "./roulette-actions.ts";
import styles from "./roulette-panel.module.css";
import { SPIN_RESULT_ID } from "./spin-result.ts";
import { SpinStage } from "./spin-stage.tsx";

/**
 * Spin screen shared by both roulettes: wheel, odds (1 / N), the request still waiting,
 * new search. Only counts reach the page; the pool itself never leaves the server.
 */
export function RoulettePanel({
  locale,
  title,
  target,
  preview,
  waitingIntro,
  modeLabels,
  t,
}: {
  locale: Locale;
  title: string;
  target: { opportunityId?: string };
  preview: {
    eligibleCount: number;
    waitingIntroId: string | null;
    outOfSpins: boolean;
  };
  waitingIntro: IntroRow | undefined;
  modeLabels: Map<string, string>;
  t: Pick<Dictionary, "roulette" | "intros" | "odds">;
}) {
  const n = preview.eligibleCount;
  const chance = percent(locale).format(n > 0 ? 1 / n : 0);
  const waiting = preview.waitingIntroId !== null;

  return (
    <main className={`container ${styles.main}`}>
      <SpinStage
        submit={spinAction.bind(null, locale, target)}
        count={n}
        idempotencyKey={randomUUID()}
        disabled={waiting || preview.outOfSpins}
        t={{
          spin: t.roulette.spin,
          spinning: t.roulette.spinning,
          wheel: t.roulette.wheel,
        }}
      />

      <section className={styles.info}>
        <p className={styles.kicker}>{title}</p>
        <h1 className={styles.odds}>
          {plural(locale, n, t.odds.eligible)}
          {n > 0 && (
            <span className={styles.chance}>
              {n === 1
                ? t.roulette.sureThing
                : t.roulette.chance.replace("{percent}", chance)}
            </span>
          )}
        </h1>

        {/* Always in the DOM, so screen readers hear the result after a spin refreshes the page. */}
        <output className="visually-hidden">
          {waiting
            ? [
                waitingIntro &&
                  `${waitingIntro.profession} · ${waitingIntro.company_name}.`,
                t.roulette.waiting,
              ]
                .filter(Boolean)
                .join(" ")
            : preview.outOfSpins
              ? t.roulette.outOfSpins
              : n === 0
                ? t.roulette.empty
                : ""}
        </output>
        {waiting ? (
          <>
            <p id={SPIN_RESULT_ID} tabIndex={-1} className={styles.note}>
              {t.roulette.waiting}
            </p>
            {waitingIntro && (
              <IntroCard
                intro={waitingIntro}
                locale={locale}
                modeLabels={modeLabels}
                t={t.intros}
              />
            )}
          </>
        ) : preview.outOfSpins ? (
          <p id={SPIN_RESULT_ID} tabIndex={-1} className={styles.note}>
            {t.roulette.outOfSpins}
          </p>
        ) : (
          n === 0 && (
            <p id={SPIN_RESULT_ID} tabIndex={-1} className={styles.note}>
              {t.roulette.empty}
            </p>
          )
        )}

        <form
          action={newSearchAction.bind(null, locale, target)}
          className={styles.newSearch}
        >
          {/* Off while a request waits: a new search can't lift that pause, so it would do nothing. */}
          <button type="submit" className={styles.ghost} disabled={waiting}>
            <Icon name="arrow" size={18} />
            {t.roulette.newSearch}
          </button>
          <span>{t.roulette.newSearchHint}</span>
        </form>
      </section>
    </main>
  );
}
