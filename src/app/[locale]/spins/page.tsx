import { connection } from "next/server";
import { loadSpinLog, meanPosition } from "@/domain/spin-log.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { getPool } from "@/shared/db/pool.ts";
import { dateTime } from "@/shared/format.ts";
import formStyles from "@/shared/ui/form.module.css";
import { LocaleSwitcher } from "@/shared/ui/locale-switcher.tsx";
import styles from "./page.module.css";

/** Public: the last spins, so anyone can see the wheel isn't rigged. */
export default async function SpinLogPage() {
  await connection(); // fresh on every request, never prerendered
  const { locale, t } = await getDictionary();
  const spins = await loadSpinLog(getPool(), locale);
  const mean = meanPosition(spins);
  const time = dateTime(locale, "UTC");
  const tl = t.spinLog;
  const repoUrl = process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com";

  return (
    <div className={formStyles.felt}>
      <header className={`container ${styles.header}`}>
        <a href={`/${locale}`} className={styles.logo}>
          jobcasino
        </a>
        <LocaleSwitcher current={locale} label={t.nav.language} />
      </header>
      <main className={`${formStyles.sheet} ${styles.sheet}`}>
        <h1 className={formStyles.sheetTitle}>{tl.title}</h1>
        <p className={formStyles.hint}>{tl.intro}</p>
        {mean !== null && (
          <p className={styles.mean}>
            {tl.mean
              .replace("{count}", String(spins.length))
              .replace("{mean}", mean.toFixed(2))}
          </p>
        )}
        {spins.length === 0 ? (
          <p className={formStyles.hint}>{tl.empty}</p>
        ) : (
          // On phones the table scrolls sideways: focusable and named, so the keyboard can
          // scroll it too (Safari does not do that for plain scroll boxes).
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll box must take focus (axe: scrollable-region-focusable)
          <section className={styles.scroll} tabIndex={0} aria-label={tl.title}>
            <table className={styles.table}>
              <caption className="visually-hidden">{tl.title}</caption>
              <thead>
                <tr>
                  <th scope="col">{tl.time}</th>
                  <th scope="col">{tl.side}</th>
                  <th scope="col">{tl.profession}</th>
                  <th scope="col" className={styles.num}>
                    {tl.pool}
                  </th>
                  <th scope="col" className={styles.num}>
                    {tl.picked}
                  </th>
                  <th scope="col">{tl.hash}</th>
                </tr>
              </thead>
              <tbody>
                {spins.map((s) => (
                  <tr
                    key={`${s.pool_hash}-${s.minute.getTime()}-${s.selected_index}`}
                  >
                    <td className={styles.time}>{time.format(s.minute)}</td>
                    <td>{tl.sides[s.side]}</td>
                    <td>{s.profession}</td>
                    <td className={styles.num}>{s.eligible_count}</td>
                    <td className={styles.num}>{s.selected_index}</td>
                    <td>
                      <code className={styles.hash} title={s.pool_hash}>
                        {s.pool_hash.slice(0, 8)}…{s.pool_hash.slice(-4)}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <p className={formStyles.small}>
          {tl.how} <a href={`${repoUrl}#fairness`}>{tl.howLink}</a>
        </p>
      </main>
    </div>
  );
}
