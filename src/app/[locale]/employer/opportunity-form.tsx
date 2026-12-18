"use client";

import { useActionState, useRef } from "react";
import {
  OPPORTUNITY_STATUSES,
  type OpportunityField,
} from "@/domain/employer-form.ts";
import type { OpportunityValues } from "@/domain/employer-store.ts";
import type { Reference } from "@/domain/reference.ts";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import { describedBy } from "@/shared/ui/described-by.ts";
import { Field } from "@/shared/ui/field.tsx";
import { useFocusFirstError } from "@/shared/ui/focus-first-error.ts";
import styles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import { SalaryOptions } from "../step-options.tsx";
import type { FormState } from "./actions.ts";
import { AreaPicker } from "./area-picker.tsx";

export function OpportunityForm({
  locale,
  opportunityId,
  reference,
  initial,
  submit,
  t,
}: {
  locale: Locale;
  opportunityId: string | null;
  reference: Reference;
  initial: OpportunityValues | null;
  /** saveOpportunityAction bound to the locale and opportunity, passed down by the page. */
  submit: (
    state: FormState<OpportunityField>,
    form: FormData,
  ) => Promise<FormState<OpportunityField>>;
  t: {
    form: Dictionary["form"];
    employer: Dictionary["employer"];
    candidate: Dictionary["candidate"];
  };
}) {
  const [state, action, pending] = useActionState<
    FormState<OpportunityField>,
    FormData
  >(submit, {});
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state.errors);
  const te = t.employer;
  const list = (name: "modes" | "areas" | "offices") =>
    new Set(
      state.values ? (state.values[name] ?? []) : (initial?.[name] ?? []),
    );
  const one = (name: "profession" | "salaryMin" | "salaryMax" | "status") =>
    state.values ? (state.values[name]?.[0] ?? "") : (initial?.[name] ?? "");
  const error = (name: OpportunityField | "form") => {
    const code = state.errors?.[name];
    return code ? t.form.errors[code] : undefined;
  };
  const modes = list("modes");
  const areas = list("areas");
  const offices = list("offices");

  const pickList = (
    name: "offices",
    options: { id: string; label: string }[],
    selected: Set<string>,
  ) =>
    options.map((option) => (
      <label key={option.id} className={styles.chip}>
        <input
          type="checkbox"
          name={name}
          value={option.id}
          defaultChecked={selected.has(option.id)}
        />
        {option.label}
      </label>
    ));

  return (
    <form
      ref={formRef}
      action={action}
      className={styles.sheet}
      key={JSON.stringify(state.values ?? null)}
    >
      <div className={styles.actions}>
        <h1 className={styles.sheetTitle}>
          {opportunityId ? te.opportunityTitle : te.newOpportunity}
        </h1>
        <a href={`/${locale}/employer`} className={styles.ghost}>
          {t.form.back}
        </a>
      </div>

      <div className={styles.grid}>
        <Field
          name="profession"
          label={t.candidate.profession}
          error={error("profession")}
        >
          <select
            className={styles.select}
            required
            defaultValue={one("profession")}
            {...describedBy("profession", undefined, error("profession"))}
          >
            <option value="" disabled>
              {t.form.choose}
            </option>
            {reference.professionGroups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field name="status" label={te.status} error={error("status")}>
          <select
            className={styles.select}
            defaultValue={one("status") || "draft"}
            {...describedBy("status", undefined, error("status"))}
          >
            {OPPORTUNITY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {te.statuses[status]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset
        className={styles.fieldset}
        aria-describedby={error("modes") ? "modes-error" : undefined}
      >
        <legend className={styles.legend}>{te.modes}</legend>
        <div className={styles.chips}>
          {reference.modes.map((mode) => (
            <label key={mode.id} className={styles.chip}>
              <input
                type="checkbox"
                name="modes"
                value={mode.id}
                defaultChecked={modes.has(mode.id)}
                data-restricted={
                  mode.code === "location_restricted_remote" ? "" : undefined
                }
                data-local={
                  mode.code === "hybrid" || mode.code === "on_site"
                    ? ""
                    : undefined
                }
              />
              {mode.label}
            </label>
          ))}
        </div>
        {error("modes") && (
          <span id="modes-error" className={styles.fieldError} role="alert">
            {error("modes")}
          </span>
        )}
      </fieldset>

      <fieldset
        className={`${styles.fieldset} ${styles.whenRestricted}`}
        aria-describedby={error("areas") ? "areas-error" : undefined}
      >
        <legend className={styles.legend}>
          <Icon name="globe" size={18} /> {te.areas}
        </legend>
        <AreaPicker
          regions={reference.regions}
          countries={reference.countries}
          selected={areas}
          t={{
            find: te.findCountry,
            hint: te.findCountryHint,
            none: te.noCountry,
          }}
        />
        {error("areas") && (
          <span id="areas-error" className={styles.fieldError} role="alert">
            {error("areas")}
          </span>
        )}
      </fieldset>

      <fieldset
        className={`${styles.fieldset} ${styles.whenLocal}`}
        aria-describedby={error("offices") ? "offices-error" : undefined}
      >
        <legend className={styles.legend}>
          <Icon name="pin" size={18} /> {te.offices}
        </legend>
        <div className={styles.pickList}>
          {pickList("offices", reference.cities, offices)}
        </div>
        {error("offices") && (
          <span id="offices-error" className={styles.fieldError} role="alert">
            {error("offices")}
          </span>
        )}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>
          {te.budget}, {t.form.perMonth} ({t.form.optional})
        </legend>
        <div className={styles.grid}>
          <Field name="salaryMin" label={te.from} error={error("salaryMin")}>
            <select
              className={styles.select}
              defaultValue={one("salaryMin")}
              {...describedBy("salaryMin", undefined, error("salaryMin"))}
            >
              <SalaryOptions locale={locale} emptyLabel={t.form.notSpecified} />
            </select>
          </Field>
          <Field name="salaryMax" label={te.to} error={error("salaryMax")}>
            <select
              className={styles.select}
              defaultValue={one("salaryMax")}
              {...describedBy("salaryMax", undefined, error("salaryMax"))}
            >
              <SalaryOptions locale={locale} emptyLabel={t.form.notSpecified} />
            </select>
          </Field>
        </div>
      </fieldset>

      {error("form") && (
        <p className={styles.error} role="alert" tabIndex={-1}>
          <Icon name="x" size={18} />
          {error("form")}
        </p>
      )}
      <button type="submit" className={styles.primary} disabled={pending}>
        <Icon name="check" size={20} />
        {t.form.save}
      </button>
    </form>
  );
}
