import type { IntroRow } from "@/domain/intros.ts";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import { dateTime, usd } from "@/shared/format.ts";
import formStyles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import styles from "./intro-card.module.css";
import { IntroSafety } from "./intro-safety.tsx";
import { respondAction } from "./roulette-actions.ts";

/**
 * One introduction from the viewer's side. The candidate sees the opportunity and company;
 * the employer sees only an anonymous candidate. Contacts appear once accepted (SQL decides).
 */
export function IntroCard({
  intro,
  locale,
  modeLabels,
  t,
}: {
  intro: IntroRow;
  locale: Locale;
  modeLabels: Map<string, string>;
  t: Dictionary["intros"];
}) {
  const facts = factsFor(intro, locale, modeLabels, t);
  const contacts = contactsFor(intro);

  const answer = respondAction.bind(null, locale, intro.id);
  const button = (
    action: "accept" | "decline" | "not_a_fit",
    label: string,
    primary = false,
  ) => (
    <button
      type="submit"
      name="action"
      value={action}
      className={primary ? formStyles.primary : formStyles.ghost}
    >
      <Icon name={action === "accept" ? "check" : "x"} size={18} />
      {label}
    </button>
  );

  return (
    <article className={styles.card}>
      <div className={styles.head}>
        <h2 id={`intro-${intro.id}`} tabIndex={-1} className={styles.title}>
          {intro.profession} · {intro.company_name}
        </h2>
        <span className={`${styles.status} ${styles[intro.status]}`}>
          {t.statuses[intro.status]}
        </span>
      </div>
      <span className={formStyles.small}>
        {intro.received ? t.received : t.sent}
        {intro.status === "pending" &&
          ` · ${t.expires} ${dateTime(locale).format(intro.expires_at)}`}
      </span>
      <dl className={styles.facts}>
        {facts.map(([term, value]) => (
          <div key={term + value} className={styles.fact}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {contacts.length > 0 && (
          <>
            <dt>{t.contacts}</dt>
            <dd className={styles.links}>
              {contacts.map((link) => (
                <a
                  key={link}
                  href={link}
                  rel="noopener noreferrer nofollow"
                  target="_blank"
                >
                  {breakable(link.replace(/^mailto:|^https:\/\/(www\.)?/, ""))}
                </a>
              ))}
            </dd>
          </>
        )}
      </dl>
      {intro.status === "pending" && intro.received && (
        <form action={answer} className={styles.buttons}>
          {button("accept", t.accept, true)}
          {button("decline", t.decline)}
        </form>
      )}
      {intro.status === "accepted" && (
        <form action={answer} className={styles.buttons}>
          {button("not_a_fit", t.notAFit)}
        </form>
      )}
      <IntroSafety
        introId={intro.id}
        asCandidate={intro.as_candidate}
        blocked={intro.blocked}
        locale={locale}
        t={t}
      />
    </article>
  );
}

type Labels = Dictionary["intros"];

/** The salary range of the opportunity, as words when a side is missing. */
function budgetText(
  min: string | null,
  max: string | null,
  locale: Locale,
  t: Labels,
) {
  const money = (value: string) => usd(locale).format(Number(value));
  if (min !== null && max !== null) return `${money(min)} – ${money(max)}`;
  if (min !== null) return t.from.replace("{amount}", money(min));
  if (max !== null) return t.upTo.replace("{amount}", money(max));
  return t.undisclosed;
}

/** What the viewer may know about the other side: the role for a candidate, an anonymous profile for an employer. */
function factsFor(
  intro: IntroRow,
  locale: Locale,
  modeLabels: Map<string, string>,
  t: Labels,
): [string, string][] {
  if (intro.as_candidate)
    return [
      [
        t.budget,
        budgetText(
          intro.opportunity_salary_min,
          intro.opportunity_salary_max,
          locale,
          t,
        ),
      ],
      [
        "",
        intro.mode_codes
          .map((code) => modeLabels.get(code) ?? code)
          .join(" · "),
      ],
    ];
  const years = intro.experience_years;
  const salary = intro.candidate_salary_min;
  return [
    [t.candidate, [intro.country, intro.city].filter(Boolean).join(", ")],
    [t.experience, years === null ? "—" : String(Number(years))],
    [t.salary, salary === null ? "—" : usd(locale).format(Number(salary))],
  ];
}

/** Contact links of the other side; SQL returns them only for accepted intros. */
function contactsFor(intro: IntroRow) {
  const links = intro.as_candidate
    ? [
        intro.employer_email && `mailto:${intro.employer_email}`,
        intro.company_website,
      ]
    : [
        intro.candidate_email && `mailto:${intro.candidate_email}`,
        intro.candidate_linkedin,
        intro.candidate_website,
      ];
  return links.filter((link): link is string => Boolean(link));
}

/**
 * A contact with line-break hints after "@" and "/": a long address on a phone wraps there
 * rather than mid-word (the CSS breaks anywhere only when a piece is still too long).
 */
const breakable = (text: string) =>
  text
    .split(/(?<=[@/])/)
    // biome-ignore lint/suspicious/noArrayIndexKey: pieces of one fixed string
    .flatMap((piece, i) => (i ? [<wbr key={i} />, piece] : [piece]));
