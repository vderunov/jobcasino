import { notFound, redirect } from "next/navigation";
import { loadCompany, loadOpportunity } from "@/domain/employer-store.ts";
import { loadReference } from "@/domain/reference.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import styles from "@/shared/ui/form.module.css";
import { saveOpportunityAction } from "../../actions.ts";
import { OpportunityForm } from "../../opportunity-form.tsx";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditOpportunityPage({
  params,
}: PageProps<"/[locale]/employer/opportunities/[id]">) {
  const { locale, t } = await getDictionary();
  const { id } = await params;
  const user = await requireUser(
    locale,
    `/${locale}/employer/opportunities/${id}`,
  );
  const company = await loadCompany(user.id);
  if (!company) redirect(`/${locale}/employer`);
  if (!UUID.test(id)) notFound();

  const [opportunity, reference] = await Promise.all([
    loadOpportunity(company.id, id),
    loadReference(locale),
  ]);
  if (!opportunity) notFound();

  return (
    <div className={styles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="profile" />
      <main>
        <OpportunityForm
          locale={locale}
          opportunityId={id}
          submit={saveOpportunityAction.bind(null, locale, id)}
          reference={reference}
          initial={opportunity}
          t={{ form: t.form, employer: t.employer, candidate: t.candidate }}
        />
      </main>
    </div>
  );
}
