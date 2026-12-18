import type { ClientBase } from "pg";
import * as reference from "../db/seed/reference.ts";

export type ReferenceData = typeof reference;

const regionNames = {
  en: new Intl.DisplayNames(["en"], { type: "region", fallback: "code" }),
  uk: new Intl.DisplayNames(["uk"], { type: "region", fallback: "code" }),
};
// With fallback "code" an unknown region comes back as its code, never undefined.
const countryLabels = (code: string) => ({
  en: regionNames.en.of(code) as string,
  uk: regionNames.uk.of(code) as string,
});

/**
 * Upserts the reference data (professions, modes, geography, salary units) in one
 * transaction. Safe to re-run: rows are matched by code. Returns a one-line summary.
 */
export async function seedReference(
  client: Pick<ClientBase, "query">,
  data: ReferenceData = reference,
) {
  const {
    cities,
    countryCodes,
    currencies,
    periods,
    professionGroups,
    regions,
    workplaceModes,
  } = data;
  const upsert = async (sql: string, params: unknown[]) => {
    const { rows } = await client.query<{ id: string }>(sql, params);
    const row = rows[0];
    if (!row) throw new Error(`Upsert returned no row: ${sql}`);
    return row.id;
  };

  try {
    await client.query("BEGIN");

    let order = 0;
    for (const group of professionGroups) {
      const parentId = await upsert(
        `INSERT INTO professions (code, labels, sort_order) VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE SET labels = EXCLUDED.labels, sort_order = EXCLUDED.sort_order
         RETURNING id`,
        [group.code, group.labels, order++],
      );
      for (const [code, en, uk] of group.children) {
        await upsert(
          `INSERT INTO professions (code, labels, parent_id, sort_order) VALUES ($1, $2, $3, $4)
           ON CONFLICT (code) DO UPDATE
             SET labels = EXCLUDED.labels, parent_id = EXCLUDED.parent_id, sort_order = EXCLUDED.sort_order
           RETURNING id`,
          [code, { en, uk }, parentId, order++],
        );
      }
    }

    for (const [index, mode] of workplaceModes.entries()) {
      await upsert(
        `INSERT INTO workplace_modes (code, labels, requires_area, sort_order) VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO UPDATE
           SET labels = EXCLUDED.labels, requires_area = EXCLUDED.requires_area, sort_order = EXCLUDED.sort_order
         RETURNING id`,
        [mode.code, mode.labels, mode.requiresArea, index],
      );
    }

    const areaSql = `INSERT INTO geo_areas (code, type, labels, parent_id) VALUES ($1, $2, $3, $4)
      ON CONFLICT (code) DO UPDATE SET labels = EXCLUDED.labels, parent_id = EXCLUDED.parent_id
      RETURNING id`;
    const coverSql = `INSERT INTO geo_area_countries (area_id, country_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`;

    const countryIds = new Map<string, string>();
    for (const code of countryCodes) {
      const id = await upsert(areaSql, [
        code,
        "country",
        countryLabels(code),
        null,
      ]);
      countryIds.set(code, id);
      await client.query(coverSql, [id, id]);
    }
    const countryId = (code: string) => {
      const id = countryIds.get(code);
      if (!id) throw new Error(`Unknown country code ${code}`);
      return id;
    };

    // Countries dropped from the list stay in the table (FK safety) but are hidden.
    await client.query(
      "UPDATE geo_areas SET is_active = false WHERE type = 'country' AND NOT (code = ANY($1))",
      [countryCodes],
    );

    for (const region of regions) {
      const id = await upsert(areaSql, [
        region.code,
        "region",
        region.labels,
        null,
      ]);
      await client.query("DELETE FROM geo_area_countries WHERE area_id = $1", [
        id,
      ]);
      for (const member of region.members)
        await client.query(coverSql, [id, countryId(member)]);
    }

    for (const [country, suffix, en, uk] of cities) {
      await upsert(areaSql, [
        `${country}-${suffix}`,
        "city",
        { en, uk },
        countryId(country),
      ]);
    }

    for (const currency of currencies) {
      await upsert(
        `INSERT INTO salary_currencies (code, label) VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label RETURNING id`,
        [currency.code, currency.label],
      );
    }
    for (const period of periods) {
      await upsert(
        `INSERT INTO salary_periods (code, labels) VALUES ($1, $2)
         ON CONFLICT (code) DO UPDATE SET labels = EXCLUDED.labels RETURNING id`,
        [period.code, period.labels],
      );
    }

    await client.query("COMMIT");
    const professionCount = professionGroups.reduce(
      (sum, group) => sum + group.children.length,
      0,
    );
    return (
      `Seeded ${professionCount} professions, ${workplaceModes.length} modes, ${countryCodes.length} countries, ` +
      `${regions.length} regions, ${cities.length} cities, ${currencies.length} currency, ${periods.length} period`
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
