import "server-only";
import type { Locale } from "@/i18n/config.ts";
import { getPool } from "@/shared/db/pool.ts";
import type { CandidateRef } from "./candidate-form.ts";
import type { OpportunityRef } from "./employer-form.ts";

type Labels = Record<string, string>;
type Row = { id: string; code: string; labels: Labels };

export type Option = { id: string; label: string };
export type ModeOption = Option & { code: string };
export type CityOption = Option & { countryId: string };

/** Active reference data with labels resolved for one locale. */
export async function loadReference(locale: Locale) {
  const pool = getPool();
  const [professions, modes, areas] = await Promise.all([
    pool.query<Row & { parent_id: string | null }>(
      "SELECT id, code, labels, parent_id FROM professions WHERE is_active ORDER BY sort_order",
    ),
    pool.query<Row>(
      "SELECT id, code, labels FROM workplace_modes WHERE is_active ORDER BY sort_order",
    ),
    pool.query<
      Row & { type: "country" | "region" | "city"; parent_id: string | null }
    >(
      "SELECT id, code, type, labels, parent_id FROM geo_areas WHERE is_active",
    ),
  ]);

  // Every label has English (a check constraint): the fallback for a missing translation.
  const label = (labels: Labels) => labels[locale] ?? (labels.en as string);
  const collator = new Intl.Collator(locale);
  const byLabel = (a: Option, b: Option) => collator.compare(a.label, b.label);

  const professionGroups = professions.rows
    .filter((row) => row.parent_id === null)
    .map((group) => ({
      label: label(group.labels),
      options: professions.rows
        .filter((row) => row.parent_id === group.id)
        .map((row) => ({ id: row.id, label: label(row.labels) })),
    }));

  const pick = (type: "country" | "region") =>
    areas.rows
      .filter((row) => row.type === type)
      .map((row) => ({ id: row.id, label: label(row.labels) }))
      .sort(byLabel);

  const countries = pick("country");
  const countryIds = new Set(countries.map((country) => country.id));
  const cities = areas.rows
    .filter(
      (row) =>
        row.type === "city" && row.parent_id && countryIds.has(row.parent_id),
    )
    .map((row) => ({
      id: row.id,
      label: label(row.labels),
      countryId: row.parent_id as string,
    }))
    .sort(byLabel);

  return {
    professionGroups,
    modes: modes.rows.map((row) => ({
      id: row.id,
      code: row.code,
      label: label(row.labels),
    })),
    countries,
    regions: pick("region"),
    cities,
  };
}

export type Reference = Awaited<ReturnType<typeof loadReference>>;

export function candidateRef(reference: Reference): CandidateRef {
  return {
    professionIds: new Set(
      reference.professionGroups.flatMap((group) =>
        group.options.map((o) => o.id),
      ),
    ),
    countryIds: new Set(reference.countries.map((country) => country.id)),
    modeCodes: new Map(reference.modes.map((mode) => [mode.id, mode.code])),
    cityCountry: new Map(
      reference.cities.map((city) => [city.id, city.countryId]),
    ),
  };
}

export function opportunityRef(reference: Reference): OpportunityRef {
  return {
    professionIds: candidateRef(reference).professionIds,
    modeCodes: new Map(reference.modes.map((mode) => [mode.id, mode.code])),
    areaIds: new Set(
      [...reference.countries, ...reference.regions].map((area) => area.id),
    ),
    cityIds: new Set(reference.cities.map((city) => city.id)),
  };
}
