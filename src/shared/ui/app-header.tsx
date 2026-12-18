import { loadNav } from "@/domain/roles.ts";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import { signOut } from "@/shared/auth/actions.ts";
import styles from "./app-header.module.css";
import { Icon, type IconName } from "./icon.tsx";
import { IntroBadge } from "./intro-badge.tsx";
import { LimitedNotice } from "./limited-notice.tsx";
import { LocaleSwitcher } from "./locale-switcher.tsx";

type Section = "spin" | "intros" | "profile";

/**
 * Header for signed-in screens: logo, Spin / Intros (badge) / Profile, language, sign out.
 * On phones the three sections become a bottom tab bar.
 */
export async function AppHeader({
  locale,
  t,
  userId,
  current,
}: {
  locale: Locale;
  t: Dictionary["nav"];
  userId: string;
  current?: Section;
}) {
  const nav = await loadNav(userId);
  const spinHref =
    nav.candidate && !nav.employer
      ? `/${locale}/candidate/roulette`
      : nav.employer && !nav.candidate
        ? `/${locale}/employer`
        : `/${locale}/start`;
  const profileHref = nav.candidate
    ? `/${locale}/candidate`
    : `/${locale}/employer`;
  const items: { key: Section; href: string; icon: IconName; label: string }[] =
    [
      { key: "spin", href: spinHref, icon: "spin", label: t.spin },
      {
        key: "intros",
        href: `/${locale}/intros`,
        icon: "inbox",
        label: t.intros,
      },
      { key: "profile", href: profileHref, icon: "user", label: t.profile },
    ];

  return (
    <>
      <header className={`container ${styles.header}`}>
        <a href={`/${locale}/start`} className={styles.logo}>
          jobcasino
        </a>
        <nav aria-label={t.main} className={styles.tabs} data-tabbar>
          {items.map((item) => (
            <a
              key={item.key}
              href={item.href}
              className={styles.tab}
              aria-current={item.key === current ? "page" : undefined}
            >
              <Icon name={item.icon} size={20} />
              <span className={styles.tabLabel}>{item.label}</span>
              {item.key === "intros" && (
                <IntroBadge initial={nav.unseen} label={t.unseen} />
              )}
            </a>
          ))}
        </nav>
        <div className={styles.actions}>
          <LocaleSwitcher current={locale} label={t.language} />
          <form action={signOut.bind(null, locale)}>
            <button
              type="submit"
              className={styles.iconButton}
              aria-label={t.signOut}
              title={t.signOut}
            >
              <Icon name="logout" />
            </button>
          </form>
        </div>
      </header>
      <LimitedNotice text={t.limited} />
    </>
  );
}
