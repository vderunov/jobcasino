"use server";

import { redirect } from "next/navigation";
import {
  type CompanyField,
  type OpportunityField,
  parseCompanyForm,
  parseOpportunityForm,
} from "@/domain/employer-form.ts";
import {
  createCompany,
  loadCompany,
  saveOpportunity,
  updateCompany,
} from "@/domain/employer-store.ts";
import type { FieldError } from "@/domain/form-values.ts";
import { loadReference, opportunityRef } from "@/domain/reference.ts";
import { isLocale } from "@/i18n/config.ts";
import { requireActingUser } from "@/shared/auth/acting-user.ts";

export type FormState<Field extends string> = {
  errors?: Partial<
    Record<
      Field | "form",
      FieldError | "save" | "companyExists" | "tooManyActive"
    >
  >;
  values?: Record<string, string[]>;
};

const submitted = (form: FormData) =>
  Object.fromEntries(
    [...new Set(form.keys())]
      .filter((key) => !key.startsWith("$"))
      .map((key) => [key, form.getAll(key).map(String)]),
  );

export async function createCompanyAction(
  locale: string,
  _: FormState<CompanyField>,
  form: FormData,
): Promise<FormState<CompanyField>> {
  if (!isLocale(locale)) return {};
  const user = await requireActingUser(locale, `/${locale}/employer`);
  const parsed = parseCompanyForm(form);
  if (!parsed.ok) return { errors: parsed.errors, values: submitted(form) };
  try {
    // A second tab or a double submit: keep the existing company, tell the user why.
    if ((await createCompany(user.id, parsed.data)) === "exists") {
      return { errors: { form: "companyExists" }, values: submitted(form) };
    }
  } catch (error) {
    console.error("createCompany failed", error);
    return { errors: { form: "save" }, values: submitted(form) };
  }
  redirect(`/${locale}/employer`);
}

export async function updateCompanyAction(
  locale: string,
  _: FormState<CompanyField>,
  form: FormData,
): Promise<FormState<CompanyField>> {
  if (!isLocale(locale)) return {};
  const user = await requireActingUser(locale, `/${locale}/employer/company`);
  const company = await loadCompany(user.id);
  if (!company) redirect(`/${locale}/employer`);
  const parsed = parseCompanyForm(form);
  if (!parsed.ok) return { errors: parsed.errors, values: submitted(form) };
  try {
    await updateCompany(company.id, user.id, parsed.data);
  } catch (error) {
    console.error("updateCompany failed", error);
    return { errors: { form: "save" }, values: submitted(form) };
  }
  redirect(`/${locale}/employer?saved=1`);
}

export async function saveOpportunityAction(
  locale: string,
  opportunityId: string | null,
  _: FormState<OpportunityField>,
  form: FormData,
): Promise<FormState<OpportunityField>> {
  if (!isLocale(locale)) return {};
  const user = await requireActingUser(locale, `/${locale}/employer`);
  const company = await loadCompany(user.id);
  if (!company) redirect(`/${locale}/employer`);

  const reference = await loadReference(locale);
  const ref = opportunityRef(reference);
  const parsed = parseOpportunityForm(form, ref);
  if (!parsed.ok) return { errors: parsed.errors, values: submitted(form) };

  let result: Awaited<ReturnType<typeof saveOpportunity>>;
  try {
    result = await saveOpportunity(
      company.id,
      user.id,
      opportunityId,
      parsed.data,
      ref.modeCodes,
    );
  } catch (error) {
    console.error("saveOpportunity failed", error);
    return { errors: { form: "save" }, values: submitted(form) };
  }
  if (result === "tooManyActive")
    return { errors: { form: "tooManyActive" }, values: submitted(form) };
  redirect(
    result === "ok" ? `/${locale}/employer?saved=1` : `/${locale}/employer`,
  );
}
