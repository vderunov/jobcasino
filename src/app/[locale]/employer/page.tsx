import { listOpportunities, loadCompany } from "@/domain/employer-store.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { date, usd } from "@/shared/format.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import formStyles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import { SpinCta } from "../_roulette/spin-cta.tsx";
import { createCompanyAction } from "./actions.ts";
import { CompanyForm } from "./company-form.tsx";
import styles from "./page.module.css";

export default async function EmployerPage({
  searchParams,
}: PageProps<"/[locale]/employer">) {
  const { locale, t } = await getDictionary();
  const user = await requireUser(locale, `/${locale}/employer`);
  const company = await loadCompany(user.id);

  if (!company) {
    return (
      <div className={formStyles.felt}>
        <AppHeader
          locale={locale}
          t={t.nav}
          userId={user.id}
          current="profile"
        />
        <main>
          <CompanyForm
            submit={createCompanyAction.bind(null, locale)}
            t={{ form: t.form, employer: t.employer }}
          />
        </main>
      </div>
    );
  }

  const [opportunities, params] = await Promise.all([
    listOpportunities(company.id, locale),
    searchParams,
  ]);
  const money = usd(locale);
  const day = date(locale);
  const budget = (min: string | null, max: string | null) =>
    min === null && max === null
      ? null
      : min !== null && max !== null
        ? `${money.format(Number(min))} – ${money.format(Number(max))}`
        : min !== null
          ? t.intros.from.replace("{amount}", money.format(Number(min)))
          : t.intros.upTo.replace("{amount}", money.format(Number(max)));

  return (
    <div className={formStyles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="profile" />
      <main className={formStyles.sheet}>
        <div className={formStyles.actions}>
          <div>
            <h1 className={formStyles.sheetTitle}>{company.name}</h1>
            <span className={formStyles.small}>
              {[
                company.website_url && (
                  <a
                    key="site"
                    href={company.website_url}
                    rel="noopener noreferrer nofollow"
                    target="_blank"
                  >
                    {new URL(company.website_url).host}
                  </a>
                ),
                company.verification_status === "unverified" &&
                  t.employer.unverified,
                <a key="edit" href={`/${locale}/employer/company`}>
                  {t.employer.editCompany}
                </a>,
              ]
                .filter(Boolean)
                .flatMap((part, i) => (i ? [" · ", part] : [part]))}
            </span>
          </div>
          {params.saved === "1" && (
            <output className={formStyles.saved}>
              <Icon name="check" size={18} />
              {t.form.saved}
            </output>
          )}
        </div>

        <div className={formStyles.actions}>
          <h2 className={styles.subtitle}>{t.employer.opportunities}</h2>
          <a
            href={`/${locale}/employer/opportunities/new`}
            className={formStyles.primary}
          >
            <Icon name="briefcase" size={20} />
            {t.employer.newOpportunity}
          </a>
        </div>

        {opportunities.length === 0 ? (
          <p className={formStyles.hint}>{t.employer.empty}</p>
        ) : (
          <ul className={styles.list}>
            {opportunities.map((opportunity) => (
              <li key={opportunity.id} className={styles.row}>
                <a
                  href={`/${locale}/employer/opportunities/${opportunity.id}`}
                  className={styles.item}
                >
                  <span className={styles.itemTitle}>
                    {opportunity.profession}
                  </span>
                  <span
                    className={`${styles.status} ${styles[opportunity.status]}`}
                  >
                    {t.employer.statuses[opportunity.status]}
                  </span>
                  <span className={formStyles.small}>
                    {[
                      opportunity.modes.join(" · "),
                      budget(
                        opportunity.salary_min_amount,
                        opportunity.salary_max_amount,
                      ),
                      opportunity.expires_at &&
                        `${t.employer.expires} ${day.format(opportunity.expires_at)}`,
                    ]
                      .filter(Boolean)
                      .join("  ·  ")}
                  </span>
                </a>
                {opportunity.status === "active" && (
                  <SpinCta
                    href={`/${locale}/employer/opportunities/${opportunity.id}/roulette`}
                    label={t.roulette.spin}
                    context={[
                      opportunity.profession,
                      opportunity.modes.join(", "),
                      opportunity.expires_at &&
                        `${t.employer.expires} ${day.format(opportunity.expires_at)}`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    compact
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
