"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type Locale,
  localeLabels,
  locales,
  withLocale,
} from "@/i18n/config.ts";
import styles from "./locale-switcher.module.css";

export function LocaleSwitcher({
  current,
  label,
}: {
  current: Locale;
  label: string;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label={label} className={styles.group}>
      {locales.map((locale) => (
        <Link
          key={locale}
          href={withLocale(pathname, locale)}
          hrefLang={locale}
          lang={locale}
          aria-current={locale === current ? "true" : undefined}
          className={styles.option}
        >
          {localeLabels[locale]}
        </Link>
      ))}
    </nav>
  );
}
