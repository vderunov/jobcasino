import type { Locale } from "./config.ts";

export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & {
  other: string;
};

const rules = new Map<Locale, Intl.PluralRules>();

/** Picks the plural form for `count` and replaces `{count}` in it. */
export function plural(
  locale: Locale,
  count: number,
  forms: PluralForms,
): string {
  let rule = rules.get(locale);
  if (!rule) {
    rule = new Intl.PluralRules(locale);
    rules.set(locale, rule);
  }
  const form = forms[rule.select(count)] ?? forms.other;
  return form.replaceAll(
    "{count}",
    new Intl.NumberFormat(locale).format(count),
  );
}
