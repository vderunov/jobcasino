import {
  type FieldError,
  many,
  parseDomain,
  parseLine,
  parseStep,
  SALARY_STEPS,
  text,
} from "./form-values.ts";

export const OPPORTUNITY_STATUSES = [
  "draft",
  "active",
  "paused",
  "closed",
] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export type CompanyField = "name" | "website";

export function parseCompanyForm(form: FormData) {
  const errors: Partial<Record<CompanyField, FieldError>> = {};
  const name = parseLine(text(form, "name"), 120);
  if ("error" in name) errors.name = name.error;
  const website = parseDomain(text(form, "website"));
  if ("error" in website) errors.website = website.error;
  if ("error" in name || "error" in website)
    return { ok: false as const, errors };
  return {
    ok: true as const,
    data: { name: name.value, websiteUrl: website.value },
  };
}

export type OpportunityRef = {
  professionIds: Set<string>;
  modeCodes: Map<string, string>;
  /** Countries and regions allowed for location-restricted remote. */
  areaIds: Set<string>;
  cityIds: Set<string>;
};

export type OpportunityInput = {
  professionId: string;
  modeIds: string[];
  areaIds: string[];
  officeIds: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  status: OpportunityStatus;
};

export type OpportunityField =
  | "profession"
  | "modes"
  | "areas"
  | "offices"
  | "salaryMin"
  | "salaryMax"
  | "status";

export function parseOpportunityForm(form: FormData, ref: OpportunityRef) {
  const errors: Partial<Record<OpportunityField, FieldError>> = {};

  const professionId = text(form, "profession");
  if (!professionId) errors.profession = "required";
  else if (!ref.professionIds.has(professionId)) errors.profession = "invalid";

  const modeIds = many(form, "modes");
  if (modeIds.length === 0) errors.modes = "required";
  else if (modeIds.some((id) => !ref.modeCodes.has(id)))
    errors.modes = "invalid";
  const codes = new Set(modeIds.map((id) => ref.modeCodes.get(id)));

  // Areas only for restricted remote; offices only for hybrid / on-site. Others are dropped.
  let areaIds: string[] = [];
  if (codes.has("location_restricted_remote")) {
    areaIds = many(form, "areas");
    if (areaIds.length === 0) errors.areas = "areasRequired";
    else if (areaIds.some((id) => !ref.areaIds.has(id)))
      errors.areas = "invalid";
  }
  let officeIds: string[] = [];
  if (codes.has("hybrid") || codes.has("on_site")) {
    officeIds = many(form, "offices");
    if (officeIds.length === 0) errors.offices = "officesRequired";
    else if (officeIds.some((id) => !ref.cityIds.has(id)))
      errors.offices = "invalid";
  }

  const min = parseStep(text(form, "salaryMin"), SALARY_STEPS);
  if ("error" in min) errors.salaryMin = min.error;
  const max = parseStep(text(form, "salaryMax"), SALARY_STEPS);
  if ("error" in max) errors.salaryMax = max.error;
  if (
    !("error" in min) &&
    !("error" in max) &&
    min.value !== null &&
    max.value !== null &&
    min.value > max.value
  ) {
    errors.salaryMax = "range";
  }

  const status = text(form, "status") as OpportunityStatus;
  if (!OPPORTUNITY_STATUSES.includes(status)) errors.status = "invalid";

  if ("error" in min || "error" in max || Object.keys(errors).length > 0)
    return { ok: false as const, errors };
  return {
    ok: true as const,
    data: {
      professionId,
      modeIds,
      areaIds,
      officeIds,
      salaryMin: min.value,
      salaryMax: max.value,
      status,
    },
  };
}
