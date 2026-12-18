import {
  checked,
  EXPERIENCE_STEPS,
  type FieldError,
  many,
  parseLinkedin,
  parseStep,
  parseUrl,
  SALARY_STEPS,
  text,
} from "./form-values.ts";

/** Ids the form may reference; built from active reference data. */
export type CandidateRef = {
  professionIds: Set<string>;
  countryIds: Set<string>;
  modeCodes: Map<string, string>;
  cityCountry: Map<string, string>;
};

export type CandidateInput = {
  professionId: string;
  countryId: string;
  modeIds: string[];
  cityId: string | null;
  salaryMin: number | null;
  includeUndisclosedSalary: boolean;
  experienceYears: number | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
  openToIntros: boolean;
  available: boolean;
};

export type CandidateField =
  | "profession"
  | "country"
  | "modes"
  | "city"
  | "salary"
  | "experience"
  | "linkedin"
  | "website";

const LOCAL_MODES = new Set(["hybrid", "on_site"]);

export function parseCandidateForm(
  form: FormData,
  ref: CandidateRef,
):
  | { ok: true; data: CandidateInput }
  | { ok: false; errors: Partial<Record<CandidateField, FieldError>> } {
  const errors: Partial<Record<CandidateField, FieldError>> = {};

  const professionId = text(form, "profession");
  if (!professionId) errors.profession = "required";
  else if (!ref.professionIds.has(professionId)) errors.profession = "invalid";

  const countryId = text(form, "country");
  if (!countryId) errors.country = "required";
  else if (!ref.countryIds.has(countryId)) errors.country = "invalid";

  const modeIds = many(form, "modes");
  if (modeIds.length === 0) errors.modes = "required";
  else if (modeIds.some((id) => !ref.modeCodes.has(id)))
    errors.modes = "invalid";

  // City matters only for hybrid / on-site; otherwise it is dropped.
  const needsCity = modeIds.some((id) =>
    LOCAL_MODES.has(ref.modeCodes.get(id) ?? ""),
  );
  const rawCity = text(form, "city");
  let cityId: string | null = null;
  if (needsCity) {
    if (!rawCity) errors.city = "cityRequired";
    else if (ref.cityCountry.get(rawCity) !== countryId)
      errors.city = "invalid";
    else cityId = rawCity;
  }

  const salary = parseStep(text(form, "salary"), SALARY_STEPS);
  if ("error" in salary) errors.salary = salary.error;
  const experience = parseStep(text(form, "experience"), EXPERIENCE_STEPS);
  if ("error" in experience) errors.experience = experience.error;
  const linkedin = parseLinkedin(text(form, "linkedin"));
  if ("error" in linkedin) errors.linkedin = linkedin.error;
  const website = parseUrl(text(form, "website"));
  if ("error" in website) errors.website = website.error;

  if (
    "error" in salary ||
    "error" in experience ||
    "error" in linkedin ||
    "error" in website
  ) {
    return { ok: false, errors };
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    data: {
      professionId,
      countryId,
      modeIds,
      cityId,
      salaryMin: salary.value,
      includeUndisclosedSalary: checked(form, "includeUndisclosed"),
      experienceYears: experience.value,
      linkedinUrl: linkedin.value,
      websiteUrl: website.value,
      openToIntros: checked(form, "openToIntros"),
      available: checked(form, "available"),
    },
  };
}
