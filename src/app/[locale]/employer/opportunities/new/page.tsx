import { redirect } from "next/navigation";
import { loadCompany } from "@/domain/employer-store.ts";
import { loadReference } from "@/domain/reference.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import styles from "@/shared/ui/form.module.css";
import { saveOpportunityAction } from "../../actions.ts";
import { OpportunityForm } from "../../opportunity-form.tsx";

export default async function NewOpportunityPage() {
  const { locale, t } = await getDictionary();
  const user = await requireUser(
    locale,
    `/${locale}/employer/opportunities/new`,
  );
  if (!(await loadCompany(user.id))) redirect(`/${locale}/employer`);

  return (
    <div className={styles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="profile" />
      <main>
        <OpportunityForm
          locale={locale}
          opportunityId={null}
          submit={saveOpportunityAction.bind(null, locale, null)}
          reference={await loadReference(locale)}
          initial={null}
          t={{ form: t.form, employer: t.employer, candidate: t.candidate }}
        />
      </main>
    </div>
  );
}
