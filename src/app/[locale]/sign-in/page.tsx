import { redirect } from "next/navigation";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { safeReturnTo } from "@/shared/auth/return-to.ts";
import { getSession } from "@/shared/auth/session.ts";
import styles from "@/shared/ui/form.module.css";
import { LocaleSwitcher } from "@/shared/ui/locale-switcher.tsx";
import { SignInForm } from "./sign-in-form.tsx";

export default async function SignInPage({
  searchParams,
}: PageProps<"/[locale]/sign-in">) {
  const { locale, t } = await getDictionary();
  const params = await searchParams;
  const returnTo = safeReturnTo(params.next, locale);

  if (await getSession()) redirect(returnTo);

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.top}>
          <a href={`/${locale}`} className={styles.logo}>
            jobcasino
          </a>
          <LocaleSwitcher current={locale} label={t.nav.language} />
        </div>
        <SignInForm
          locale={locale}
          returnTo={returnTo}
          linkFailed={params.error !== undefined}
          turnstileSiteKey={process.env.TURNSTILE_SITE_KEY || undefined}
          t={t.auth}
        />
      </div>
    </main>
  );
}
