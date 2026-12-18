import { loadCandidate } from "@/domain/candidate-store.ts";
import { loadReference } from "@/domain/reference.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import styles from "@/shared/ui/form.module.css";
import { saveCandidateAction } from "./actions.ts";
import { CandidateForm } from "./candidate-form.tsx";

export default async function CandidatePage({
  searchParams,
}: PageProps<"/[locale]/candidate">) {
  const { locale, t } = await getDictionary();
  const user = await requireUser(locale, `/${locale}/candidate`);
  const [reference, profile, params] = await Promise.all([
    loadReference(locale),
    loadCandidate(user.id),
    searchParams,
  ]);

  return (
    <div className={styles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="profile" />
      <main>
        <CandidateForm
          locale={locale}
          submit={saveCandidateAction.bind(null, locale)}
          reference={reference}
          initial={profile}
          saved={params.saved === "1"}
          t={{ form: t.form, candidate: t.candidate }}
        />
      </main>
    </div>
  );
}
