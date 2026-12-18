import { redirect } from "next/navigation";
import { loadCompany } from "@/domain/employer-store.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import styles from "@/shared/ui/form.module.css";
import { updateCompanyAction } from "../actions.ts";
import { CompanyForm } from "../company-form.tsx";

export default async function EditCompanyPage() {
  const { locale, t } = await getDictionary();
  const user = await requireUser(locale, `/${locale}/employer/company`);
  const company = await loadCompany(user.id);
  if (!company) redirect(`/${locale}/employer`);

  return (
    <div className={styles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="profile" />
      <main>
        <CompanyForm
          submit={updateCompanyAction.bind(null, locale)}
          initial={{
            name: company.name,
            // Stored as https://host; the field takes the bare domain.
            website: company.website_url
              ? new URL(company.website_url).host
              : "",
            verified: company.verification_status === "verified",
          }}
          back={`/${locale}/employer`}
          t={{ form: t.form, employer: t.employer }}
        />
      </main>
    </div>
  );
}
