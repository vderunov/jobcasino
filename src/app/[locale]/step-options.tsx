import { EXPERIENCE_STEPS, SALARY_STEPS } from "@/domain/form-values.ts";
import type { Locale } from "@/i18n/config.ts";
import { usd } from "@/shared/format.ts";

/** Options for a salary <select>: "not specified" plus the fixed USD steps. */
export function SalaryOptions({
  locale,
  emptyLabel,
}: {
  locale: Locale;
  emptyLabel: string;
}) {
  const money = usd(locale);
  return (
    <>
      <option value="">{emptyLabel}</option>
      {SALARY_STEPS.map((step) => (
        <option key={step} value={step}>
          {money.format(step)}
        </option>
      ))}
    </>
  );
}

/** Options for an experience <select>: 0 reads "< 1", the last step reads "30+". */
export function ExperienceOptions({ emptyLabel }: { emptyLabel: string }) {
  const last = EXPERIENCE_STEPS.at(-1);
  return (
    <>
      <option value="">{emptyLabel}</option>
      {EXPERIENCE_STEPS.map((step) => (
        <option key={step} value={step}>
          {step === 0 ? "< 1" : step === last ? `${step}+` : step}
        </option>
      ))}
    </>
  );
}
