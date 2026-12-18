"use client";

import { useActionState, useRef, useState } from "react";
import type { CandidateValues } from "@/domain/candidate-store.ts";
import type { Reference } from "@/domain/reference.ts";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import { describedBy } from "@/shared/ui/described-by.ts";
import { Field } from "@/shared/ui/field.tsx";
import { useFocusFirstError } from "@/shared/ui/focus-first-error.ts";
import styles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import { SpinCta } from "../_roulette/spin-cta.tsx";
import { ExperienceOptions, SalaryOptions } from "../step-options.tsx";
import type { CandidateState } from "./actions.ts";

const LOCAL_MODES = new Set(["hybrid", "on_site"]);

export function CandidateForm({
  locale,
  reference,
  initial,
  saved,
  submit,
  t,
}: {
  locale: Locale;
  reference: Reference;
  initial: CandidateValues | null;
  saved: boolean;
  /** saveCandidateAction bound to the locale, passed down by the page. */
  submit: (state: CandidateState, form: FormData) => Promise<CandidateState>;
  t: Pick<Dictionary, "form" | "candidate">;
}) {
  const [state, action, pending] = useActionState<CandidateState, FormData>(
    submit,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state.errors);

  // After a failed submit show what was typed; otherwise the stored profile.
  const one = (name: keyof CandidateValues): string => {
    if (state.values) return state.values[name]?.[0] ?? "";
    const value = initial?.[name];
    return typeof value === "string" ? value : "";
  };
  const flag = (name: "includeUndisclosed" | "openToIntros" | "available") =>
    state.values ? state.values[name]?.[0] === "on" : (initial?.[name] ?? true);
  const modes = new Set(
    state.values ? (state.values.modes ?? []) : (initial?.modes ?? []),
  );
  const error = (name: keyof NonNullable<CandidateState["errors"]>) => {
    const code = state.errors?.[name];
    return code ? t.form.errors[code] : undefined;
  };
  // Country drives the city list. Reset it whenever a new action result arrives.
  const submittedCountry = one("country");
  const [country, setCountry] = useState(submittedCountry);
  const [seenState, setSeenState] = useState(state);
  if (seenState !== state) {
    setSeenState(state);
    setCountry(submittedCountry);
  }
  const cities = reference.cities.filter((city) => city.countryId === country);

  const tc = t.candidate;
  const optional = ` (${t.form.optional})`;

  return (
    <form
      ref={formRef}
      action={action}
      className={styles.sheet}
      key={JSON.stringify(state.values ?? null)}
    >
      <div className={styles.actions}>
        <h1 className={styles.sheetTitle}>{tc.title}</h1>
        {saved && !state.errors && (
          <output className={styles.saved}>
            <Icon name="check" size={18} />
            {t.form.saved}
          </output>
        )}
      </div>

      <div className={styles.grid}>
        <Field
          name="profession"
          label={tc.profession}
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

        <Field name="country" label={tc.country} error={error("country")}>
          <select
            className={styles.select}
            required
            defaultValue={one("country")}
            onChange={(event) => setCountry(event.target.value)}
            {...describedBy("country", undefined, error("country"))}
          >
            <option value="" disabled>
              {t.form.choose}
            </option>
            {reference.countries.map((country) => (
              <option key={country.id} value={country.id}>
                {country.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset
        className={styles.fieldset}
        aria-describedby={error("modes") ? "modes-error" : undefined}
      >
        <legend className={styles.legend}>{tc.modes}</legend>
        <div className={styles.chips}>
          {reference.modes.map((mode) => (
            <label key={mode.id} className={styles.chip}>
              <input
                type="checkbox"
                name="modes"
                value={mode.id}
                defaultChecked={modes.has(mode.id)}
                data-local={LOCAL_MODES.has(mode.code) ? "" : undefined}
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

      <Field
        name="city"
        label={tc.city}
        hint={tc.cityHint}
        error={error("city")}
        className={styles.whenLocal}
      >
        <select
          key={country}
          className={styles.select}
          defaultValue={
            cities.some((city) => city.id === one("city")) ? one("city") : ""
          }
          disabled={cities.length === 0}
          {...describedBy("city", tc.cityHint, error("city"))}
        >
          <option value="">
            {country && cities.length === 0 ? tc.noCities : t.form.choose}
          </option>
          {cities.map((city) => (
            <option key={city.id} value={city.id}>
              {city.label}
            </option>
          ))}
        </select>
      </Field>

      <div className={styles.grid}>
        <Field
          name="salary"
          label={`${tc.salary}, ${t.form.perMonth}${optional}`}
          error={error("salary")}
        >
          <select
            className={styles.select}
            defaultValue={one("salary")}
            {...describedBy("salary", undefined, error("salary"))}
          >
            <SalaryOptions locale={locale} emptyLabel={t.form.notSpecified} />
          </select>
        </Field>
        <Field
          name="experience"
          label={`${tc.experience}${optional}`}
          hint={tc.experienceHint}
          error={error("experience")}
        >
          <select
            className={styles.select}
            defaultValue={one("experience")}
            {...describedBy(
              "experience",
              tc.experienceHint,
              error("experience"),
            )}
          >
            <ExperienceOptions emptyLabel={t.form.notSpecified} />
          </select>
        </Field>
      </div>

      <label className={styles.toggle}>
        <input
          type="checkbox"
          name="includeUndisclosed"
          defaultChecked={flag("includeUndisclosed")}
        />
        {tc.includeUndisclosed}
      </label>

      <div className={styles.grid}>
        <Field
          name="linkedin"
          label={`${tc.linkedin}${optional}`}
          error={error("linkedin")}
        >
          <span className={styles.prefixed}>
            <span id="linkedin-prefix" className={styles.prefix}>
              linkedin.com/in/
            </span>
            <input
              className={styles.input}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
              placeholder="jane-doe"
              defaultValue={one("linkedin")}
              {...describedBy("linkedin", undefined, error("linkedin"))}
              aria-describedby={[
                "linkedin-prefix",
                error("linkedin") && "linkedin-error",
              ]
                .filter(Boolean)
                .join(" ")}
            />
          </span>
        </Field>
        <Field
          name="website"
          label={`${tc.website}${optional}`}
          error={error("website")}
        >
          <input
            className={styles.input}
            type="text"
            inputMode="url"
            placeholder="https://"
            defaultValue={one("website")}
            {...describedBy("website", undefined, error("website"))}
          />
        </Field>
      </div>

      <div className={styles.chips}>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            name="openToIntros"
            defaultChecked={flag("openToIntros")}
          />
          <Icon name="link" size={18} />
          {tc.openToIntros}
        </label>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            name="available"
            defaultChecked={flag("available")}
          />
          <Icon name="clock" size={18} />
          {tc.available}
        </label>
      </div>

      {error("form") && (
        <p className={styles.error} role="alert" tabIndex={-1}>
          <Icon name="x" size={18} />
          {error("form")}
        </p>
      )}

      <div className={styles.actions}>
        {initial ? (
          <SpinCta href={`/${locale}/candidate/roulette`} label={tc.roulette} />
        ) : (
          <span />
        )}
        <button type="submit" className={styles.primary} disabled={pending}>
          <Icon name="check" size={20} />
          {t.form.save}
        </button>
      </div>
    </form>
  );
}
