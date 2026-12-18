import { loadRoles } from "@/domain/roles.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { deleteAccountAction } from "@/shared/auth/actions.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import { Icon } from "@/shared/ui/icon.tsx";
import styles from "./page.module.css";

export default async function StartPage() {
  const { locale, t } = await getDictionary();
  const user = await requireUser(locale, `/${locale}/start`);

  const status = await loadRoles(user.id);

  const tables = [
    {
      key: "candidate",
      href: `/${locale}/candidate`,
      icon: "briefcase",
      ready: status.candidate,
    },
    {
      key: "employer",
      href: `/${locale}/employer`,
      icon: "building",
      ready: status.employer,
    },
  ] as const;

  return (
    <div className={styles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} />
      <main className={`container ${styles.main}`}>
        <h1 className={styles.title}>{t.start.title}</h1>
        <ul className={styles.tables}>
          {tables.map((table) => (
            <li key={table.key}>
              <a href={table.href} className={styles.table}>
                <span className={styles.icon}>
                  <Icon name={table.icon} size={32} />
                </span>
                <span className={styles.label}>{t.start[table.key]}</span>
                <span className={table.ready ? styles.ready : styles.setup}>
                  <Icon name={table.ready ? "check" : "arrow"} size={16} />
                  {table.ready ? t.start.ready : t.start.setup}
                </span>
              </a>
            </li>
          ))}
        </ul>

        {/* Out of the way and two steps deep: open, then tick the box. */}
        <details className={styles.danger}>
          <summary>{t.account.delete}</summary>
          <p id="delete-hint">{t.account.deleteHint}</p>
          <form action={deleteAccountAction.bind(null, locale)}>
            <label className={styles.confirm}>
              <input type="checkbox" name="confirm" required />
              {t.account.confirm}
            </label>
            <button
              type="submit"
              className={styles.deleteButton}
              aria-describedby="delete-hint"
            >
              <Icon name="x" size={18} />
              {t.account.button}
            </button>
          </form>
        </details>
      </main>
    </div>
  );
}
