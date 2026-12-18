import { notFound } from "next/navigation";
import { loadReference } from "@/domain/reference.ts";
import { opportunitySide } from "@/domain/roulette.ts";
import { loadRouletteScreen } from "@/domain/roulette-store.ts";
import { getDictionary } from "@/i18n/dictionaries.ts";
import { requireUser } from "@/shared/auth/session.ts";
import { getPool } from "@/shared/db/pool.ts";
import { AppHeader } from "@/shared/ui/app-header.tsx";
import formStyles from "@/shared/ui/form.module.css";
import { RoulettePanel } from "../../../../_roulette/roulette-panel.tsx";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EmployerRoulettePage({
  params,
}: PageProps<"/[locale]/employer/opportunities/[id]/roulette">) {
  const [{ locale, t }, { id }] = await Promise.all([getDictionary(), params]);
  const user = await requireUser(
    locale,
    `/${locale}/employer/opportunities/${id}/roulette`,
  );
  const side = UUID.test(id)
    ? await opportunitySide(getPool(), user.id, id)
    : null;
  if (!side) notFound();

  const [screen, reference] = await Promise.all([
    loadRouletteScreen(side, user.id, locale),
    loadReference(locale),
  ]);

  return (
    <div className={formStyles.felt}>
      <AppHeader locale={locale} t={t.nav} userId={user.id} current="spin" />
      <RoulettePanel
        locale={locale}
        title={t.roulette.employerTitle}
        target={{ opportunityId: id }}
        {...screen}
        modeLabels={new Map(reference.modes.map((m) => [m.code, m.label]))}
        t={t}
      />
    </div>
  );
}
