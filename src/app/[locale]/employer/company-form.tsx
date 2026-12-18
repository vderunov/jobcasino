"use client";

import { useActionState, useRef } from "react";
import type { CompanyField } from "@/domain/employer-form.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import { describedBy } from "@/shared/ui/described-by.ts";
import { Field } from "@/shared/ui/field.tsx";
import { useFocusFirstError } from "@/shared/ui/focus-first-error.ts";
import styles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import type { FormState } from "./actions.ts";

export function CompanyForm({
  submit,
  initial,
  back,
  t,
}: {
  /** The company being edited; none when creating one. */
  initial?: { name: string; website: string; verified: boolean };
  /** Where "Back" leads when editing. */
  back?: string;
  /** createCompanyAction or updateCompanyAction bound to the locale, passed down by the page. */
  submit: (
    state: FormState<CompanyField>,
    form: FormData,
  ) => Promise<FormState<CompanyField>>;
  t: { form: Dictionary["form"]; employer: Dictionary["employer"] };
}) {
  const [state, action, pending] = useActionState<
    FormState<CompanyField>,
    FormData
  >(submit, {});
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state.errors);
  const error = (name: CompanyField | "form") => {
    const code = state.errors?.[name];
    return code ? t.form.errors[code] : undefined;
  };

  return (
    <form
      ref={formRef}
      action={action}
      className={styles.sheet}
      key={JSON.stringify(state.values ?? null)}
    >
      <span className={styles.badge}>
        <Icon name="building" size={28} />
      </span>
      {back ? (
        <div className={styles.actions}>
          <h1 className={styles.sheetTitle}>{t.employer.companyTitle}</h1>
          <a href={back} className={styles.ghost}>
            {t.form.back}
          </a>
        </div>
      ) : (
        <h1 className={styles.sheetTitle}>{t.employer.companyTitle}</h1>
      )}
      {initial?.verified && (
        <p className={styles.hint}>{t.employer.reverify}</p>
      )}
      <Field name="name" label={t.employer.companyName} error={error("name")}>
        <input
          className={styles.input}
          required
          maxLength={120}
          autoComplete="organization"
          defaultValue={state.values?.name?.[0] ?? initial?.name}
          {...describedBy("name", undefined, error("name"))}
        />
      </Field>
      <Field
        name="website"
        label={`${t.employer.website} (${t.form.optional})`}
        error={error("website")}
      >
        <input
          className={styles.input}
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={253}
          placeholder="example.com"
          autoComplete="url"
          defaultValue={state.values?.website?.[0] ?? initial?.website}
          {...describedBy("website", undefined, error("website"))}
        />
      </Field>
      {error("form") && (
        <p className={styles.error} role="alert" tabIndex={-1}>
          <Icon name="x" size={18} />
          {error("form")}
        </p>
      )}
      <button type="submit" className={styles.primary} disabled={pending}>
        <Icon name="check" size={20} />
        {initial ? t.form.save : t.employer.createCompany}
      </button>
    </form>
  );
}
