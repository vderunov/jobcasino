"use server";

import { redirect } from "next/navigation";
import {
  type CandidateField,
  parseCandidateForm,
} from "@/domain/candidate-form.ts";
import { saveCandidate } from "@/domain/candidate-store.ts";
import type { FieldError } from "@/domain/form-values.ts";
import { candidateRef, loadReference } from "@/domain/reference.ts";
import { isLocale } from "@/i18n/config.ts";
import { requireActingUser } from "@/shared/auth/acting-user.ts";

export type CandidateState = {
  errors?: Partial<Record<CandidateField | "form", FieldError | "save">>;
  values?: Record<string, string[]>;
};

export async function saveCandidateAction(
  locale: string,
  _: CandidateState,
  form: FormData,
): Promise<CandidateState> {
  if (!isLocale(locale)) return {};
  const user = await requireActingUser(locale, `/${locale}/candidate`);
  const parsed = parseCandidateForm(
    form,
    candidateRef(await loadReference(locale)),
  );
  const values = Object.fromEntries(
    [...new Set(form.keys())]
      .filter((key) => !key.startsWith("$"))
      .map((key) => [key, form.getAll(key).map(String)]),
  );
  if (!parsed.ok) return { errors: parsed.errors, values };

  try {
    await saveCandidate(user.id, parsed.data);
  } catch (error) {
    console.error("saveCandidate failed", error);
    return { errors: { form: "save" }, values };
  }
  redirect(`/${locale}/candidate?saved=1`);
}
