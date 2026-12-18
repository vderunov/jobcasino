import { REPORT_REASONS } from "@/domain/moderation.ts";
import type { Locale } from "@/i18n/config.ts";
import type { Dictionary } from "@/i18n/dictionaries.ts";
import formStyles from "@/shared/ui/form.module.css";
import { Icon } from "@/shared/ui/icon.tsx";
import styles from "./intro-card.module.css";
import { blockAction, reportAction } from "./roulette-actions.ts";

/** "Block or report" under an intro card, or a note once the other side is blocked. */
export function IntroSafety({
  introId,
  asCandidate,
  blocked,
  locale,
  t,
}: {
  introId: string;
  asCandidate: boolean;
  blocked: boolean;
  locale: Locale;
  t: Dictionary["intros"];
}) {
  return blocked ? (
    <p className={styles.blocked}>
      <Icon name="ban" size={16} />
      {asCandidate ? t.companyBlocked : t.candidateBlocked}
    </p>
  ) : (
    <details className={styles.safety}>
      <summary>
        <Icon name="flag" size={16} />
        {t.safety}
      </summary>
      <form
        action={blockAction.bind(null, locale, introId)}
        className={styles.safetyForm}
      >
        <p className={formStyles.small}>
          {asCandidate ? t.blockCompanyHint : t.blockCandidateHint}
        </p>
        <button type="submit" className={formStyles.ghost}>
          <Icon name="ban" size={18} />
          {asCandidate ? t.blockCompany : t.blockCandidate}
        </button>
      </form>
      <form
        action={reportAction.bind(null, locale, introId)}
        className={styles.safetyForm}
      >
        <label className={formStyles.field}>
          <span>{t.reportReason}</span>
          <select
            name="reason"
            required
            defaultValue=""
            className={formStyles.select}
          >
            <option value="" disabled>
              {t.reportChoose}
            </option>
            {REPORT_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {t.reasons[reason]}
              </option>
            ))}
          </select>
        </label>
        <label className={formStyles.field}>
          <span>
            {t.reportDetails}{" "}
            <span className={formStyles.small}>({t.optional})</span>
          </span>
          <textarea
            name="details"
            rows={3}
            maxLength={1000}
            className={formStyles.input}
          />
        </label>
        <p className={formStyles.small}>{t.reportHint}</p>
        <button type="submit" className={formStyles.ghost}>
          <Icon name="flag" size={18} />
          {t.report}
        </button>
      </form>
    </details>
  );
}
