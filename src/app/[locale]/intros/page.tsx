import { loadIntros, markIntrosSeen } from "@/domain/intros.ts";
import { loadReference } from "@/domain/reference.ts";
import { expireIntros } from "@/domain/roulette.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { getPool } from "@/shared/db/pool.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import { FocusOnMount } from "@/shared/ui/focus-on-mount.tsx";
import formStyles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import styles from "../_roulette/intro-card.module.css";
import { IntroCard } from "../_roulette/intro-card.tsx";

export default async function IntrosPage({
  searchParams,
}: PageProps<"/[locale]/intros">) {
  const { locale, t } = await getDictionary();
  const user = await requireUser(locale, `/${locale}/intros`);
  const pool = getPool();
  await expireIntros(pool);
  const [intros, reference, params] = await Promise.all([
    loadIntros(pool, user.id, locale),
    loadReference(locale),
    searchParams,
  ]);
  await markIntrosSeen(pool, user.id);
  const modeLabels = new Map(reference.modes.map((m) => [m.code, m.label]));

  return (
    <div className={formStyles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="intros" />
      <main className={formStyles.sheet}>
        <h1 className={formStyles.sheetTitle}>{t.intros.title}</h1>
        {(params.blocked === "1" || params.reported === "1") && (
          <output className={formStyles.saved}>
            <Icon name="check" size={18} />
            {params.reported === "1" ? t.intros.reported : t.intros.blocked}
          </output>
        )}
        {typeof params.answered === "string" && (
          // After accept / decline / not a fit, focus returns to the card that was answered.
          <FocusOnMount
            key={`${params.answered}:${params.did}`}
            id={`intro-${params.answered}`}
          />
        )}
        {params.error === "1" && (
          <p
            id="intros-error"
            tabIndex={-1}
            className={formStyles.error}
            role="alert"
          >
            <Icon name="x" size={18} />
            {t.intros.error}
          </p>
        )}
        {params.error === "1" && <FocusOnMount id="intros-error" />}
        {intros.length === 0 ? (
          <p className={formStyles.hint}>{t.intros.empty}</p>
        ) : (
          <ul className={styles.list}>
            {intros.map((intro) => (
              <li key={intro.id}>
                <IntroCard
                  intro={intro}
                  locale={locale}
                  modeLabels={modeLabels}
                  t={t.intros}
                />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
