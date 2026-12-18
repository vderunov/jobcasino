import { redirect } from "next/navigation";
import { loadReference } from "@/domain/reference.ts";
import { candidateSide } from "@/domain/roulette.ts";
import { loadRouletteScreen } from "@/domain/roulette-store.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { getPool } from "@/shared/db/pool.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import formStyles from "@/shared/ui/form.module.css";
import { RoulettePanel } from "../../_roulette/roulette-panel.tsx";

export default async function CandidateRoulettePage() {
  const { locale, t } = await getDictionary();
  const user = await requireUser(locale, `/${locale}/candidate/roulette`);
  const side = await candidateSide(getPool(), user.id);
  if (!side) redirect(`/${locale}/candidate`);

  const [screen, reference] = await Promise.all([
    loadRouletteScreen(side, user.id, locale),
    loadReference(locale),
  ]);

  return (
    <div className={formStyles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="spin" />
      <RoulettePanel
        locale={locale}
        title={t.roulette.candidateTitle}
        target={{}}
        {...screen}
        modeLabels={new Map(reference.modes.map((m) => [m.code, m.label]))}
        t={t}
      />
    </div>
  );
}
